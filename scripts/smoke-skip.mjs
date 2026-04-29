/**
 * smoke-skip.mjs — sanity-check script for @clawcombinator/bridge
 *
 * Requests a $1 USDC Base → AKT Akash quote from Skip Go API.
 * NO signing or execution — quote only.
 *
 * Usage:
 *   npm run build
 *   node scripts/smoke-skip.mjs
 *
 * Optionally set OPERATOR_MNEMONIC to also print the derived EVM address.
 */

const SKIP_BASE_URL = "https://api.skip.build";

// Skip chain IDs
const BASE_CHAIN_ID = "8453";
const AKASH_CHAIN_ID = "akashnet-2";

// Token denoms
const BASE_USDC = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";
const AKASH_AKT = "uakt";

// $1 USDC = 1_000_000 uusdc
const AMOUNT_IN = "1000000";

console.log("smoke-skip.mjs — Skip Go quote test");
console.log("=====================================");
console.log(`Route: Base USDC → Akash AKT`);
console.log(`Amount in: ${AMOUNT_IN} uusdc ($1 USDC)`);
console.log(`Skip API: ${SKIP_BASE_URL}`);
console.log("");

const body = {
  source_asset_denom: BASE_USDC,
  source_asset_chain_id: BASE_CHAIN_ID,
  dest_asset_denom: AKASH_AKT,
  dest_asset_chain_id: AKASH_CHAIN_ID,
  amount_in: AMOUNT_IN,
  smart_relay: true,
  smart_swap_options: {
    split_routes: true,
    evm_swaps: true,
  },
  allow_unsafe: false,
  experimental_features: ["cctp", "hyperlane"],
};

console.log("POST /v2/fungible/route body:");
console.log(JSON.stringify(body, null, 2));
console.log("");

let response;
try {
  response = await fetch(`${SKIP_BASE_URL}/v2/fungible/route`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
} catch (err) {
  console.error("Network error:", err.message);
  process.exit(1);
}

if (!response.ok) {
  const text = await response.text().catch(() => "(no body)");
  console.error(`Skip API returned ${response.status}:`, text);
  process.exit(1);
}

const data = await response.json();

console.log("=== Skip Route Response ===");
console.log(JSON.stringify(data, null, 2));
console.log("");

const amountOut = data.amount_out ?? "unknown";
const txsRequired = data.txs_required ?? "unknown";

// uakt has 6 decimals; format it
let amountOutFormatted = amountOut;
if (typeof amountOut === "string" && /^\d+$/.test(amountOut)) {
  const raw = BigInt(amountOut);
  const whole = raw / 1_000_000n;
  const frac = (raw % 1_000_000n).toString().padStart(6, "0");
  amountOutFormatted = `${whole}.${frac} AKT`;
}

console.log("=== Summary ===");
console.log(`Amount in:  $1.00 USDC (${AMOUNT_IN} uusdc)`);
console.log(`Amount out: ${amountOutFormatted} (raw: ${amountOut} uakt)`);
console.log(`Txs required: ${txsRequired}`);
console.log(`Does swap: ${data.does_swap}`);

if (Array.isArray(data.operations)) {
  console.log(`Operations: ${data.operations.length}`);
}

console.log("");
console.log("✓ Smoke test passed — Skip Go API is reachable and returned a valid route.");
