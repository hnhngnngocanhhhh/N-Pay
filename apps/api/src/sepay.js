import {
  createHash,
  createHmac,
  randomBytes,
  randomUUID,
  timingSafeEqual,
} from "node:crypto";
import express from "express";
import { amount, check, transaction, uuid } from "./db.js";
import { locked, record } from "./store.js";
import { tripLedger } from "./trips.js";

// Configure one independently signed webhook per verified receiving account.
export function sepayConnections(
  json = process.env.SEPAY_RECEIVERS_JSON || "[]",
) {
  let rows;
  try {
    rows = JSON.parse(json);
  } catch {
    throw Error("SEPAY_RECEIVERS_JSON không hợp lệ.");
  }
  const seen = new Set();
  if (!Array.isArray(rows))
    throw Error("SEPAY_RECEIVERS_JSON phải là một mảng.");
  return rows.map((row) => {
    if (
      !row ||
      typeof row.id !== "string" ||
      !/^[a-z0-9-]{1,64}$/.test(row.id) ||
      !uuid(row.owner) ||
      typeof row.bin !== "string" ||
      !/^\d{6}$/.test(row.bin) ||
      typeof row.account !== "string" ||
      !/^\d{6,19}$/.test(row.account) ||
      typeof row.gateway !== "string" ||
      !row.gateway.trim() ||
      typeof row.secret !== "string" ||
      row.secret.length < 16
    )
      throw Error("Kiểm tra cấu hình tài khoản nhận SePay.");
    const identifiers = [
      "id:" + row.id,
      "account:" + row.bin + "/" + row.account,
      "secret:" + row.secret,
    ];
    if (identifiers.some((key) => seen.has(key)))
      throw Error("Mỗi webhook SePay cần tài khoản, mã và khóa riêng.");
    identifiers.forEach((key) => seen.add(key));
    const tag = createHash("sha256")
      .update([row.owner, row.bin, row.account].join("/"))
      .digest("hex");
    return { ...row, tag };
  });
}
export function connectionFor(connections, owner, payout) {
  return connections.find(
    (c) =>
      c.owner === owner &&
      c.bin === payout?.bin &&
      c.account === payout?.account,
  );
}

function balance(trip, from, to) {
  return (
    tripLedger(trip).debts.find((d) => d.from === from && d.to === to)
      ?.amount ?? 0
  );
}

export async function requestSepay(
  db,
  g,
  actor,
  p,
  now,
  connections,
  advance = false,
) {
  const trip = g.trip,
    from = p.from ?? actor,
    to = advance ? trip.advancePlan?.collector : p.to,
    n = amount(p.amount);
  if (advance) {
    check(
      !trip.closed && trip.advancePlan,
      "Chuyến chưa mở góp trước hoặc đã kết thúc.",
    );
  }
  check(
    actor === from || actor === to,
    "Bạn không được tạo mã cho hai người khác.",
    403,
  );
  check(
    g.members[from]?.status === "active" &&
      g.members[to]?.status === "active" &&
      to !== from,
    "Người nhận không hợp lệ.",
    422,
  );
  const payout = trip.payouts?.[to];
  const connection = connectionFor(connections, to, payout);
  check(
    payout && (advance || connection),
    advance
      ? "Người thu cần lưu tài khoản nhận."
      : "Tài khoản nhận chưa kết nối SePay.",
  );
  check(
    !trip.payments.some(
      (s) =>
        s.from === from &&
        s.to === to &&
        ["pending", "awaiting_transfer", "bank_review"].includes(s.status),
    ),
    "Hãy xử lý lần trả đang mở trước.",
  );
  if (!advance)
    check(n <= balance(trip, from, to), "Số tiền vượt quá khoản còn nợ.");
  const id = randomUUID(),
    code =
      (connection ? "NPAY" : "GOP") +
      randomBytes(8).toString("hex").toUpperCase();
  if (connection)
    await db.query(
      "insert into npay.sepay_codes(code,group_id,payment) values ($1,$2,$3)",
      [code, g.id, id],
    );
  trip.payments.push({
    id,
    from,
    to,
    amount: n,
    credited: 0,
    code,
    ...(connection && { tag: connection.tag }),
    ...(advance && { purpose: "advance" }),
    created: now,
    status: "awaiting_transfer",
    method: connection ? "sepay_request" : "advance_manual",
  });
  return { payment: id };
}

// Group members can see the ledger. Bank details and the transfer memo are only
// needed by the two people involved in the request.
export function publicSepayPayment(p, viewer, connections, payouts) {
  if (p.method === "sepay" && p.from !== viewer && p.to !== viewer) {
    const { providerId, bankReference, ...shared } = p;
    return shared;
  }
  if (!["sepay_request", "advance_manual"].includes(p.method)) return p;
  const { tag, code, ...entry } = p;
  if (p.from !== viewer && p.to !== viewer) return entry;
  const c =
    p.method === "advance_manual"
      ? payouts?.[p.to]
      : connections.find((c) => c.tag === tag);
  return {
    ...entry,
    code,
    ...(c && p.status === "awaiting_transfer"
      ? { transferTo: { bin: c.bin, account: c.account } }
      : {}),
  };
}

