/**
 * Shared types for @clawcombinator/bridge.
 */

// ---------------------------------------------------------------------------
// Primitives
// ---------------------------------------------------------------------------

export type EvmChainId = "base" | "arbitrum" | "optimism";
export type CosmosChainId = "noble" | "osmosis" | "akash" | "cosmos";
export type ChainId = EvmChainId | CosmosChainId;

export type ProviderName = "skip" | "squid";

// ---------------------------------------------------------------------------
// Bridge quote
// ---------------------------------------------------------------------------

export interface BridgeQuote {
  /** Source chain */
  from: ChainId;
  /** Destination chain */
  to: ChainId;
  /** Source token symbol or denom */
  fromToken: string;
  /** Destination token symbol or denom */
  toToken: string;
  /** Human-readable USD amount being sent */
  amountUsd: string;
  /** Raw amount in source token's smallest unit */
  amountRaw: string;
  /** Raw amount expected to arrive at destination */
  amountOut: string;
  /** Human-readable amount expected to arrive at destination */
  amountOutFormatted: string;
  /** Number of transactions required to complete the bridge */
  txsRequired: number;
  /** Provider-specific route object (opaque) */
  route: unknown;
  /** Which provider produced this quote */
  provider: ProviderName;
}

// ---------------------------------------------------------------------------
// Hop descriptor (per-chain step in a multi-hop route)
// ---------------------------------------------------------------------------

export interface BridgeHop {
  chain: string;
  txHash: string;
  type: "evm" | "cosmos" | "ibc" | "cctp";
}

// ---------------------------------------------------------------------------
// Bridge result
// ---------------------------------------------------------------------------

export type BridgeStatus =
  | "success"
  | "pending"
  | "failed"
  | "timeout"
  | "partial_success";

export interface BridgeResult {
  status: BridgeStatus;
  /** Final amount received at destination (raw units) */
  finalAmount: string;
  /** Ordered list of on-chain hops */
  hops: BridgeHop[];
}

// ---------------------------------------------------------------------------
// Address map (chain_id → bech32 or hex address)
// ---------------------------------------------------------------------------

export type AddressMap = Record<string, string>;
