import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { canonical, check, transaction, uuid } from "./db.js";
import { DEVNET } from "./receipt-chain.js";
import { setTimeout as sleep } from "node:timers/promises";

function digest(groupId, bill, image, salt) {
  if (
    !bill ||
    bill.status !== "posted" ||
    !bill.posted ||
    !bill.shares ||
    Object.values(bill.shares).reduce((n, share) => n + share, 0) !==
      bill.total ||
    Boolean(bill.photo) !== Boolean(image)
  )
    return null;
  const snapshot = {
    groupId,
    bill,
    currency: "VND",
    photoSha256: image
      ? createHash("sha256").update(image).digest("hex")
      : null,
  };
  return createHash("sha256")
    .update("npay.receipt.v1\0")
    .update(salt)
    .update(JSON.stringify(canonical(snapshot)))
    .digest("hex");
}

async function insertProof(db, gid, bill, image) {
  const salt = randomBytes(32);
  const hash = digest(gid, bill, image, salt);
  check(hash, "Thiếu dữ liệu gốc của biên nhận.");
  await db.query(
    "insert into npay.receipt_proofs(group_id,bill_id,salt,digest) values($1,$2,$3,$4) on conflict do nothing",
    [gid, bill.id, salt, hash],
  );
}

export async function queuePostedBill(db, gid, bill) {
  const { rows } = await db.query(
    "select image from npay.trip_photos where group_id=$1 and bill_id=$2",
    [gid, bill.id],
  );
  await insertProof(db, gid, bill, rows[0]?.image);
}

async function snapshot(db, gid, bid, viewer = null) {
  const { rows } = await db.query(
    `select b as bill,p.image from npay.groups g
      cross join lateral jsonb_array_elements(g.state->'trip'->'bills') b
      left join npay.trip_photos p on p.group_id=g.id and p.bill_id=$2
      where g.id=$1 and b->>'id'=$2::uuid::text and
        ($3::text is null or g.state->'members'->$3::text->>'status'='active')`,
    [gid, bid, viewer],
  );
  return rows[0];
}

export async function advanceProof(pool, chain, gid, bid, manual = false) {
  // Serialize decisions for this bill. Network sends happen only after the signed bytes commit.
  const action = await transaction(pool, async (db) => {
    const row = (
      await db.query(
        "select * from npay.receipt_proofs where group_id=$1 and bill_id=$2 for update skip locked",
        [gid, bid],
      )
    ).rows[0];
    if (!row) return { state: "pending" };
    const save = async (state, seconds, slot = null) => {
      await db.query(
        "update npay.receipt_proofs set state=$3,next_try=now()+$4*interval '1 second',verified_slot=coalesce($5,verified_slot) where group_id=$1 and bill_id=$2",
        [gid, bid, state, seconds, slot],
      );
      return {
        state,
        ...(state === "verified" && {
          signature: row.signature,
          issuer: row.issuer,
          slot,
          ...(chain.genesis === DEVNET && {
            explorer: "https://explorer.solana.com/tx/" + row.signature + "?cluster=devnet",
          }),
        }),
      };
    };
    const current = await snapshot(db, gid, bid);
    if (
      !current ||
      digest(gid, current.bill, current.image, row.salt) !== row.digest
    )
      return save("mismatch", 0);
    if (row.state === "review") return { state: "review" };
    if (!manual && row.next_try > new Date())
      return { state: row.state === "verified" ? "pending" : row.state };

    const memo = "npay:receipt:v1:" + row.digest;
    let signed;
    try {
      if (!row.signature && !(await chain.identity()))
        return save("unconfigured", 600);
      await chain.checkNetwork();
      if (row.signature) {
        const proof = await chain.lookup(row, memo);
        if (proof) return save(proof.state, 0, proof.slot);
        // A previously finalized tx can disappear from a non-archival RPC. Never issue a replacement.
        if (row.verified_slot != null) return save("unavailable", 60);
        if (Date.now() - row.signed_at.getTime() > 24 * 3600_000)
          return save("review", 0);
        const status = await chain.submissionStatus(
          row.signature,
          row.last_height,
        );
        if (status === "review" || status === "pending") return save(status, 8);
        if (status === "resend") {
          await save("pending", 8);
          return { state: "pending", wire: row.wire, signature: row.signature };
        }
      }
      signed = await chain.prepare(memo);
    } catch {
      return save("unavailable", 60);
    }
    if (signed.state)
      return save(signed.state, signed.state === "funds" ? 60 : 300);
    await db.query("select pg_advisory_xact_lock(89412106)");
    const spent = (
      await db.query(
        "select count(*)::int as count from npay.receipt_signatures where created_at>now()-interval '24 hours'",
      )
    ).rows[0].count;
    if (spent >= 100) return save("limited", 1800);
    await db.query(
      "insert into npay.receipt_signatures(signature) values($1)",
      [signed.signature],
    );
    await db.query(
      `update npay.receipt_proofs set issuer=$3,signature=$4,wire=$5,last_height=$6,signed_at=now(),
       next_try=now()+interval '8 seconds',state='pending' where group_id=$1 and bill_id=$2`,
      [gid, bid, signed.issuer, signed.signature, signed.wire, signed.height],
    );
    return { state: "pending", wire: signed.wire, signature: signed.signature };
  });
  if (action.wire) {
    try {
      await chain.send(action.wire, action.signature);
    } catch {
      return { state: "unavailable" };
    }
    return { state: "pending" };
  }
  return action;
}

export async function processPostedProof(pool, chain, gid, bid) {
  const start = Date.now();
  let result = await advanceProof(pool, chain, gid, bid);
  while (result.state === "pending" && Date.now() - start < 30000) {
    await sleep(8500);
    result = await advanceProof(pool, chain, gid, bid);
  }
}

export async function verifyReceipt(pool, chain, viewer, gid, bid) {
  check(uuid(gid) && uuid(bid), "Không tìm thấy hóa đơn.", 404);
  const current = await snapshot(pool, gid, bid, viewer);
  check(current, "Không tìm thấy hóa đơn.", 404);
  check(
    current.bill.status === "posted",
    "Chỉ kiểm tra được biên nhận của hóa đơn đã chốt.",
  );
  // Older posted bills are sealed from their current saved contents on first request.
  const exists = await pool.query(
    "select 1 from npay.receipt_proofs where group_id=$1 and bill_id=$2",
    [gid, bid],
  );
  if (!exists.rowCount)
    await insertProof(pool, gid, current.bill, current.image);
  return advanceProof(pool, chain, gid, bid, true);
}

export async function drainProofs(pool, chain, limit = 18) {
  const { rows } = await pool.query(
    "select group_id,bill_id from npay.receipt_proofs where verified_slot is null and state not in ('review','mismatch') and next_try<=now() order by next_try limit $1",
    [limit],
  );
  const start = Date.now();
  let checked = 0;
  for (let i = 0; i < rows.length && Date.now() - start < 30000; i += 3) {
    const batch = rows.slice(i, i + 3);
    await Promise.all(
      batch.map((row) => advanceProof(pool, chain, row.group_id, row.bill_id)),
    );
    checked += batch.length;
  }
  return { checked };
}

export function cronAuthorized(header, secret) {
  if (!secret || !header) return false;
  const hash = (s) => createHash("sha256").update(s).digest();
  return timingSafeEqual(hash(header), hash("Bearer " + secret));
}
