import { randomUUID } from "node:crypto";
import { amount, check, label, uuid } from "./db.js";
import { Banks, VietQRStatus } from "vietnam-qr-pay";
import { claimedUnits, totalClaimed } from "../../../shared/trip-items.mjs";

// Allocate whole dong exactly. Stable tie-breaking makes a shared item reproducible.
function divide(total, weights) {
  const entries = Object.entries(weights).filter(([, weight]) => weight > 0);
  const denominator = BigInt(
    entries.reduce((sum, [, weight]) => sum + weight, 0),
  );
  const parts = entries.map(([id, weight]) => {
    const numerator = BigInt(total) * BigInt(weight);
    return {
      id,
      value: Number(numerator / denominator),
      remainder: numerator % denominator,
    };
  });
  parts.sort((a, b) =>
    a.remainder === b.remainder
      ? a.id.localeCompare(b.id)
      : a.remainder > b.remainder
        ? -1
        : 1,
  );
  const leftover = total - parts.reduce((sum, p) => sum + p.value, 0);
  return Object.fromEntries(
    parts.map((p, i) => [p.id, p.value + Number(i < leftover)]),
  );
}

export function billShares(bill) {
  const subtotals = {};
  for (const item of bill.items) {
    const diners = bill.people.filter((id) =>
      bill.choices[id]?.includes(item.id),
    );
    if (
      !diners.length ||
      (item.units && totalClaimed(bill, item.id) !== item.units)
    )
      return null;
    const amounts = divide(
      item.amount,
      Object.fromEntries(
        diners.map((id) => [id, claimedUnits(bill, id, item.id)]),
      ),
    );
    for (const [id, n] of Object.entries(amounts))
      subtotals[id] = (subtotals[id] || 0) + n;
  }
  return divide(bill.total, subtotals);
}

export function tripLedger(trip) {
  const pairs = new Map(),
    spent = {};
  function add(from, to, value) {
    if (from === to || !value) return;
    const [a, b] = [from, to].sort();
    const key = a + "/" + b;
    pairs.set(key, (pairs.get(key) || 0) + (from === a ? value : -value));
  }
  for (const bill of trip.bills) {
    if (bill.status !== "posted") continue;
    for (const [person, n] of Object.entries(bill.shares)) {
      spent[person] = (spent[person] || 0) + n;
      add(person, bill.payer, n);
    }
  }
  for (const payment of trip.payments) {
    if (payment.status === "confirmed")
      add(payment.from, payment.to, -payment.amount);
  }
  const debts = [];
  for (const [key, n] of pairs) {
    const [a, b] = key.split("/");
    if (n)
      debts.push({
        from: n > 0 ? a : b,
        to: n > 0 ? b : a,
        amount: Math.abs(n),
      });
  }
  return { spent, debts };
}

