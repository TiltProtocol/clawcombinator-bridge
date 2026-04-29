/**
 * Provider interface — every bridge provider must implement this.
 */

import type { BridgeQuote, BridgeResult, AddressMap } from "../types.js";
import type { OperatorWallet } from "../wallet.js";

// ---------------------------------------------------------------------------
// Quote params
// ---------------------------------------------------------------------------

export interface QuoteParams {
  from: string;
  to: string;
  fromToken: string;
  toToken: string;
  /** Human-readable USD amount, e.g. "50" */
  amountUsd: string;
}

// ---------------------------------------------------------------------------
// Execute params
// ---------------------------------------------------------------------------

export interface ExecuteParams {
  quote: BridgeQuote;
  /**
   * Map of Skip chain_id → operator address.
   * e.g. { "8453": "0x...", "noble-1": "noble1...", "akashnet-2": "akash1..." }
   */
  addresses: AddressMap;
  wallet: OperatorWallet;
}

// ---------------------------------------------------------------------------
// Provider interface
// ---------------------------------------------------------------------------

export interface BridgeProvider {
  readonly name: string;

  /**
   * Fetch a bridge quote without executing anything.
   * Must not require a mnemonic or signing.
   */
  getQuote(params: QuoteParams): Promise<BridgeQuote>;

  /**
   * Execute a previously fetched quote end-to-end.
   * Returns when the final destination tx is confirmed.
   */
  executeBridge(params: ExecuteParams): Promise<BridgeResult>;
}
