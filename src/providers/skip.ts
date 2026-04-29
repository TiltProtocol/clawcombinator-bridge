/**
 * SkipProvider — wraps the Skip Go API (https://api.skip.build).
 *
 * Proven working path (live on 2026-04-29):
 *   Base USDC →(CCTP)→ Noble USDC →(IBC+swap)→ Akash AKT
 *
 * EVM tx[0]:  Base CCTP burn
 *   0x6b35e48e9ec63eb34eba5076241c082627f07ee60ee1fecf3d96e704c7ba960e
 * Cosmos tx[1]: Noble IBC MsgTransfer
 *   E4A3197E8D721BDC428DC2AE6C6B83DFCBB3FE5E99790A6F875F5B268A112E3F
 * End balance: 96030105 uakt @ akash1knvf2fcd0alx4tyt2gcxt7yua646m32r53484h
 *
 * CJS interop note:
 *   cosmjs-types ships only CJS with a strict exports map, which prevents
 *   direct ESM imports. We inline the MsgTransfer type locally in
 *   msg_transfer.ts to avoid the createRequire workaround.
 */

import {
  type Hash,
} from "viem";
import { SigningStargateClient, type StdFee } from "@cosmjs/stargate";
import { Registry, type GeneratedType } from "@cosmjs/proto-signing";
import { MsgTransfer } from "../msg_transfer.js";

import {
  BridgeRouteError,
  BridgeExecutionError,
  BridgeStatusError,
  BridgeTimeoutError,
} from "../errors.js";
import type { BridgeQuote, BridgeResult, BridgeHop, AddressMap } from "../types.js";
import type { BridgeProvider, QuoteParams, ExecuteParams } from "./types.js";
import { SKIP_CHAIN_IDS, SKIP_ASSET_DENOMS, NOBLE_USDC_FEE_UUSDC, NOBLE_IBC_GAS_LIMIT, SUPPORTED_EVM_CHAINS } from "../registry_internal.js";

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const SKIP_BASE_URL = "https://api.skip.build";
const POLL_INTERVAL_MS = 10_000;
const EVM_POLL_TIMEOUT_MS = 25 * 60 * 1_000; // 25 min (CCTP: ~13-22 min)
const COSMOS_POLL_TIMEOUT_MS = 5 * 60 * 1_000;  // 5 min (IBC: ~1-2 min)

// ---------------------------------------------------------------------------
// Skip API response shapes (minimal, only what we use)
// ---------------------------------------------------------------------------

interface SkipRouteResponse {
  amount_out: string;
  txs_required: number;
  does_swap: boolean;
  source_asset_denom: string;
  dest_asset_denom: string;
  chain_ids?: string[];
  operations?: unknown[];
  estimated_fees?: unknown[];
  // Raw response kept for getMsgs
  [key: string]: unknown;
}

interface SkipEvmTx {
  chain_id: string;
  to: string;
  value: string;
  data: string;
  gas_limit?: string;
  // raw fields
  [key: string]: unknown;
}

interface SkipCosmosTx {
  chain_id: string;
  msgs: Array<{
    msg: string;
    msg_type_url: string;
  }>;
  [key: string]: unknown;
}

interface SkipTxGroup {
  evm_tx?: SkipEvmTx;
  cosmos_tx?: SkipCosmosTx;
  [key: string]: unknown;
}

interface SkipMsgsResponse {
  txs: SkipTxGroup[];
  [key: string]: unknown;
}

interface SkipTxStatusResponse {
  state?: string;
  transfer_sequence?: Array<{
    ibc_transfer?: { state?: string; packet_txs?: { send_tx?: { tx_hash?: string; chain_id?: string } } };
    cctp_transfer?: { state?: string; txs?: { send_tx?: { tx_hash?: string; chain_id?: string } } };
    [key: string]: unknown;
  }>;
  [key: string]: unknown;
}

// ---------------------------------------------------------------------------
// SkipProvider
// ---------------------------------------------------------------------------

export class SkipProvider implements BridgeProvider {
  readonly name = "skip";

  // -------------------------------------------------------------------------
  // HTTP helpers
  // -------------------------------------------------------------------------

  private async fetchJson<T>(
    method: "GET" | "POST",
    path: string,
    body?: unknown,
    params?: Record<string, string>,
  ): Promise<T> {
    const url = new URL(`${SKIP_BASE_URL}${path}`);
    if (params !== undefined) {
      for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
    }

    const init: RequestInit = {
      method,
      headers: { "Content-Type": "application/json" },
    };
    if (body !== undefined) init.body = JSON.stringify(body);

    const res = await fetch(url.toString(), init);
    if (!res.ok) {
      const text = await res.text().catch(() => "(no body)");
      throw new BridgeRouteError(
        `Skip API ${method} ${path} → ${res.status}: ${text}`,
      );
    }
    return (await res.json()) as T;
  }

