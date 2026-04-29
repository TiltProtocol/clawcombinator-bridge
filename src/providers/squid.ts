/**
 * SquidProvider — legacy Squid Router v2 provider.
 *
 * DEPRECATED: Squid requires a manual `x-integrator-id` signup which breaks
 * autonomous flows. Use SkipProvider (the default) instead.
 *
 * This provider will throw BridgeProviderUnavailableError if SQUID_INTEGRATOR_ID
 * is not set in the environment.
 */

import {
  BridgeProviderUnavailableError,
  BridgeRouteError,
  BridgeExecutionError,
  BridgeTimeoutError,
  BridgeStatusError,
} from "../errors.js";
import type { BridgeQuote, BridgeResult, BridgeHop } from "../types.js";
import type { BridgeProvider, QuoteParams, ExecuteParams } from "./types.js";

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const SQUID_BASE_URL = "https://v2.api.squidrouter.com/v2";
const POLL_INTERVAL_MS = 5_000;
const DEFAULT_TIMEOUT_MS = 5 * 60 * 1_000;

// ---------------------------------------------------------------------------
// SquidProvider
// ---------------------------------------------------------------------------

export class SquidProvider implements BridgeProvider {
  readonly name = "squid";
  private readonly integratorId: string;

  constructor(integratorId?: string) {
    const id = integratorId ?? process.env["SQUID_INTEGRATOR_ID"];
    if (!id) {
      // We store a sentinel but throw on first use — allows construction for config
      this.integratorId = "__MISSING__";
    } else {
      this.integratorId = id;
    }
  }

  private assertAvailable(): void {
    if (this.integratorId === "__MISSING__") {
      throw new BridgeProviderUnavailableError(
        "Squid requires SQUID_INTEGRATOR_ID. " +
          "Use Skip provider for autonomous flows. " +
          "Apply at https://docs.squidrouter.com/integrator/get-an-integrator-id",
      );
    }
  }

  private get headers(): Record<string, string> {
    return {
      "Content-Type": "application/json",
      "x-integrator-id": this.integratorId,
    };
  }

  private async fetchJson<T>(
    method: "GET" | "POST",
    path: string,
    body?: unknown,
    params?: Record<string, string>,
  ): Promise<T> {
    const url = new URL(`${SQUID_BASE_URL}${path}`);
    if (params !== undefined) {
      for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
    }
    const init: RequestInit = {
      method,
      headers: this.headers,
    };
    if (body !== undefined) init.body = JSON.stringify(body);
    const res = await fetch(url.toString(), init);
    if (!res.ok) {
      const text = await res.text().catch(() => "(no body)");
      throw new BridgeRouteError(
        `Squid API ${method} ${path} → ${res.status}: ${text}`,
      );
    }
    return (await res.json()) as T;
  }

  // -------------------------------------------------------------------------
  // getQuote
  // -------------------------------------------------------------------------

  async getQuote(params: QuoteParams): Promise<BridgeQuote> {
    this.assertAvailable();

    const { from, to, fromToken, toToken, amountUsd } = params;

    // USDC is 6 decimals
    const amountRaw = usdToRaw(amountUsd, 6);

    const body = {
      fromChain: from,
      fromToken: fromToken,
      toChain: to,
      toToken: toToken,
      fromAmount: amountRaw,
      slippage: 1.5,
      enableBoost: true,
      quoteOnly: true,
    };

    let raw: {
      route: {
        estimate: { toAmount: string; toAmountMin: string };
        transactionRequest?: { chainId: number | string };
      };
    };
    try {
      raw = await this.fetchJson<typeof raw>("POST", "/route", body);
    } catch (err) {
      throw new BridgeRouteError("Failed to fetch Squid route", err);
    }

    const amountOut = raw.route.estimate.toAmount ?? "0";

    return {
      from: from as BridgeQuote["from"],
      to: to as BridgeQuote["to"],
      fromToken,
      toToken,
      amountUsd,
      amountRaw,
      amountOut,
      amountOutFormatted: formatUnits(BigInt(amountOut), 6),
      txsRequired: 1,
      route: raw.route,
      provider: "squid",
    };
  }