function finishIntent(intent, n, now) {
  intent.credited += n;
  if (
    intent.status === "awaiting_transfer" &&
    intent.credited >= intent.amount
  ) {
    intent.status = "funded";
    intent.resolved = now;
  }
}

export function reviewSepay(g, actor, p, now) {
  const entry = g.trip.payments.find(
    (s) => s.id === p.payment && s.status === "bank_review",
  );
  check(
    entry && entry.to === actor,
    "Chỉ người nhận được xử lý khoản cần đối chiếu.",
    403,
  );
  check(
    ["apply", "dismiss"].includes(p.decision),
    "Lựa chọn không hợp lệ.",
    422,
  );
  entry.resolved = now;
  entry.status = p.decision === "apply" ? "confirmed" : "dismissed";
  if (entry.status === "confirmed") {
    finishIntent(
      g.trip.payments.find((s) => s.id === entry.intent),
      entry.amount,
      now,
    );
  }
  return { payment: entry.id };
}

function transferCode(payload) {
  // A bank may prepend its own reference. Never choose between two different codes.
  const codes = new Set();
  for (const text of [payload.content, payload.code]) {
    if (typeof text !== "string") continue;
    for (const match of text
      .toUpperCase()
      .matchAll(/NPAY[0-9A-F]{16}(?![0-9A-Z])/g))
      codes.add(match[0]);
  }
  return codes.size === 1 ? [...codes][0] : null;
}

async function receive(db, c, p) {
  check(
    p &&
      Number.isSafeInteger(p.id) &&
      p.id > 0 &&
      ["in", "out"].includes(p.transferType),
    "Dữ liệu SePay không hợp lệ.",
    422,
  );
  if (
    p.transferType !== "in" ||
    p.accountNumber !== c.account ||
    typeof p.gateway !== "string" ||
    p.gateway.trim().toLowerCase() !== c.gateway.trim().toLowerCase()
  )
    return;
  const code = transferCode(p);
  if (!code) return;
  const route = (
    await db.query(
      "select group_id,payment from npay.sepay_codes where code=$1",
      [code],
    )
  ).rows[0];
  if (!route) return;
  const g = await locked(db, route.group_id),
    trip = g.trip;
  const intent = trip.payments.find((s) => s.id === route.payment);
  if (!intent || intent.tag !== c.tag || intent.to !== c.owner) return;
  const n = p.transferAmount;
  check(Number.isSafeInteger(n) && n > 0, "Số tiền SePay không hợp lệ.", 422);
  const auto =
    intent.status === "awaiting_transfer" &&
    (intent.purpose === "advance" ||
      (n <= intent.amount - intent.credited &&
        n <= balance(trip, intent.from, intent.to)));
  const inserted = await db.query(
    "insert into npay.sepay_receipts(transaction_id,code,amount,outcome) values ($1,$2,$3,$4) on conflict(transaction_id) do nothing returning transaction_id",
    [p.id, code, n, auto ? "credited" : "review"],
  );
  if (!inserted.rowCount) return;
  const before = structuredClone(g),
    now = new Date().toISOString();
  const payment = {
    id: randomUUID(),
    intent: intent.id,
    from: intent.from,
    to: intent.to,
    amount: n,
    method: "sepay",
    ...(intent.purpose === "advance" && { purpose: "advance" }),
    providerId: String(p.id),
    ...(typeof p.referenceCode === "string" && p.referenceCode.length <= 120
      ? { bankReference: p.referenceCode }
      : {}),
    created: now,
    status: auto ? "confirmed" : "bank_review",
  };
  trip.payments.push(payment);
  if (auto) {
    payment.resolved = now;
    finishIntent(intent, n, now);
  }
  await record(
    db,
    g,
    before,
    "bank:sepay",
    auto ? "trip.sepay-credit" : "trip.sepay-review-needed",
    { payment: payment.id, transaction: payment.providerId, amount: n },
  );
}

export function registerSepayWebhook(app, pool, connections) {
  app.post(
    "/api/webhooks/sepay/:connection",
    express.raw({ type: "application/json", limit: "32kb", inflate: false }),
    async (req, res) => {
      const c = connections.find(
        (connection) => connection.id === req.params.connection,
      );
      check(c, "Không tìm thấy webhook.", 404);
      const timestamp = req.get("X-SePay-Timestamp") || "",
        signature = req.get("X-SePay-Signature") || "";
      check(
        Buffer.isBuffer(req.body) &&
          /^\d{10}$/.test(timestamp) &&
          Math.abs(Date.now() / 1000 - Number(timestamp)) <= 300 &&
          /^sha256=[0-9a-f]{64}$/.test(signature),
        "Chữ ký SePay không hợp lệ.",
        401,
      );
      const expected = createHmac("sha256", c.secret)
        .update(timestamp + ".")
        .update(req.body)
        .digest();
      check(
        timingSafeEqual(expected, Buffer.from(signature.slice(7), "hex")),
        "Chữ ký SePay không hợp lệ.",
        401,
      );
      let payload;
      try {
        payload = JSON.parse(req.body.toString("utf8"));
      } catch {
        check(false, "Dữ liệu SePay không hợp lệ.", 422);
      }
      await transaction(pool, (db) => receive(db, c, payload));
      res.json({ success: true });
    },
  );
}