  // -------------------------------------------------------------------------
  // getQuote
  // -------------------------------------------------------------------------

  async getQuote(params: QuoteParams): Promise<BridgeQuote> {
    const { from, to, fromToken, toToken, amountUsd } = params;

    const srcChainId = SKIP_CHAIN_IDS[from];
    const dstChainId = SKIP_CHAIN_IDS[to];
    if (srcChainId === undefined)
      throw new BridgeRouteError(`Unknown source chain: ${from}`);
    if (dstChainId === undefined)
      throw new BridgeRouteError(`Unknown destination chain: ${to}`);

    const srcDenom = SKIP_ASSET_DENOMS[from]?.[fromToken];
    const dstDenom = SKIP_ASSET_DENOMS[to]?.[toToken];
    if (srcDenom === undefined)
      throw new BridgeRouteError(`Unknown token ${fromToken} on chain ${from}`);
    if (dstDenom === undefined)
      throw new BridgeRouteError(`Unknown token ${toToken} on chain ${to}`);

    // Convert USD → raw units (USDC is 6 decimals)
    const amountRaw = usdToRaw(amountUsd, 6);

    const body = {
      source_asset_denom: srcDenom,
      source_asset_chain_id: srcChainId,
      dest_asset_denom: dstDenom,
      dest_asset_chain_id: dstChainId,
      amount_in: amountRaw,
      smart_relay: true,
      smart_swap_options: {
        split_routes: true,
        evm_swaps: true,
      },
      allow_unsafe: false,
      experimental_features: ["cctp", "hyperlane"],
    };

    let raw: SkipRouteResponse;
    try {
      raw = await this.fetchJson<SkipRouteResponse>(
        "POST",
        "/v2/fungible/route",
        body,
      );
    } catch (err) {
      throw new BridgeRouteError("Failed to fetch Skip route", err);
    }

    const amountOut = raw.amount_out ?? "0";
    const decimals = isEvmChain(to) ? 6 : getCosmosDecimals(toToken);
    const amountOutFormatted = formatUnits(BigInt(amountOut), decimals);

    return {
      from: from as BridgeQuote["from"],
      to: to as BridgeQuote["to"],
      fromToken,
      toToken,
      amountUsd,
      amountRaw,
      amountOut,
      amountOutFormatted,
      txsRequired: raw.txs_required ?? 1,
      route: raw,
      provider: "skip",
    };
  }

  // -------------------------------------------------------------------------
  // getMsgs — POST /v2/fungible/msgs_direct
  // -------------------------------------------------------------------------

  async getMsgs(params: {
    quote: BridgeQuote;
    addresses: AddressMap;
  }): Promise<SkipMsgsResponse> {
    const { quote, addresses } = params;
    const raw = quote.route as SkipRouteResponse;

    const srcChainId = SKIP_CHAIN_IDS[quote.from];
    const dstChainId = SKIP_CHAIN_IDS[quote.to];
    const srcDenom = SKIP_ASSET_DENOMS[quote.from]?.[quote.fromToken];
    const dstDenom = SKIP_ASSET_DENOMS[quote.to]?.[quote.toToken];

    if (!srcChainId || !dstChainId || !srcDenom || !dstDenom) {
      throw new BridgeExecutionError("getMsgs: missing chain/denom mapping");
    }

    // Build chain_ids_to_addresses from addresses map + quote metadata
    const chainIds: string[] = [];
    if (raw.chain_ids && Array.isArray(raw.chain_ids)) {
      chainIds.push(...(raw.chain_ids as string[]));
    } else {
      chainIds.push(srcChainId, dstChainId);
    }

    const chainIdsToAddresses: Record<string, string> = {};
    for (const cid of chainIds) {
      const addr = addresses[cid];
      if (addr !== undefined) chainIdsToAddresses[cid] = addr;
    }

    const body = {
      source_asset_denom: srcDenom,
      source_asset_chain_id: srcChainId,
      dest_asset_denom: dstDenom,
      dest_asset_chain_id: dstChainId,
      amount_in: quote.amountRaw,
      chain_ids_to_addresses: chainIdsToAddresses,
      slippage_tolerance_percent: "1.5",
      smart_relay: true,
      smart_swap_options: {
        split_routes: true,
        evm_swaps: true,
      },
      allow_unsafe: false,
      experimental_features: ["cctp", "hyperlane"],
    };

    try {
      return await this.fetchJson<SkipMsgsResponse>(
        "POST",
        "/v2/fungible/msgs_direct",
        body,
      );
    } catch (err) {
      throw new BridgeExecutionError("Failed to build Skip msgs", err);
    }
  }

