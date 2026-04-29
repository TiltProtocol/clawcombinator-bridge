/**
 * Internal re-exports from registry.ts + EVM chain maps needed by providers.
 * Avoids circular imports between registry.ts and wallet.ts.
 */

export { SKIP_CHAIN_IDS, SKIP_ASSET_DENOMS, NOBLE_USDC_FEE_UUSDC, NOBLE_IBC_GAS_LIMIT } from "./registry.js";
export { SUPPORTED_EVM_CHAINS } from "./wallet.js";
