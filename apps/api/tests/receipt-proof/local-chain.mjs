import { receiptChain, MAINNET } from "../../src/receipt-chain.js";

export function localTestChain() {
  const url = process.env.NPAY_PROOF_TEST_RPC;
  if (!url) return undefined;
  const seed = process.env.NPAY_PROOF_TEST_SEED;
  const genesis = process.env.NPAY_PROOF_TEST_GENESIS;
  if (
    new URL(url).hostname !== "127.0.0.1" ||
    !seed ||
    !genesis ||
    genesis === MAINNET
  )
    throw Error("The integration test requires an isolated local validator");
  return receiptChain({ seed, url, genesis, previousIssuers: [] });
}
