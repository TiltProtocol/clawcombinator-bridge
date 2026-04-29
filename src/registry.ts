/**
 * Token and chain registry for @clawcombinator/bridge.
 * Covers EVM chains (Base, Arbitrum, Optimism) and Cosmos chains (Noble, Osmosis, Akash).
 */

import { arbitrum, base, optimism } from "./wallet.js";

// ---------------------------------------------------------------------------
// EVM chain IDs
// ---------------------------------------------------------------------------

export type EvmNetworkName = "arbitrum" | "base" | "optimism";

export const EVM_CHAIN_IDS: Record<EvmNetworkName, number> = {
  arbitrum: arbitrum.id,  // 42161
  base: base.id,          // 8453
  optimism: optimism.id,  // 10
} as const;

// ---------------------------------------------------------------------------
// Skip Go chain IDs (as they appear in api.skip.build)
// ---------------------------------------------------------------------------

export const SKIP_CHAIN_IDS: Record<string, string> = {
  // EVM
  base: "8453",
  arbitrum: "42161",
  optimism: "10",
  // Cosmos
  noble: "noble-1",
  osmosis: "osmosis-1",
  akash: "akashnet-2",
  cosmos: "cosmoshub-4",
} as const;

// ---------------------------------------------------------------------------
// EVM USDC token addresses (Circle native USDC)
// ---------------------------------------------------------------------------

export const USDC_ADDRESSES: Record<EvmNetworkName, `0x${string}`> = {
  base: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913",
  arbitrum: "0xaf88d065e77c8cC2239327C5EDb3A432268e5831",
  optimism: "0x0b2C639c533813f4Aa9D7837CAf62653d097Ff85",
} as const;

// ---------------------------------------------------------------------------
// Cosmos token denoms
// ---------------------------------------------------------------------------

export const COSMOS_DENOMS: Record<string, string> = {
  // Noble: native USDC (Circle CCTP)
  noble_usdc: "uusdc",
  // Osmosis: native USDC via IBC
  osmosis_usdc: "ibc/498A0751C798A0D9A389AA3691123DADA57DAA4FE165D5C75894505B876BA84",
  // Akash: native AKT
  akash_akt: "uakt",
  // USDC on Osmosis via Noble (axlUSDC alternative — prefer noble_usdc route)
  osmosis_axlusdc: "ibc/D189335C6E4A68B513C10AB227BF1C1D38C746766278BA3EEB4FB14124F1D858",
} as const;

// ---------------------------------------------------------------------------
// Noble USDC fee & gas constants (used by SkipProvider Noble IBC tx)
// ---------------------------------------------------------------------------

export const NOBLE_USDC_FEE_UUSDC = 50_000n; // 0.05 USDC
export const NOBLE_IBC_GAS_LIMIT = 500_000n;

// ---------------------------------------------------------------------------
// Native ETH address (Squid/Skip convention)
// ---------------------------------------------------------------------------

export const ETH_NATIVE_ADDRESS =
  "0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE" as const;

// ---------------------------------------------------------------------------
// Skip asset denoms for route requests
// ---------------------------------------------------------------------------

export const SKIP_ASSET_DENOMS: Record<string, Record<string, string>> = {
  base: {
    USDC: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913",
  },
  arbitrum: {
    USDC: "0xaf88d065e77c8cC2239327C5EDb3A432268e5831",
  },
  optimism: {
    USDC: "0x0b2C639c533813f4Aa9D7837CAf62653d097Ff85",
  },
  noble: {
    USDC: "uusdc",
  },
  osmosis: {
    USDC: "ibc/498A0751C798A0D9A389AA3691123DADA57DAA4FE165D5C75894505B876BA84",
    OSMO: "uosmo",
  },
  akash: {
    AKT: "uakt",
    USDC: "ibc/170C677610AC31DF0904FFE09CD3B5C657492170E7E52372E48756B71E56F2F1",
  },
  cosmos: {
    ATOM: "uatom",
  },
} as const;