export function applyTripCommand(g, actor, kind, p, now) {
  const trip = g.trip;
  check(
    trip && g.members[actor]?.status === "active",
    "Bạn chưa tham gia chuyến đi.",
    403,
  );
  if (kind === "trip.budget") {
    if (p.remove === true) delete trip.budgets[actor];
    else trip.budgets[actor] = amount(p.amount);
    return {};
  }
  if (kind === "trip.advance-plan") {
    check(actor === g.owner, "Chỉ người tạo chuyến được đặt mức góp.", 403);
    check(!trip.closed, "Chuyến đi đã kết thúc.");
    check(
      uuid(p.collector) && g.members[p.collector]?.status === "active",
      "Người thu không hợp lệ.",
      422,
    );
    check(
      !trip.advancePlan ||
        trip.advancePlan.collector === p.collector ||
        !trip.payments.some((s) => s.purpose === "advance"),
      "Đã có mã góp cho người thu hiện tại.",
    );
    trip.advancePlan = { collector: p.collector, target: amount(p.target) };
    return {};
  }
  if (kind === "trip.advance-report") {
    const entry = trip.payments.find((s) => s.id === p.payment);
    check(
      entry?.method === "advance_manual" && entry.from === actor,
      "Chỉ người góp được báo đã chuyển.",
      403,
    );
    check(entry.status === "awaiting_transfer", "Mã góp này đã đóng.");
    entry.status = "pending";
    return { payment: entry.id };
  }
  if (kind === "trip.rename") {
    check(actor === g.owner, "Chỉ người tạo chuyến được đổi tên.", 403);
    check(p.previous === g.name, "Tên chuyến đi đã thay đổi. Hãy tải lại.");
    g.name = label(p.name, "tên chuyến đi", 90);
    return { name: g.name };
  }
  if (kind === "trip.payout") {
    trip.payouts ??= {};
    const prior = trip.payouts[actor];
    if (p.remove === true) {
      delete trip.payouts[actor];
    } else {
      check(
        Banks.some(
          (b) =>
            b.bin === p.bin &&
            b.vietQRStatus === VietQRStatus.TRANSFER_SUPPORTED,
        ) &&
          typeof p.account === "string" &&
          /^\d{6,19}$/.test(p.account),
        "Kiểm tra ngân hàng và số tài khoản nhận.",
        422,
      );
      trip.payouts[actor] = {
        bin: p.bin,
        account: p.account,
        holder: label(p.holder, "tên chủ tài khoản", 70),
      };
    }
    const updated = trip.payouts[actor];
    if (
      prior &&
      (prior.bin !== updated?.bin || prior.account !== updated?.account)
    ) {
      for (const intent of trip.payments) {
        if (intent.to === actor && intent.status === "awaiting_transfer") {
          intent.status = "bank_cancelled";
          intent.resolved = now;
        }
      }
    }
    return {};
  }
  if (kind === "trip.close") {
    check(actor === g.owner, "Chỉ người tạo chuyến được kết thúc chuyến.", 403);
    check(
      !trip.bills.some((b) => b.status === "choosing"),
      "Vẫn còn hóa đơn đang chọn món.",
    );
    trip.closed = now;
    for (const entry of trip.payments) {
      if (entry.purpose === "advance" && entry.status === "awaiting_transfer") {
        entry.status = "bank_cancelled";
        entry.resolved = now;
      }
    }
    return {};
  }
  if (kind === "trip.payment") {
    check(
      p.channel === undefined || ["cash", "transfer"].includes(p.channel),
      "Hình thức trả tiền không hợp lệ.",
      422,
    );
    check(
      uuid(p.to) && g.members[p.to]?.status === "active" && p.to !== actor,
      "Người nhận không hợp lệ.",
      422,
    );
    const outstanding =
      tripLedger(trip).debts.find((d) => d.from === actor && d.to === p.to)
        ?.amount || 0;
    check(
      !trip.payments.some(
        (s) =>
          s.from === actor &&
          s.to === p.to &&
          ["pending", "awaiting_transfer", "bank_review"].includes(s.status),
      ),
      "Đã có lần trả đang chờ người nhận xác nhận.",
    );
    const n = amount(p.amount);
    check(n <= outstanding, "Số tiền vượt quá khoản còn nợ.");
    const id = randomUUID();
    trip.payments.push({
      id,
      from: actor,
      to: p.to,
      ...(p.channel && { channel: p.channel }),
      amount: n,
      created: now,
      status: "pending",
    });
    return { payment: id };
  }
  if (kind === "trip.settle-all") {
    const debts = tripLedger(trip).debts.filter((d) => d.from === actor);
    check(
      debts.length &&
        Array.isArray(p.debts) &&
        p.debts.length === debts.length &&
        debts.every((d) =>
          p.debts.some((row) => row?.to === d.to && row.amount === d.amount),
        ),
      "Công nợ đã thay đổi. Hãy kiểm tra lại.",
    );
    check(
      !trip.payments.some(
        (s) =>
          s.from === actor &&
          ["pending", "awaiting_transfer", "bank_review"].includes(s.status),
      ),
      "Đã có lần trả đang chờ người nhận xác nhận.",
    );
    const payments = debts.map((d) => ({
      id: randomUUID(),
      ...d,
      created: now,
      status: "pending",
    }));
    trip.payments.push(...payments);
    return { payments: payments.map((p) => p.id) };
  }
  if (kind === "trip.received" || kind === "trip.reject") {
    const payment = trip.payments.find((s) => s.id === p.payment);
    check(
      payment?.to === actor,
      "Chỉ người nhận được xác nhận khoản trả.",
      403,
    );
    check(payment.status === "pending", "Khoản trả đã được xử lý.");
    payment.status = kind === "trip.received" ? "confirmed" : "rejected";
    payment.resolved = now;
    return { payment: payment.id };
  }
  if (kind === "trip.sepay-cancel") {
    const intent = trip.payments.find(
      (s) => s.id === p.payment && s.status === "awaiting_transfer",
    );
    check(
      intent && [intent.from, intent.to].includes(actor),
      "Không thể đóng yêu cầu SePay này.",
    );
    intent.status = "bank_cancelled";
    intent.resolved = now;
    return { payment: intent.id };
  }
  check(!trip.closed, "Chuyến đi đã kết thúc.");
  if (kind === "trip.bill" || kind === "trip.edit-bill") {
    const existing =
      kind === "trip.edit-bill"
        ? trip.bills.find((b) => b.id === p.bill)
        : null;
    if (kind === "trip.edit-bill") {
      check(existing, "Không tìm thấy hóa đơn.", 404);
      check(
        [existing.author, existing.payer].includes(actor),
        "Chỉ người đăng hoặc người ứng tiền được sửa hóa đơn.",
        403,
      );
      check(existing.status === "choosing", "Hóa đơn đã chốt hoặc đã hủy.");
      check(
        p.revision === (existing.revision || 1),
        "Hóa đơn đã được sửa. Hãy tải lại trước khi tiếp tục.",
      );
    }
    const payer = p.payer;
    check(
      Array.isArray(p.people) &&
        p.people.length &&
        p.people.every(
          (id) => uuid(id) && g.members[id]?.status === "active",
        ) &&
        new Set(p.people).size === p.people.length &&
        p.people.includes(payer),
      "Chọn người ứng tiền và người có mặt.",
      422,
    );
    check(
      Array.isArray(p.items) && p.items.length > 0 && p.items.length <= 150,
      "Hóa đơn cần từ 1 đến 150 dòng.",
      422,
    );
    const items = p.items.map((row) => {
      if (row?.units != null)
        check(
          Number.isInteger(row.units) && row.units >= 1 && row.units <= 999,
          "Số suất trên hóa đơn phải từ 1 đến 999.",
          422,
        );
      return {
        id: randomUUID(),
        name: label(row?.name, "tên món"),
        amount: amount(row?.amount),
        ...(row?.units != null ? { units: row.units } : {}),
      };
    });
    const total = amount(p.total);
    const adjustment = p.adjustment ?? 0;
    check(
      Number.isSafeInteger(adjustment) &&
        total === items.reduce((s, row) => s + row.amount, 0) + adjustment,
      "Tổng các món và điều chỉnh phải khớp hóa đơn.",
      422,
    );
    const id = existing?.id || randomUUID();
    const updated = {
      id,
      title: label(p.title, "tên hóa đơn"),
      payer,
      people: p.people,
      items,
      total,
      adjustment,
      created: existing?.created || now,
      author: existing?.author || actor,
      choices: {},
      status: "choosing",
      photo: Boolean(p.photo || existing?.photo),
      revision: existing ? (existing.revision || 1) + 1 : 1,
      ...(existing ? { updated: now, editor: actor, counts: {} } : {}),
    };
    // An edit invalidates all prior claims; no debt exists until everyone accepts again.
    if (existing) Object.assign(existing, updated);
    else trip.bills.push(updated);
    return { bill: id, revision: updated.revision };
  }
  const bill = trip.bills.find((b) => b.id === p.bill);
  check(bill, "Không tìm thấy hóa đơn.", 404);
  check(bill.status === "choosing", "Hóa đơn đã chốt hoặc đã hủy.");
  check(
    (p.revision ?? 1) === (bill.revision || 1),
    "Hóa đơn đã được sửa. Hãy tải lại trước khi tiếp tục.",
  );
  if (kind === "trip.cancel") {
    check(
      bill.author === actor || bill.payer === actor,
      "Chỉ người đăng hoặc người ứng tiền được hủy.",
      403,
    );
    bill.status = "cancelled";
  } else {
    check(kind === "trip.choose", "Không tìm thấy lệnh.", 404);
    check(bill.people.includes(actor), "Bạn không thuộc hóa đơn này.", 403);
    check(
      Array.isArray(p.items) &&
        p.items.length <= bill.items.length &&
        new Set(p.items).size === p.items.length &&
        p.items.every((id) => bill.items.some((i) => i.id === id)),
      "Lựa chọn món không hợp lệ.",
      422,
    );
    const counts = p.counts ?? {};
    check(
      typeof counts === "object" &&
        !Array.isArray(counts) &&
        Object.keys(counts).every(
          (id) =>
            p.items.includes(id) &&
            bill.items.some((item) => item.id === id && item.units),
        ),
      "Lựa chọn số suất không hợp lệ.",
      422,
    );
    const accepted = {};
    for (const item of bill.items.filter(
      (item) => item.units && p.items.includes(item.id),
    )) {
      const n = Object.hasOwn(counts, item.id) ? counts[item.id] : 1;
      check(
        Number.isInteger(n) && n > 0 && n <= item.units,
        "Lựa chọn số suất không hợp lệ.",
        422,
      );
      check(
        n + totalClaimed(bill, item.id, actor) <= item.units,
        "Số suất còn lại đã thay đổi. Kiểm tra lại số suất bạn chọn.",
      );
      accepted[item.id] = n;
    }
    bill.counts ??= {};
    bill.counts[actor] = accepted;
    bill.choices[actor] = p.items;
    if (bill.people.every((id) => Object.hasOwn(bill.choices, id))) {
      const shares = billShares(bill);
      if (shares) {
        bill.shares = shares;
        bill.status = "posted";
        bill.posted = now;
      }
    }
  }
  return { bill: bill.id, status: bill.status };
}

