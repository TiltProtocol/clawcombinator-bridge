/**
 * @clawcombinator/bridge
 *
 * Cross-chain bridge SDK with Skip Go as the primary provider.
 * Supports EVM (Base, Arbitrum, Optimism) → Cosmos (Noble, Osmosis, Akash)
 * routes via CCTP + IBC + PFM + Wasm-hook swaps.
 *
 * @example
 * ```ts
 * import { BridgeClient, topUpAkash } from "@clawcombinator/bridge";
 *
 * // One-liner to fund an Akash address
 * await topUpAkash({
 *   mnemonic: process.env.OPERATOR_MNEMONIC!,
 *   amountUsd: "50",
 *   akashAddress: "akash1...",
 * });
 *
 * // Or use the client directly
 * const client = new BridgeClient({
 *   mnemonic: process.env.OPERATOR_MNEMONIC!,
 *   provider: "skip", // default
 * });
 * const result = await client.bridge({
 *   from: "base", fromToken: "USDC",
 *   to: "akash",   toToken: "AKT",
 *   amountUsd: "50",
 * });
 * ```
 */

// Core client
export { BridgeClient, type BridgeClientConfig, type BridgeParams } from "./client.js";

// Wallet
export {
  OperatorWallet,
  SUPPORTED_EVM_CHAINS,
  DEFAULT_EVM_RPC_URLS,
  DEFAULT_COSMOS_RPC_URLS,
  COSMOS_PREFIXES,
  mnemonicToAccount,
  arbitrum,
  base,
  optimism,
  type WalletConfig,
  type EvmChainClients,
  type CosmosPrefix,
} from "./wallet.js";

// Registry
export {
  EVM_CHAIN_IDS,
  SKIP_CHAIN_IDS,
  USDC_ADDRESSES,
  COSMOS_DENOMS,
  ETH_NATIVE_ADDRESS,
  SKIP_ASSET_DENOMS,
  NOBLE_USDC_FEE_UUSDC,
  NOBLE_IBC_GAS_LIMIT,
  type EvmNetworkName,
} from "./registry.js";

// Helper functions
export {
  topUpAkash,
  bridgeUsdc,
  swapUsd,
  usdToUsdcRaw,
  type TopUpAkashParams,
  type BridgeUsdcParams,
  type SwapUsdParams,
} from "./helpers.js";

// Types
export type {
  ChainId,
  EvmChainId,
  CosmosChainId,
  ProviderName,
  BridgeQuote,
  BridgeResult,
  BridgeStatus,
  BridgeHop,
  AddressMap,
} from "./types.js";

// Errors
export {
  BridgeError,
  BridgeRouteError,
  BridgeExecutionError,
  BridgeTimeoutError,
  BridgeStatusError,
  BridgeBalanceError,
  BridgeProviderUnavailableError,
} from "./errors.js";

// Providers (for advanced usage)
export { SkipProvider } from "./providers/skip.js";
export { SquidProvider } from "./providers/squid.js";
export type { BridgeProvider, QuoteParams, ExecuteParams } from "./providers/types.js";