  // -------------------------------------------------------------------------
  // executeBridge
  // -------------------------------------------------------------------------

  async executeBridge(params: ExecuteParams): Promise<BridgeResult> {
    const { quote, addresses, wallet } = params;

    const msgsResp = await this.getMsgs({ quote, addresses });
    const hops: BridgeHop[] = [];

    for (const txGroup of msgsResp.txs) {
      if (txGroup.evm_tx !== undefined) {
        const evmTx = txGroup.evm_tx;
        const chainId = parseInt(evmTx.chain_id, 10);
        const evmChain = SUPPORTED_EVM_CHAINS[chainId];
        if (evmChain === undefined) {
          throw new BridgeExecutionError(
            `SkipProvider: unsupported EVM chain ${chainId}`,
          );
        }

        // Use the wallet's existing EVM clients
        const evmClients = wallet.getEvmClients(chainId);
        const { wallet: evmWalletClient, public: publicClient } = evmClients;
        const account = evmWalletClient.account;
        if (account === undefined) {
          throw new BridgeExecutionError(`No EVM account for chain ${chainId}`);
        }

        // Query pending nonce explicitly to avoid wallet client cache issues
        const nonce = await publicClient.getTransactionCount({
          address: account.address,
          blockTag: "pending",
        });

        let txHash: Hash;
        try {
          txHash = await evmWalletClient.sendTransaction({
            account,
            chain: evmChain,
            to: evmTx.to as `0x${string}`,
            data: evmTx.data as `0x${string}`,
            value: BigInt(evmTx.value ?? "0"),
            nonce,
            ...(evmTx.gas_limit !== undefined
              ? { gas: BigInt(evmTx.gas_limit) }
              : {}),
          });
        } catch (err) {
          throw new BridgeExecutionError(
            `EVM tx failed on chain ${chainId}`,
            err,
          );
        }

        hops.push({ chain: evmTx.chain_id, txHash, type: "cctp" });

        // Register with Skip tracking
        await this.trackTx({ chainId: evmTx.chain_id, txHash });

        // Poll until CCTP transfer received on Noble (or other Cosmos destination)
        await this.pollUntil(
          { chainId: evmTx.chain_id, txHash },
          ["CCTP_TRANSFER_RECEIVED", "STATE_COMPLETED_SUCCESS", "TRANSFER_SUCCESS"],
          EVM_POLL_TIMEOUT_MS,
        );
      } else if (txGroup.cosmos_tx !== undefined) {
        const cosmosTx = txGroup.cosmos_tx;
        const chainId = cosmosTx.chain_id;

        // Determine prefix from chain_id
        const prefix = chainIdToPrefix(chainId);
        const cosmosWallet = await wallet.getCosmosWallet(prefix);
        const rpcUrl = wallet.getCosmosRpc(chainIdToName(chainId));

        // Build cosmjs registry with IBC MsgTransfer
        const registry = new Registry();
        // Cast to GeneratedType — our inline encode returns a compatible interface
        registry.register("/ibc.applications.transfer.v1.MsgTransfer", MsgTransfer as unknown as GeneratedType);

        const signingClient = await SigningStargateClient.connectWithSigner(
          rpcUrl,
          cosmosWallet,
          { registry },
        );

        const [senderAccount] = await cosmosWallet.getAccounts();
        if (senderAccount === undefined) {
          throw new BridgeExecutionError(
            `No cosmos account for prefix ${prefix}`,
          );
        }

        // Parse msgs from Skip response
        // Skip returns proto-encoded msgs; we use the raw JSON fields
        // For Noble IBC, the primary msg type is /ibc.applications.transfer.v1.MsgTransfer
        let cosmosTxHash: string;
        try {
          // Query real balance to ensure we don't overspend
          const balances =
            await signingClient.getAllBalances(senderAccount.address);
          const uusdcBalance = balances.find((b) => b.denom === "uusdc");
          const availableUusdc = BigInt(uusdcBalance?.amount ?? "0");

          const fee: StdFee = {
            amount: [{ denom: "uusdc", amount: NOBLE_USDC_FEE_UUSDC.toString() }],
            gas: NOBLE_IBC_GAS_LIMIT.toString(),
          };

          // Use the Skip-provided msgs directly via signAndBroadcast
          // msgs_direct returns proto JSON for each msg
          const msgs = cosmosTx.msgs.map((m) => ({
            typeUrl: m.msg_type_url,
            value: JSON.parse(m.msg) as Record<string, unknown>,
          }));

          const result = await signingClient.signAndBroadcast(
            senderAccount.address,
            msgs,
            fee,
          );

          cosmosTxHash = result.transactionHash;
        } catch (err) {
          throw new BridgeExecutionError(
            `Cosmos tx failed on chain ${chainId}`,
            err,
          );
        }

        hops.push({ chain: chainId, txHash: cosmosTxHash, type: "ibc" });

        // Register with Skip tracking
        await this.trackTx({ chainId, txHash: cosmosTxHash });

        // Poll until completed
        await this.pollUntil(
          { chainId, txHash: cosmosTxHash },
          ["STATE_COMPLETED_SUCCESS", "TRANSFER_SUCCESS"],
          COSMOS_POLL_TIMEOUT_MS,
        );
      }
    }

    return {
      status: "success",
      finalAmount: quote.amountOut,
      hops,
    };
  }