export function billPhotoBytes(photo) {
  check(
    typeof photo === "string" &&
      photo.length <= 1600000 &&
      /^[A-Za-z0-9+/]+={0,2}$/.test(photo),
    "Ảnh quá lớn hoặc không hợp lệ.",
    422,
  );
  const bytes = Buffer.from(photo, "base64");
  check(
    bytes.length >= 4 &&
      bytes[0] === 255 &&
      bytes[1] === 216 &&
      bytes[2] === 255 &&
      bytes.at(-2) === 255 &&
      bytes.at(-1) === 217,
    "Ảnh hóa đơn phải là JPEG.",
    422,
  );
  return bytes;
}

export async function saveBillPhoto(db, group, bill, photo) {
  if (!photo) return;
  const bytes = billPhotoBytes(photo);
  // The command holds the group row lock until the photo and bill commit together.
  const activePhotos = group.trip.bills
    .filter((entry) => entry.photo && entry.status !== "cancelled")
    .map((entry) => entry.id);
  const matches = await db.query(
    "select bill_id from npay.trip_photos where group_id=$1 and bill_id=any($2::uuid[]) and image=$3",
    [group.id, activePhotos, bytes],
  );
  check(
    !matches.rowCount || matches.rows.some((row) => row.bill_id === bill),
    "Ảnh này đã có trong một hóa đơn của chuyến đi. Hãy kiểm tra danh sách hóa đơn.",
  );
  await db.query(
    "insert into npay.trip_photos(group_id,bill_id,image) values($1,$2,$3) on conflict(group_id,bill_id) do update set image=excluded.image",
    [group.id, bill, bytes],
  );
}
