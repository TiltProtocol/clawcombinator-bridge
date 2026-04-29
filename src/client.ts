/**
 * BridgeClient — unified cross-chain bridge client.
 *
 * Picks provider (skip | squid) via constructor options.
 * Default provider is Skip Go — fully autonomous, no auth required.
 */

import { OperatorWallet } from "./wallet.js";
import { SkipProvider } from "./providers/skip.js";
import { SquidProvider } from "./providers/squid.js";
import type { BridgeProvider } from "./providers/types.js";
import type { BridgeQuote, BridgeResult, AddressMap } from "./types.js";
import { SKIP_CHAIN_IDS } from "./registry.js";

// ---------------------------------------------------------------------------
// Config
// ---------------------------------------------------------------------------

export interface BridgeClientConfig {
  /** BIP-39 mnemonic — env: OPERATOR_MNEMONIC */
  mnemonic: string;
  /** Bridge provider. Default: "skip" */
  provider?: "skip" | "squid";
  /** Override EVM RPC URLs keyed by chain ID */
  evmRpcUrls?: Record<number, string>;
  /** Override Cosmos RPC URLs keyed by chain name (noble, osmosis, akash, …) */
  cosmosRpcUrls?: Record<string, string>;
  /** Squid integrator ID (only used when provider = "squid") */
  squidIntegratorId?: string;
}

// ---------------------------------------------------------------------------
// Bridge params
// ---------------------------------------------------------------------------

export interface BridgeParams {
  /** Source chain name (base | arbitrum | optimism | noble | osmosis | akash) */
  from: string;
  /** Source token symbol (USDC | AKT | OSMO | …) */
  fromToken: string;
  /** Destination chain name */
  to: string;
  /** Destination token symbol */
  toToken: string;
  /** Human-readable USD amount, e.g. "50" */
  amountUsd: string;
  /**
   * Destination address override.
   * If omitted, the operator wallet's derived address for the destination chain is used.
   */
  toAddress?: string;
}

// ---------------------------------------------------------------------------
// BridgeClient
// ---------------------------------------------------------------------------

export class BridgeClient {
  readonly wallet: OperatorWallet;
  private readonly provider: BridgeProvider;

  constructor(config: BridgeClientConfig) {
    this.wallet = new OperatorWallet({
      mnemonic: config.mnemonic,
      ...(config.evmRpcUrls !== undefined && { evmRpcUrls: config.evmRpcUrls }),
      ...(config.cosmosRpcUrls !== undefined && { cosmosRpcUrls: config.cosmosRpcUrls }),
    });

    const providerName = config.provider ?? "skip";
    if (providerName === "skip") {
      this.provider = new SkipProvider();
    } else {
      this.provider = new SquidProvider(config.squidIntegratorId);
    }
  }

  // -------------------------------------------------------------------------
  // getQuote
  // -------------------------------------------------------------------------

  async getQuote(params: BridgeParams): Promise<BridgeQuote> {
    return this.provider.getQuote({
      from: params.from,
      to: params.to,
      fromToken: params.fromToken,
      toToken: params.toToken,
      amountUsd: params.amountUsd,
    });
  }

  // -------------------------------------------------------------------------
  // bridge (quote + execute + wait)
  // -------------------------------------------------------------------------

  async bridge(params: BridgeParams): Promise<BridgeResult> {
    const quote = await this.getQuote(params);
    return this.executeBridge({
      quote,
      ...(params.toAddress !== undefined && { toAddress: params.toAddress }),
    });
  }

  // -------------------------------------------------------------------------
  // executeBridge (execute a pre-fetched quote)
  // -------------------------------------------------------------------------

  async executeBridge(params: {
    quote: BridgeQuote;
    toAddress?: string;
  }): Promise<BridgeResult> {
    const { quote, toAddress } = params;
    const addresses = await this.buildAddressMap(quote, toAddress);

    return this.provider.executeBridge({
      quote,
      addresses,
      wallet: this.wallet,
    });
  }

  // -------------------------------------------------------------------------
  // buildAddressMap
  // -------------------------------------------------------------------------

  /**
   * Builds chain_id → address map for all chains involved in the route.
   * EVM chains use the wallet's EVM address; Cosmos chains use derived bech32 addresses.
   */
  private async buildAddressMap(
    quote: BridgeQuote,
    toAddressOverride?: string,
  ): Promise<AddressMap> {
    const addresses: AddressMap = {};

    // EVM chains — all share the same address
    const evmChains = ["base", "arbitrum", "optimism"];
    for (const chain of evmChains) {
      const chainId = SKIP_CHAIN_IDS[chain];
      if (chainId !== undefined) {
        addresses[chainId] = this.wallet.evmAddress;
      }
    }

    // Cosmos chains — derive per prefix
    const cosmosChains: Array<{ name: string; prefix: string }> = [
      { name: "noble", prefix: "noble" },
      { name: "osmosis", prefix: "osmo" },
      { name: "akash", prefix: "akash" },
      { name: "cosmos", prefix: "cosmos" },
    ];

    for (const { name, prefix } of cosmosChains) {
      const chainId = SKIP_CHAIN_IDS[name];
      if (chainId === undefined) continue;

      let addr: string;
      // If this is the destination chain and an override address is given, use it
      if (toAddressOverride !== undefined && name === quote.to) {
        addr = toAddressOverride;
      } else {
        try {
          addr = await this.wallet.getCosmosAddress(prefix);
        } catch {
          continue; // skip if derivation fails for unused chain
        }
      }
      addresses[chainId] = addr;
    }

    return addresses;
  }
}
