import {
  AccountRole,
  appendTransactionMessageInstruction,
  createKeyPairSignerFromPrivateKeyBytes,
  createTransactionMessage,
  getBase64EncodedWireTransaction,
  getCompiledTransactionMessageDecoder,
  getPublicKeyFromAddress,
  getSignatureFromTransaction,
  getTransactionDecoder,
  setTransactionMessageFeePayerSigner,
  setTransactionMessageLifetimeUsingBlockhash,
  signTransactionMessageWithSigners,
  verifySignature,
} from "@solana/kit";

export const DEVNET = "EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG";
const MEMO = "MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr";
const commitment = { commitment: "finalized" };

export function receiptChain({
  seed = process.env.RECEIPT_SOLANA_SEED,
  url = process.env.RECEIPT_SOLANA_RPC || "https://api.devnet.solana.com",
  genesis = DEVNET,
  previousIssuers = (process.env.RECEIPT_PREVIOUS_ISSUERS || "")
    .split(",")
    .filter(Boolean),
} = {}) {
  const endpoint = new URL(url);
  if (genesis === "5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d")
    throw Error("Receipt signing is disabled on Mainnet");
  if (genesis === DEVNET && endpoint.protocol !== "https:")
    throw Error("Devnet RPC requires HTTPS");
  if (genesis !== DEVNET && endpoint.hostname !== "127.0.0.1")
    throw Error("A local test validator must use loopback");
  let key;
  async function signer() {
    if (!seed) return null;
    key ??= createKeyPairSignerFromPrivateKeyBytes(
      Buffer.from(seed.trim(), "base64"),
    );
    return key;
  }
  async function rpc(method, ...params) {
    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
      signal: AbortSignal.timeout(4500),
    });
    if (!response.ok) throw Error("Solana RPC unavailable");
    const result = await response.json();
    if (result.error || !Object.hasOwn(result, "result"))
      throw Error("Solana RPC request failed");
    return result.result;
  }
  return {
    genesis,
    async identity() {
      return (await signer())?.address ?? null;
    },
    async checkNetwork() {
      if ((await rpc("getGenesisHash")) !== genesis)
        throw Error("Unexpected Solana network");
    },
    async prepare(memo) {
      const payer = await signer();
      if (!payer) return { state: "unconfigured" };
      const { value: balance } = await rpc(
        "getBalance",
        payer.address,
        commitment,
      );
      if (!balance) return { state: "funds" };
      const { value: block } = await rpc("getLatestBlockhash", {
        commitment: "confirmed",
      });
      let msg = setTransactionMessageFeePayerSigner(
        payer,
        createTransactionMessage({ version: "legacy" }),
      );
      msg = setTransactionMessageLifetimeUsingBlockhash(
        {
          blockhash: block.blockhash,
          lastValidBlockHeight: BigInt(block.lastValidBlockHeight),
        },
        msg,
      );
      msg = appendTransactionMessageInstruction(
        {
          programAddress: MEMO,
          accounts: [
            { address: payer.address, role: AccountRole.READONLY_SIGNER },
          ],
          data: Buffer.from(memo, "ascii"),
        },
        msg,
      );
      const tx = await signTransactionMessageWithSigners(msg);
      const [{ value: fee }, rent] = await Promise.all([
        rpc(
          "getFeeForMessage",
          Buffer.from(tx.messageBytes).toString("base64"),
          { commitment: "confirmed" },
        ),
        rpc("getMinimumBalanceForRentExemption", 0, commitment),
      ]);
      if (!Number.isSafeInteger(fee) || fee <= 0 || fee > 5000)
        return { state: "limited" };
      if (balance < fee || (balance > fee && balance - fee < rent))
        return { state: "funds" };
      return {
        issuer: payer.address,
        signature: getSignatureFromTransaction(tx),
        wire: getBase64EncodedWireTransaction(tx),
        height: block.lastValidBlockHeight,
      };
    },
    async send(wire, signature) {
      const result = await rpc("sendTransaction", wire, {
        encoding: "base64",
        preflightCommitment: "confirmed",
        maxRetries: 1,
      });
      if (result !== signature) throw Error("Unexpected transaction signature");
    },
    async lookup(row, memo) {
      const tx = await rpc("getTransaction", row.signature, {
        ...commitment,
        encoding: "base64",
        maxSupportedTransactionVersion: 0,
      });
      if (tx === null) return null;
      if (!tx.meta || tx.meta.err !== null) return { state: "review" };
      if (tx.transaction?.[1] !== "base64" || tx.transaction[0] !== row.wire)
        return { state: "mismatch" };
      const decoded = getTransactionDecoder().decode(
        Buffer.from(tx.transaction[0], "base64"),
      );
      const msg = getCompiledTransactionMessageDecoder().decode(
        decoded.messageBytes,
      );
      const ix = msg.instructions[0];
      const valid =
        (row.issuer === (await signer())?.address ||
          previousIssuers.includes(row.issuer)) &&
        msg.staticAccounts[0] === row.issuer &&
        msg.header.numSignerAccounts === 1 &&
        msg.instructions.length === 1 &&
        msg.staticAccounts[ix.programAddressIndex] === MEMO &&
        ix.accountIndices?.length === 1 &&
        ix.accountIndices[0] === 0 &&
        Buffer.from(ix.data ?? []).equals(Buffer.from(memo)) &&
        getSignatureFromTransaction(decoded) === row.signature &&
        (await verifySignature(
          await getPublicKeyFromAddress(row.issuer),
          decoded.signatures[row.issuer],
          decoded.messageBytes,
        ));
      return valid
        ? { state: "verified", slot: tx.slot }
        : { state: "mismatch" };
    },
    async submissionStatus(signature, lastHeight) {
      const { value } = await rpc("getSignatureStatuses", [signature], {
        searchTransactionHistory: true,
      });
      if (value[0]) return value[0].err ? "review" : "pending";
      const height = await rpc("getBlockHeight", commitment);
      return height > Number(lastHeight) ? "expired" : "resend";
    },
  };
}
