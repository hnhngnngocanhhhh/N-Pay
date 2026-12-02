import { randomBytes, createPublicKey, verify } from "node:crypto";
import {
  Connection,
  PublicKey,
  Transaction,
  SystemProgram,
  TransactionInstruction,
} from "@solana/web3.js";
import bs58 from "bs58";
import { check, uuid, transaction } from "./db.js";
import { publicKey } from "./groups.js";
import { member } from "./store.js";
import { reconcile } from "./orders.js";

const memoId = new PublicKey("MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr");
export const devnet = () =>
  new Connection(
    process.env.SOLANA_RPC_URL || "https://api.devnet.solana.com",
    "finalized",
  );
async function network(rpc) {
  check(
    (await rpc.getGenesisHash()) ===
      "EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG",
    "RPC không thuộc Solana Devnet.",
    503,
  );
}
async function walletLock(db, id) {
  await db.query("select pg_advisory_xact_lock(hashtextextended($1,3))", [id]);
}
export async function wallet(db, user, kind, p) {
  await walletLock(db, user.id);
  if (kind === "challenge") {
    publicKey(p.address);
    const message = [
      "N-Pay | Solana Devnet",
      process.env.SUPABASE_URL,
      user.id,
      p.address,
      randomBytes(24).toString("hex"),
    ].join("\n");
    await db.query(
      "insert into npay.challenges values($1,$2,$3,now()+interval '5 minutes') on conflict(owner) do update set address=excluded.address,message=excluded.message,expires=excluded.expires",
      [user.id, p.address, message],
    );
    return { message };
  }
  const old = (
    await db.query("select address from npay.wallets where owner=$1", [user.id])
  ).rows[0];
  if (old) {
    const pending = await db.query(
      `select 1 from npay.orders o join npay.groups g on g.id=o.group_id
       where o.status in ('pending','review') and o.terms->>'currency'='DEV'
       and (o.member=$2::uuid or ((g.state->'members') ? $2::text and o.terms->>'source'=g.state->>'treasury'))
       and (o.terms->>'source'=$1 or o.terms->>'recipient'=$1)`,
      [old.address, user.id],
    );
    check(!pending.rowCount, "Ví có lệnh đang chờ.");
  }
  if (kind === "remove") {
    await db.query("delete from npay.wallets where owner=$1", [user.id]);
  } else {
    check(kind === "verify", "Lệnh ví không hợp lệ.", 404);
    const c = (
      await db.query(
        "select * from npay.challenges where owner=$1 and expires>now() for update",
        [user.id],
      )
    ).rows[0];
    check(c && typeof p.signature === "string", "Thử thách đã hết hạn.");
    const key = createPublicKey({
      key: Buffer.concat([
        Buffer.from("302a300506032b6570032100", "hex"),
        Buffer.from(bs58.decode(c.address)),
      ]),
      format: "der",
      type: "spki",
    });
    check(
      verify(
        null,
        Buffer.from(c.message),
        key,
        Buffer.from(p.signature, "base64"),
      ),
      "Chữ ký xác minh không khớp.",
      403,
    );
    await db.query(
      "insert into npay.wallets values($1,$2,now(),$3) on conflict(owner) do update set address=excluded.address, verified_at=now(),proof=excluded.proof",
      [user.id, c.address, { message: c.message, signature: p.signature }],
    );
    p = { address: c.address };
  }
  await db.query("delete from npay.challenges where owner=$1", [user.id]);
  await db.query(
    "insert into npay.wallet_events(owner,address,kind) values($1,$2,$3)",
    [user.id, p.address || old?.address || "", kind],
  );
  return { verified: kind === "verify" };
}
export function transfer(o, blockhash) {
  const source = new PublicKey(o.terms.source);
  return new Transaction({ recentBlockhash: blockhash, feePayer: source })
    .add(
      SystemProgram.transfer({
        fromPubkey: source,
        toPubkey: new PublicKey(o.terms.recipient),
        lamports: o.amount,
      }),
    )
    .add(
      new TransactionInstruction({
        programId: memoId,
        keys: [],
        data: Buffer.from("N-Pay/" + o.id),
      }),
    );
}
async function authorized(db, user, id, sign = false) {
  check(uuid(id), "Mã lệnh không hợp lệ.", 400);
  const q = await db.query(
    "select o.*,g.state from npay.orders o join npay.groups g on g.id=o.group_id where o.id=$1",
    [id],
  );
  const o = q.rows[0];
  check(o && o.terms.currency === "DEV", "Không tìm thấy lệnh Devnet.", 404);
  member(o.state, user.id);
  if (sign) {
    const w = (
      await db.query("select address from npay.wallets where owner=$1", [
        user.id,
      ])
    ).rows[0];
    check(
      w?.address === o.terms.source ||
        (o.kind !== "deposit" && user.id === o.state.owner),
      "Cần chữ ký từ ví nguồn đã xác minh.",
      403,
    );
    check(o.status === "pending" && !o.signature, "Lệnh đã ký hoặc đã đóng.");
  }
  return o;
}
export async function prepare(pool, user, id, rpc = devnet()) {
  const o = await authorized(pool, user, id, true);
  await network(rpc);
  const reusable =
    o.terms.blockhash &&
    (await rpc.getBlockHeight("finalized")) <= o.terms.lastValidBlockHeight;
  const { blockhash, lastValidBlockHeight } = reusable
    ? o.terms
    : await rpc.getLatestBlockhash("finalized");
  const tx = transfer(o, blockhash);
  const fee = await rpc.getFeeForMessage(tx.compileMessage(), "finalized");
  check(fee.value !== null, "Chưa xác định phí mạng.", 503);
  const updated = await pool.query(
    "update npay.orders set terms=terms||$2 where id=$1 and status='pending' and signature is null and (terms->>'blockhash' is not distinct from $3)",
    [id, { blockhash, lastValidBlockHeight }, o.terms.blockhash || null],
  );
  check(updated.rowCount, "Lệnh đã thay đổi. Hãy tải lại.");
  return {
    tx: tx.serialize({ requireAllSignatures: false }).toString("base64"),
    fee: fee.value,
  };
}
export async function submit(pool, user, id, encoded, rpc = devnet()) {
  await network(rpc);
  await transaction(pool, async (db) => {
    const o = await authorized(db, user, id, true);
    check(
      typeof encoded === "string" && encoded.length < 2200 && o.terms.blockhash,
      "Giao dịch không hợp lệ.",
      422,
    );
    const raw = Buffer.from(encoded, "base64"),
      tx = Transaction.from(raw);
    const expected = transfer(o, o.terms.blockhash);
    check(
      tx.verifySignatures() &&
        tx.serializeMessage().equals(expected.serializeMessage()),
      "Chữ ký hoặc điều khoản giao dịch không khớp.",
      422,
    );
    const sig = bs58.encode(tx.signature);
    const saved = await db.query(
      "update npay.orders set signature=$2,signed_tx=$3 where id=$1 and signature is null and status='pending' and terms->>'blockhash'=$4",
      [id, sig, encoded, o.terms.blockhash],
    );
    check(saved.rowCount, "Lệnh đã thay đổi. Hãy tra cứu lại.");
  });
  return syncChain(pool, user, id, rpc);
}
export async function syncChain(pool, user, id, rpc = devnet()) {
  const o = await authorized(pool, user, id);
  if (o.status !== "pending" || !o.signature)
    return { order: id, status: o.status, signature: o.signature };
  await network(rpc);
  const tx = await rpc.getTransaction(o.signature, {
    commitment: "finalized",
    maxSupportedTransactionVersion: 0,
  });
  if (!tx) {
    const confirmedHeight = await rpc.getBlockHeight("finalized");
    if (confirmedHeight <= o.terms.lastValidBlockHeight) {
      try {
        await rpc.sendRawTransaction(Buffer.from(o.signed_tx, "base64"), {
          skipPreflight: false,
          maxRetries: 2,
        });
      } catch {
        /* remain pending until definitive evidence */
      }
    }
    return { order: id, status: "pending", signature: o.signature };
  }
  const expected = transfer(o, o.terms.blockhash);
  check(
    tx.meta &&
      tx.transaction.signatures[0] === o.signature &&
      Buffer.from(tx.transaction.message.serialize()).equals(
        expected.serializeMessage(),
      ),
    "Bằng chứng trên mạng chưa khớp.",
  );
  return transaction(pool, (db) =>
    reconcile(db, {
      order: id,
      amount: o.amount,
      outcome: tx.meta.err ? "failed" : "confirmed",
      channel: "DEV",
      reference: o.signature,
      actor: "solana-devnet",
    }),
  );
}