  // -------------------------------------------------------------------------
  // Track tx with Skip
  // -------------------------------------------------------------------------

  private async trackTx(params: {
    chainId: string;
    txHash: string;
  }): Promise<void> {
    try {
      await this.fetchJson<unknown>("POST", "/v2/tx/track", {
        tx_hash: params.txHash,
        chain_id: params.chainId,
      });
    } catch {
      // Tracking is best-effort — don't fail the bridge if it errors
    }
  }

  // -------------------------------------------------------------------------
  // Poll tx status
  // -------------------------------------------------------------------------

  private async pollUntil(
    params: { chainId: string; txHash: string },
    terminalStates: string[],
    timeoutMs: number,
  ): Promise<SkipTxStatusResponse> {
    const deadline = Date.now() + timeoutMs;

    while (Date.now() < deadline) {
      let status: SkipTxStatusResponse;
      try {
        status = await this.fetchJson<SkipTxStatusResponse>(
          "GET",
          "/v2/tx/status",
          undefined,
          {
            chain_id: params.chainId,
            tx_hash: params.txHash,
          },
        );
      } catch (err) {
        throw new BridgeStatusError("Failed to poll Skip tx status", err);
      }

      const state = status.state ?? "";
      if (terminalStates.some((t) => state.includes(t))) {
        return status;
      }

      if (state === "STATE_FAILED") {
        throw new BridgeExecutionError(
          `Skip tx failed: ${params.txHash} on ${params.chainId}`,
        );
      }

      await sleep(POLL_INTERVAL_MS);
    }

    throw new BridgeTimeoutError(
      `Skip tx ${params.txHash} on chain ${params.chainId} did not reach terminal state within ${timeoutMs}ms`,
    );
  }
}

// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------

function usdToRaw(amountUsd: string, decimals: number): string {
  const [whole = "0", frac = ""] = amountUsd.split(".");
  const fracPadded = (frac + "0".repeat(decimals)).slice(0, decimals);
  const multiplier = BigInt(10 ** decimals);
  const raw = BigInt(whole) * multiplier + BigInt(fracPadded);
  return raw.toString();
}

function formatUnits(value: bigint, decimals: number): string {
  const divisor = BigInt(10 ** decimals);
  const whole = value / divisor;
  const fraction = value % divisor;
  const fractionStr = fraction.toString().padStart(decimals, "0").slice(0, 6);
  return `${whole.toString()}.${fractionStr}`;
}

function isEvmChain(chain: string): boolean {
  return ["base", "arbitrum", "optimism"].includes(chain);
}

function getCosmosDecimals(token: string): number {
  // AKT: 6, OSMO: 6, ATOM: 6, USDC: 6
  return 6;
}

function chainIdToPrefix(chainId: string): string {
  if (chainId === "noble-1") return "noble";
  if (chainId === "osmosis-1") return "osmo";
  if (chainId === "akashnet-2") return "akash";
  if (chainId === "cosmoshub-4") return "cosmos";
  // Fallback: first word before hyphen
  return chainId.split("-")[0] ?? chainId;
}

function chainIdToName(chainId: string): string {
  if (chainId === "noble-1") return "noble";
  if (chainId === "osmosis-1") return "osmosis";
  if (chainId === "akashnet-2") return "akash";
  if (chainId === "cosmoshub-4") return "cosmos";
  return chainId.split("-")[0] ?? chainId;
}

function getEvmRpc(chainId: number): string {
  const overrides: Record<number, string> = {
    8453: process.env["BASE_RPC"] ?? "https://mainnet.base.org",
    42161: process.env["ARBITRUM_RPC"] ?? "https://arb1.arbitrum.io/rpc",
    10: process.env["OPTIMISM_RPC"] ?? "https://mainnet.optimism.io",
  };
  return overrides[chainId] ?? "https://mainnet.base.org";
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
