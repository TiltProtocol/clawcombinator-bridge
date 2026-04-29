/**
 * OperatorWallet — derives EVM + Cosmos signers from a single BIP-39 mnemonic.
 *
 * EVM:    viem mnemonicToAccount + WalletClient (one per chain)
 * Cosmos: DirectSecp256k1HdWallet per bech32 prefix (noble, osmo, akash, cosmos, …)
 */

import {
  createWalletClient,
  createPublicClient,
  http,
  type WalletClient,
  type PublicClient,
  type Chain,
  type Address,
} from "viem";
import { mnemonicToAccount } from "viem/accounts";
import { arbitrum, base, optimism } from "viem/chains";
import { DirectSecp256k1HdWallet } from "@cosmjs/proto-signing";

export { arbitrum, base, optimism };
export { mnemonicToAccount };

// ---------------------------------------------------------------------------
// EVM chain registry
// ---------------------------------------------------------------------------

export const SUPPORTED_EVM_CHAINS: Record<number, Chain> = {
  [arbitrum.id]: arbitrum,
  [base.id]: base,
  [optimism.id]: optimism,
} as const;

export const DEFAULT_EVM_RPC_URLS: Record<number, string> = {
  [arbitrum.id]:
    process.env["ARBITRUM_RPC"] ?? "https://arb1.arbitrum.io/rpc",
  [base.id]: process.env["BASE_RPC"] ?? "https://mainnet.base.org",
  [optimism.id]:
    process.env["OPTIMISM_RPC"] ?? "https://mainnet.optimism.io",
} as const;

// ---------------------------------------------------------------------------
// Cosmos chain RPC defaults (Polkachu public nodes)
// ---------------------------------------------------------------------------

export const DEFAULT_COSMOS_RPC_URLS: Record<string, string> = {
  noble: process.env["NOBLE_RPC"] ?? "https://noble-rpc.polkachu.com",
  osmosis: process.env["OSMOSIS_RPC"] ?? "https://osmosis-rpc.polkachu.com",
  akash: process.env["AKASH_RPC"] ?? "https://akash-rpc.polkachu.com",
  cosmos: "https://cosmos-rpc.polkachu.com",
} as const;

// ---------------------------------------------------------------------------
// Supported Cosmos bech32 prefixes
// ---------------------------------------------------------------------------

export const COSMOS_PREFIXES = ["noble", "osmo", "akash", "cosmos"] as const;
export type CosmosPrefix = (typeof COSMOS_PREFIXES)[number];

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface WalletConfig {
  mnemonic: string;
  /** Override EVM RPC URLs keyed by numeric chain ID */
  evmRpcUrls?: Record<number, string>;
  /** Override Cosmos RPC URLs keyed by chain name (noble, osmosis, akash, …) */
  cosmosRpcUrls?: Record<string, string>;
}

export interface EvmChainClients {
  wallet: WalletClient;
  public: PublicClient;
  chain: Chain;
}

// ---------------------------------------------------------------------------
// OperatorWallet
// ---------------------------------------------------------------------------

export class OperatorWallet {
  private readonly mnemonic: string;
  private readonly evmRpcUrls: Record<number, string>;
  private readonly cosmosRpcUrls: Record<string, string>;
  private readonly evmClientCache = new Map<number, EvmChainClients>();
  private readonly cosmosWalletCache = new Map<
    string,
    DirectSecp256k1HdWallet
  >();

  constructor(config: WalletConfig) {
    this.mnemonic = config.mnemonic;
    this.evmRpcUrls = { ...DEFAULT_EVM_RPC_URLS, ...config.evmRpcUrls };
    this.cosmosRpcUrls = {
      ...DEFAULT_COSMOS_RPC_URLS,
      ...config.cosmosRpcUrls,
    };
  }

  // -------------------------------------------------------------------------
  // EVM
  // -------------------------------------------------------------------------

  /** EVM address derived from the mnemonic (shared across all EVM chains). */
  get evmAddress(): Address {
    return mnemonicToAccount(this.mnemonic).address;
  }

  /** Backwards-compatible alias */
  get address(): Address {
    return this.evmAddress;
  }

  /** Get viem wallet + public clients for the given EVM chain ID. */
  getEvmClients(chainId: number): EvmChainClients {
    const cached = this.evmClientCache.get(chainId);
    if (cached !== undefined) return cached;

    const chain = SUPPORTED_EVM_CHAINS[chainId];
    if (chain === undefined) {
      throw new Error(
        `EVM chain ${chainId} is not in the supported chain registry. ` +
          `Supported: ${Object.keys(SUPPORTED_EVM_CHAINS).join(", ")}`,
      );
    }

    const rpcUrl = this.evmRpcUrls[chainId];
    if (rpcUrl === undefined) {
      throw new Error(`No RPC URL found for EVM chain ${chainId}`);
    }

    const transport = http(rpcUrl);
    const account = mnemonicToAccount(this.mnemonic);

    const walletClient = createWalletClient({ account, chain, transport });
    const publicClient = createPublicClient({ chain, transport });

    const clients: EvmChainClients = { wallet: walletClient, public: publicClient, chain };
    this.evmClientCache.set(chainId, clients);
    return clients;
  }

  // -------------------------------------------------------------------------
  // Cosmos
  // -------------------------------------------------------------------------

  /**
   * Derive a DirectSecp256k1HdWallet for the given bech32 prefix.
   * Cached after first derivation.
   */
  async getCosmosWallet(prefix: string): Promise<DirectSecp256k1HdWallet> {
    const cached = this.cosmosWalletCache.get(prefix);
    if (cached !== undefined) return cached;

    const wallet = await DirectSecp256k1HdWallet.fromMnemonic(this.mnemonic, {
      prefix,
    });
    this.cosmosWalletCache.set(prefix, wallet);
    return wallet;
  }

  /**
   * Get the bech32 address for a given prefix.
   * e.g. prefix "noble" → "noble1…"
   */
  async getCosmosAddress(prefix: string): Promise<string> {
    const wallet = await this.getCosmosWallet(prefix);
    const [account] = await wallet.getAccounts();
    if (account === undefined) {
      throw new Error(`No accounts derived for prefix "${prefix}"`);
    }
    return account.address;
  }

  /**
   * Get the Cosmos RPC URL for a chain name.
   */
  getCosmosRpc(chainName: string): string {
    const rpc = this.cosmosRpcUrls[chainName];
    if (rpc === undefined) {
      throw new Error(
        `No Cosmos RPC URL configured for chain "${chainName}". ` +
          `Available: ${Object.keys(this.cosmosRpcUrls).join(", ")}`,
      );
    }
    return rpc;
  }
}
