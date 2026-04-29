# CLAUDE.md — @clawcombinator/bridge

Agent instructions and architecture notes.

---

## Key env vars

| Variable | Required for | Default |
|---|---|---|
| `OPERATOR_MNEMONIC` | Any execution (not quotes) | — |
| `SQUID_INTEGRATOR_ID` | Squid provider only | — |
| `BRIDGE_PROVIDER` | Provider selection | `skip` |
| `BASE_RPC` | EVM Base | `https://mainnet.base.org` |
| `ARBITRUM_RPC` | EVM Arbitrum | `https://arb1.arbitrum.io/rpc` |
| `OPTIMISM_RPC` | EVM Optimism | `https://mainnet.optimism.io` |
| `NOBLE_RPC` | Cosmos Noble | `https://noble-rpc.polkachu.com` |
| `OSMOSIS_RPC` | Cosmos Osmosis | `https://osmosis-rpc.polkachu.com` |
| `AKASH_RPC` | Cosmos Akash | `https://akash-rpc.polkachu.com` |

---

## EVM + Cosmos auto-derivation from one mnemonic

`OperatorWallet` derives all addresses from a single BIP-39 mnemonic:

- **EVM:** `mnemonicToAccount(mnemonic)` via viem → same `0x…` address across all EVM chains (Base, Arbitrum, Optimism)
- **Cosmos:** `DirectSecp256k1HdWallet.fromMnemonic(mnemonic, { prefix })` via `@cosmjs/proto-signing` → one bech32 address per prefix (`noble1…`, `osmo1…`, `akash1…`, `cosmos1…`)

The same HD derivation path (m/44'/118'/0'/0/0) is used for all Cosmos addresses (Cosmos standard). EVM uses m/44'/60'/0'/0/0 (Ethereum standard).

---

## cosmjs-types CJS interop

**Problem:** `cosmjs-types` ships CJS-only with a strict `exports` map that blocks ESM imports under NodeNext module resolution. TypeScript will raise TS2307 and Node will refuse `require()` from an ESM module context.

**Solution used in this repo:** `src/msg_transfer.ts` — a local inline implementation of the MsgTransfer Protobuf codec, compatible with the cosmjs `registry.register()` / `signAndBroadcast()` API. No dependency on `cosmjs-types`.

Alternative approaches (not used):
- `createRequire(import.meta.url)` + explicit path to `node_modules/cosmjs-types/…` — works but fragile
- Copy `.js` file from node_modules — same as inline but less transparent

---

## Skip Go API

Base URL: `https://api.skip.build` — **no authentication required**.

Key endpoints:
- `POST /v2/fungible/route` — get a route quote
- `POST /v2/fungible/msgs_direct` — get signed tx payloads for all hops
- `POST /v2/tx/track` — register a submitted tx for tracking
- `GET /v2/tx/status?chain_id=…&tx_hash=…` — poll tx state

### CCTP timing

EVM (Base) CCTP burn → Noble USDC receipt: **~13-22 minutes**. The EVM poll in `SkipProvider` waits up to 25 minutes and polls every 10 seconds for `CCTP_TRANSFER_RECEIVED`.

### Noble IBC timing

Noble → Akash IBC MsgTransfer: **~1-2 minutes**. Polled up to 5 minutes.

### Noble fee reserve

Before submitting a Noble IBC tx, query the actual on-chain uusdc balance and subtract the fee (50000 uusdc = 0.05 USDC, 500000 gas). Skip's quoted `amount_in` does not account for the Noble relay fee.

### Nonce handling (EVM)

Always query `publicClient.getTransactionCount({ address, blockTag: "pending" })` before sending an EVM tx. Viem's wallet client can cache the nonce from a prior tx in the same session, causing a nonce collision on rapid sequential sends.

---

## Proven live path (2026-04-29)

```
$50 USDC on Base → 96.03 AKT on Akash

tx[0] Base CCTP burn:
  0x6b35e48e9ec63eb34eba5076241c082627f07ee60ee1fecf3d96e704c7ba960e

tx[1] Noble IBC MsgTransfer:
  E4A3197E8D721BDC428DC2AE6C6B83DFCBB3FE5E99790A6F875F5B268A112E3F

End balance:
  96030105 uakt @ akash1knvf2fcd0alx4tyt2gcxt7yua646m32r53484h
```

---

## Build

```bash
npm install
npm run build      # tsup → dist/ (ESM + CJS + .d.ts)
npm run typecheck  # tsc --noEmit
node scripts/smoke-skip.mjs  # quote-only sanity check (no signing)
```