  // -------------------------------------------------------------------------
  // executeBridge
  // -------------------------------------------------------------------------

  async executeBridge(params: ExecuteParams): Promise<BridgeResult> {
    this.assertAvailable();

    const { quote, wallet } = params;
    const route = quote.route as {
      transactionRequest: {
        target: string;
        data: string;
        value: string;
        gasLimit?: string;
        chainId: number | string;
      };
      requestId?: string;
    };

    const { transactionRequest } = route;
    const chainId =
      typeof transactionRequest.chainId === "string"
        ? parseInt(transactionRequest.chainId, 10)
        : transactionRequest.chainId;

    const evmClients = wallet.getEvmClients(chainId);
    const { wallet: walletClient, public: publicClient, chain: evmChain } = evmClients;
    const account = walletClient.account;
    if (account === undefined) {
      throw new BridgeExecutionError("Squid: no EVM wallet account");
    }

    // Explicit pending nonce
    const nonce = await publicClient.getTransactionCount({
      address: account.address,
      blockTag: "pending",
    });

    let txHash: string;
    try {
      txHash = await walletClient.sendTransaction({
        account,
        chain: evmChain,
        to: transactionRequest.target as `0x${string}`,
        data: transactionRequest.data as `0x${string}`,
        value: BigInt(transactionRequest.value),
        nonce,
        ...(transactionRequest.gasLimit !== undefined
          ? { gas: BigInt(transactionRequest.gasLimit) }
          : {}),
      });
    } catch (err) {
      throw new BridgeExecutionError("Squid EVM tx failed", err);
    }

    const requestId = route.requestId ?? txHash;
    const hops: BridgeHop[] = [{ chain: chainId.toString(), txHash, type: "evm" }];

    // Poll status
    const status = await this.waitForCompletion({
      txHash,
      requestId,
      fromChainId: chainId,
      toChainId: chainId,
    });

    return {
      status: status === "success" ? "success" : "failed",
      finalAmount: quote.amountOut,
      hops,
    };
  }

  private async waitForCompletion({
    txHash,
    requestId,
    fromChainId,
    toChainId,
    timeoutMs = DEFAULT_TIMEOUT_MS,
  }: {
    txHash: string;
    requestId: string;
    fromChainId: number;
    toChainId: number;
    timeoutMs?: number;
  }): Promise<string> {
    const deadline = Date.now() + timeoutMs;
    const TERMINAL = new Set(["success", "needs_gas", "partial_success", "failed"]);

    while (Date.now() < deadline) {
      let raw: { status: string };
      try {
        raw = await this.fetchJson<{ status: string }>("GET", "/status", undefined, {
          transactionId: txHash,
          fromChainId: fromChainId.toString(),
          toChainId: toChainId.toString(),
          requestId,
        });
      } catch (err) {
        throw new BridgeStatusError("Squid status poll failed", err);
      }

      if (TERMINAL.has(raw.status)) return raw.status;
      await sleep(POLL_INTERVAL_MS);
    }

    throw new BridgeTimeoutError(`Squid swap timed out: ${txHash}`);
  }
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function usdToRaw(amountUsd: string, decimals: number): string {
  const [whole = "0", frac = ""] = amountUsd.split(".");
  const fracPadded = (frac + "0".repeat(decimals)).slice(0, decimals);
  const raw = BigInt(whole) * BigInt(10 ** decimals) + BigInt(fracPadded);
  return raw.toString();
}

function formatUnits(value: bigint, decimals: number): string {
  const divisor = BigInt(10 ** decimals);
  const whole = value / divisor;
  const fraction = value % divisor;
  return `${whole.toString()}.${fraction.toString().padStart(decimals, "0").slice(0, 6)}`;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
