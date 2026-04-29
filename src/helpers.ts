/**
 * One-line recipe helpers for common bridge operations.
 * All helpers create a BridgeClient internally from a mnemonic + options.
 */

import { BridgeClient } from "./client.js";
import type { BridgeResult } from "./types.js";

// ---------------------------------------------------------------------------
// topUpAkash — bridge USDC from Base to AKT on Akash
// ---------------------------------------------------------------------------

export interface TopUpAkashParams {
  mnemonic: string;
  /** Human-readable USD amount to bridge, e.g. "50" for $50 USDC */
  amountUsd: string;
  /** Akash bech32 destination address, e.g. "akash1..." */
  akashAddress: string;
  /** Provider override. Defaults to "skip" (autonomous, no auth required). */
  provider?: "skip" | "squid";
}

/**
 * Bridge USDC from Base to AKT on Akash in one call.
 *
 * Uses the proven path:
 *   Base USDC →(CCTP)→ Noble USDC →(IBC+swap)→ Akash AKT
 *
 * @example
 * const result = await topUpAkash({
 *   mnemonic: process.env.OPERATOR_MNEMONIC!,
 *   amountUsd: "50",
 *   akashAddress: "akash1knvf2fcd0alx4tyt2gcxt7yua646m32r53484h",
 * });
 */
export async function topUpAkash(
  opts: TopUpAkashParams,
): Promise<BridgeResult> {
  const client = new BridgeClient({
    mnemonic: opts.mnemonic,
    provider: opts.provider ?? "skip",
  });
  return client.bridge({
    from: "base",
    fromToken: "USDC",
    to: "akash",
    toToken: "AKT",
    amountUsd: opts.amountUsd,
    toAddress: opts.akashAddress, // always set for topUpAkash
  });
}

// ---------------------------------------------------------------------------
// bridgeUsdc — bridge USDC between any supported chains
// ---------------------------------------------------------------------------

export interface BridgeUsdcParams {
  mnemonic: string;
  /** Source chain (base | arbitrum | optimism | noble | osmosis) */
  from: string;
  /** Destination chain */
  to: string;
  /** Human-readable USD amount */
  amountUsd: string;
  /** Destination address override */
  toAddress?: string;
  provider?: "skip" | "squid";
}

/**
 * Bridge USDC between any two supported chains in one call.
 *
 * @example
 * const result = await bridgeUsdc({
 *   mnemonic: process.env.OPERATOR_MNEMONIC!,
 *   from: "base",
 *   to: "arbitrum",
 *   amountUsd: "100",
 * });
 */
export async function bridgeUsdc(
  opts: BridgeUsdcParams,
): Promise<BridgeResult> {
  const client = new BridgeClient({
    mnemonic: opts.mnemonic,
    provider: opts.provider ?? "skip",
  });
  return client.bridge({
    from: opts.from,
    fromToken: "USDC",
    to: opts.to,
    toToken: "USDC",
    amountUsd: opts.amountUsd,
    ...(opts.toAddress !== undefined && { toAddress: opts.toAddress }),
  });
}

// ---------------------------------------------------------------------------
// swapUsd — generic token swap via BridgeClient
// ---------------------------------------------------------------------------

export interface SwapUsdParams {
  mnemonic: string;
  from: string;
  fromToken: string;
  to: string;
  toToken: string;
  amountUsd: string;
  toAddress?: string;
  provider?: "skip" | "squid";
}

/**
 * Generic cross-chain swap for any token pair Skip supports.
 *
 * @example
 * const result = await swapUsd({
 *   mnemonic: process.env.OPERATOR_MNEMONIC!,
 *   from: "base",
 *   fromToken: "USDC",
 *   to: "osmosis",
 *   toToken: "OSMO",
 *   amountUsd: "10",
 * });
 */
export async function swapUsd(opts: SwapUsdParams): Promise<BridgeResult> {
  const client = new BridgeClient({
    mnemonic: opts.mnemonic,
    provider: opts.provider ?? "skip",
  });
  return client.bridge({
    from: opts.from,
    fromToken: opts.fromToken,
    to: opts.to,
    toToken: opts.toToken,
    amountUsd: opts.amountUsd,
    ...(opts.toAddress !== undefined && { toAddress: opts.toAddress }),
  });
}

// ---------------------------------------------------------------------------
// usdToUsdcRaw — USDC amount conversion utility
// ---------------------------------------------------------------------------

/**
 * Convert a human-readable USD/USDC amount to raw 6-decimal units.
 * e.g. "1.50" → "1500000"
 */
export function usdToUsdcRaw(amountUsd: string): string {
  const [whole = "0", frac = ""] = amountUsd.split(".");
  const fracPadded = (frac + "000000").slice(0, 6);
  const raw = BigInt(whole) * 1_000_000n + BigInt(fracPadded);
  return raw.toString();
}
