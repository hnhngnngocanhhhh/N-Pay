import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID, generateKeyPairSync, sign } from "node:crypto";
import bs58 from "bs58";
import { Keypair, Transaction } from "@solana/web3.js";
import { cluster } from "./cluster.js";
import { transaction } from "../src/db.js";
import { createGroup, command } from "../src/groups.js";
import { wallet, prepare, submit, syncChain, transfer } from "../src/chain.js";
import { allocation } from "../src/fund.js";

test("Solana: chữ ký thật, lưu trước khi phát, lỗi điều khoản và chờ finalized", async (t) => {
  const { pool, close } = await cluster();
  t.after(close);
  const u = { id: randomUUID(), email: "owner@example.invalid" },
    keys = generateKeyPairSync("ed25519");
  const pair = Keypair.fromSeed(
    keys.privateKey.export({ format: "der", type: "pkcs8" }).subarray(-32),
  );
  const address = pair.publicKey.toString();
  const challenge = await transaction(pool, (db) =>
    wallet(db, u, "challenge", { address }),
  );
  await transaction(pool, (db) =>
    wallet(db, u, "verify", {
      signature: sign(
        null,
        Buffer.from(challenge.message),
        keys.privateKey,
      ).toString("base64"),
    }),
  );
  const treasury = Keypair.generate().publicKey.toString(),
    hash = Keypair.generate().publicKey.toString();
  const { group } = await transaction(pool, (db) =>
    createGroup(
      db,
      u,
      { name: "Test", currency: "DEV", treasury },
      new Date().toISOString(),
    ),
  );
  const groupState = async () =>
    (await pool.query("select state from npay.groups where id=$1", [group]))
      .rows[0].state;
  const plan = allocation(await groupState(), u.id, 25000);
  const { order } = await transaction(pool, (db) =>
    command(db, u, group, "deposit.request", { amount: 25000, plan }),
  );
  let chainTx = null,
    broadcasts = [];
  const rpc = {
    getGenesisHash: async () => "EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG",
    getLatestBlockhash: async () => ({
      blockhash: hash,
      lastValidBlockHeight: 250,
    }),
    getFeeForMessage: async () => ({ value: 5000 }),
    getBlockHeight: async () => 240,
    getTransaction: async () => chainTx,
    sendRawTransaction: async (raw) => {
      const saved = (
        await pool.query(
          "select signature,signed_tx from npay.orders where id=$1",
          [order],
        )
      ).rows[0];
      assert.ok(saved.signature);
      assert.equal(raw.toString("base64"), saved.signed_tx);
      broadcasts.push(saved.signature);
      return saved.signature;
    },
  };
  await assert.rejects(
    prepare(pool, u, order, { ...rpc, getGenesisHash: async () => "mainnet" }),
  );
  const prep = await prepare(pool, u, order, rpc);
  const tx = Transaction.from(Buffer.from(prep.tx, "base64"));
  for (const changed of [
    { amount: 25001 },
    {
      terms: {
        source: address,
        recipient: Keypair.generate().publicKey.toString(),
      },
    },
    { id: randomUUID() },
  ]) {
    const other = transfer(
      {
        id: order,
        terms: { source: address, recipient: treasury },
        amount: 25000,
        ...changed,
      },
      hash,
    );
    other.sign(pair);
    await assert.rejects(
      submit(pool, u, order, other.serialize().toString("base64"), rpc),
    );
  }
  const wrongSigner = Keypair.generate();
  const otherSource = transfer(
    {
      id: order,
      terms: { source: wrongSigner.publicKey.toString(), recipient: treasury },
      amount: 25000,
    },
    hash,
  );
  otherSource.sign(wrongSigner);
  await assert.rejects(
    submit(pool, u, order, otherSource.serialize().toString("base64"), rpc),
  );
  const otherProgram = Transaction.from(Buffer.from(prep.tx, "base64"));
  otherProgram.instructions[0].programId = Keypair.generate().publicKey;
  otherProgram.sign(pair);
  await assert.rejects(
    submit(pool, u, order, otherProgram.serialize().toString("base64"), rpc),
  );
  await assert.rejects(
    transaction(pool, (db) => wallet(db, u, "remove", {})),
    /Ví có lệnh đang chờ/,
  );
  tx.sign(pair);
  const sig = bs58.encode(tx.signature);
  assert.equal(
    (await submit(pool, u, order, tx.serialize().toString("base64"), rpc))
      .status,
    "pending",
  );
  assert.equal((await groupState()).members[u.id].balance, 0);
  assert.deepEqual(broadcasts, [sig]);
  chainTx = {
    meta: { err: null },
    transaction: { signatures: [sig], message: tx.compileMessage() },
  };
  await syncChain(pool, u, order, rpc);
  await syncChain(pool, u, order, rpc);
  assert.equal((await groupState()).members[u.id].balance, 25000);
});
