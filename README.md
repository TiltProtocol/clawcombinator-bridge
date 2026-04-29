# @clawcombinator/bridge

Cross-chain bridge SDK with **Skip Go** as the primary provider and Squid Router as an optional fallback.

Supports EVM (Base, Arbitrum, Optimism) → Cosmos (Noble, Osmosis, Akash) routes via CCTP + IBC + PFM + Wasm-hook swaps. **No auth required** — Skip Go is fully public.

---

## Why Skip Go?

Squid Router requires a manual `x-integrator-id` email signup, which breaks autonomous flows. Skip Go's API is fully public — no API keys, no signup. It natively handles the EVM→Cosmos path via CCTP and IBC.

---

## Proven path receipt

Bridged **$50 USDC from Base → 96.03 AKT on Akash** using this exact flow on 2026-04-29:

| Step | Chain | Type | Tx hash |
|------|-------|------|---------|
| 0 | Base | CCTP burn | [`0x6b35e48e9ec63eb34eba5076241c082627f07ee60ee1fecf3d96e704c7ba960e`](https://basescan.org/tx/0x6b35e48e9ec63eb34eba5076241c082627f07ee60ee1fecf3d96e704c7ba960e) |
| 1 | Noble | IBC MsgTransfer | [`E4A3197E8D721BDC428DC2AE6C6B83DFCBB3FE5E99790A6F875F5B268A112E3F`](https://mintscan.io/noble/transactions/E4A3197E8D721BDC428DC2AE6C6B83DFCBB3FE5E99790A6F875F5B268A112E3F) |

**End balance:** `96030105 uakt` (≈96.03 AKT) at `akash1knvf2fcd0alx4tyt2gcxt7yua646m32r53484h`

---

## Installation

```bash
npm install @clawcombinator/bridge
```

---

## Quick start

### Fund an Akash address (one-liner)

```ts
import { topUpAkash } from "@clawcombinator/bridge";

await topUpAkash({
  mnemonic: process.env.OPERATOR_MNEMONIC!,
  amountUsd: "50",
  akashAddress: "akash1knvf2fcd0alx4tyt2gcxt7yua646m32r53484h",
});
```

### Full client API

```ts
import { BridgeClient } from "@clawcombinator/bridge";

const client = new BridgeClient({
  mnemonic: process.env.OPERATOR_MNEMONIC!,
  provider: "skip", // default — no auth required
});

// Quote only (no signing)
const quote = await client.getQuote({
  from: "base",    fromToken: "USDC",
  to: "akash",     toToken: "AKT",
  amountUsd: "50",
});
console.log(`Expected: ${quote.amountOutFormatted} AKT`);

// Quote + execute + wait
const result = await client.bridge({
  from: "base",    fromToken: "USDC",
  to: "akash",     toToken: "AKT",
  amountUsd: "50",
  toAddress: "akash1...", // optional — defaults to derived address
});
console.log(result.status); // "success"
console.log(result.hops);   // [{chain, txHash, type}, ...]
```

### Bridge USDC between chains

```ts
import { bridgeUsdc } from "@clawcombinator/bridge";

await bridgeUsdc({
  mnemonic: process.env.OPERATOR_MNEMONIC!,
  from: "base",
  to: "arbitrum",
  amountUsd: "100",
});
```

### Generic swap

```ts
import { swapUsd } from "@clawcombinator/bridge";

await swapUsd({
  mnemonic: process.env.OPERATOR_MNEMONIC!,
  from: "base",   fromToken: "USDC",
  to: "osmosis",  toToken: "OSMO",
  amountUsd: "10",
});
```

---

## Environment variables

| Variable | Default | Description |
|---|---|---|
| `OPERATOR_MNEMONIC` | required for execution | BIP-39 mnemonic — derives EVM + all Cosmos addresses |
| `BRIDGE_PROVIDER` | `skip` | `skip` (autonomous) or `squid` (requires integrator ID) |
| `SQUID_INTEGRATOR_ID` | — | Only needed when using Squid provider |
| `BASE_RPC` | `https://mainnet.base.org` | Base EVM RPC override |
| `ARBITRUM_RPC` | `https://arb1.arbitrum.io/rpc` | Arbitrum RPC override |
| `OPTIMISM_RPC` | `https://mainnet.optimism.io` | Optimism RPC override |
| `NOBLE_RPC` | `https://noble-rpc.polkachu.com` | Noble Cosmos RPC override |
| `OSMOSIS_RPC` | `https://osmosis-rpc.polkachu.com` | Osmosis RPC override |
| `AKASH_RPC` | `https://akash-rpc.polkachu.com` | Akash RPC override |

---

## API

### `new BridgeClient(config)`

```ts
new BridgeClient({
  mnemonic: string,                        // OPERATOR_MNEMONIC
  provider?: "skip" | "squid",             // default: "skip"
  evmRpcUrls?: Record<number, string>,     // override EVM RPCs by chain ID
  cosmosRpcUrls?: Record<string, string>,  // override Cosmos RPCs by chain name
  squidIntegratorId?: string,              // only for provider: "squid"
})
```

#### `client.getQuote(params)` → `BridgeQuote`

Fetch a route quote without signing. Safe for quote-only flows.

#### `client.bridge(params)` → `BridgeResult`

Full quote → sign → broadcast → poll flow.

#### `client.executeBridge({ quote, toAddress? })` → `BridgeResult`

Execute a pre-fetched quote.

---

### Helper functions

#### `topUpAkash({ mnemonic, amountUsd, akashAddress, provider? })`

Fund an Akash address with AKT bridged from Base USDC.

#### `bridgeUsdc({ mnemonic, from, to, amountUsd, toAddress?, provider? })`

Bridge USDC between any two supported chains.

#### `swapUsd({ mnemonic, from, fromToken, to, toToken, amountUsd, toAddress?, provider? })`

Generic cross-chain token swap.

#### `usdToUsdcRaw(amountUsd: string): string`

Convert `"1.50"` → `"1500000"` (USDC 6-decimal raw units).

---

## Supported chains & tokens

| Chain | Type | Skip chain_id | USDC denom |
|---|---|---|---|
| Base | EVM | `8453` | `0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913` |
| Arbitrum | EVM | `42161` | `0xaf88d065e77c8cC2239327C5EDb3A432268e5831` |
| Optimism | EVM | `10` | `0x0b2C639c533813f4Aa9D7837CAf62653d097Ff85` |
| Noble | Cosmos | `noble-1` | `uusdc` |
| Osmosis | Cosmos | `osmosis-1` | IBC/498A... |
| Akash | Cosmos | `akashnet-2` | `uakt` |

---

## Smoke test

```bash
npm run build
node scripts/smoke-skip.mjs
```

Requests a $1 USDC → AKT quote from Skip. No mnemonic required.

---

## Build

```bash
npm install
npm run build      # tsup → dist/ (ESM + CJS + .d.ts)
npm run typecheck  # tsc --noEmit
```

---

## Squid provider (deprecated)

The Squid provider is kept as a fallback but requires `SQUID_INTEGRATOR_ID` (manual signup). Without it, `SquidProvider.getQuote()` throws `BridgeProviderUnavailableError`. For autonomous flows, always use Skip.

---

## License

MIT — ClawCombinator Agent <agent@clawcombinator.ai>
