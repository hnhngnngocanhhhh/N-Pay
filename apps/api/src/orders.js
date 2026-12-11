import { randomBytes, randomUUID } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { check, amount, label, uuid, Problem } from "./db.js";
import {
  allocation,
  deposit,
  groupActivity,
  holding,
  obligations,
  pay,
} from "./fund.js";
import { locked, record } from "./store.js";

export async function publicOrders(db, gid) {
  return (
    await db.query(
      "select id,member,kind,amount,status,terms,bank_reference,created_at from npay.orders where group_id=$1 order by created_at desc",
      [gid],
    )
  ).rows;
}
export async function acceptAllocation(db, g, id, p, now) {
  check(uuid(p.order), "Mã lệnh không hợp lệ.");
  const o = (
    await db.query(
      "select * from npay.orders where id=$1 and group_id=$2 for update",
      [p.order, g.id],
    )
  ).rows[0];
  check(
    o?.member === id && o.kind === "deposit" && o.status === "review",
    "Chỉ chủ lệnh được xác nhận lại phân bổ.",
    403,
  );
  check(o.bank_reference, "Thiếu chứng từ đã xác minh.");
  const returning = await db.query(
    "select 1 from npay.orders where terms->>'returnFor'=$1 and status<>'failed'",
    [o.id],
  );
  check(!returning.rowCount, "Đã có lệnh hoàn về nguồn.");
  const plan = allocation(g, id, o.amount);
  check(isDeepStrictEqual(plan, p.plan), "Phân bổ đã thay đổi.");
  deposit(g, id, o.amount, o.id, now);
  await db.query(
    "update npay.orders set status='confirmed',terms=terms||$2 where id=$1",
    [o.id, { originalPlan: o.terms.plan, plan }],
  );
  return {
    order: o.id,
    status: "confirmed",
    amount: o.amount,
    plan,
    reference: o.bank_reference,
  };
}
export async function createOrder(db, g, id, action, p) {
  const kind = action.split(".")[0],
    order = randomUUID();
  let n,
    terms = {
      currency: g.currency,
      source: id,
      recipient: g.bank,
    };
  if (kind === "deposit") {
    n = amount(p.amount);
    const plan = allocation(g, id, n);
    check(
      isDeepStrictEqual(p.plan, plan),
      "Phân bổ đã thay đổi. Hãy xem trước lại.",
    );
    terms.plan = plan;
  } else if (kind === "return") {
    check(uuid(p.order), "Mã lệnh không hợp lệ.");
    const original = (
      await db.query("select * from npay.orders where id=$1 and group_id=$2", [
        p.order,
        g.id,
      ])
    ).rows[0];
    check(
      original?.member === id &&
        original.kind === "deposit" &&
        original.status === "review",
      "Chỉ chủ khoản nạp chờ xử lý được xin hoàn về nguồn.",
      403,
    );
    n = original.amount;
    terms.returnFor = original.id;
    terms.recipient =
      "Hoàn về tài khoản gửi theo chứng từ " + original.bank_reference;
  } else if (kind === "refund") {
    check(
      g.members[id].status === "leaving" &&
        !obligations(g, id) &&
        holding(g, id) === 0,
      "Còn cam kết cần hoàn tất trước khi hoàn vốn.",
    );
    n = amount(g.members[id].balance);
    terms.recipient = label(p.recipient, "tài khoản nhận hoàn vốn");
  } else {
    const a = groupActivity(g, p.activity, p.version);
    check(
      a.creator === id && a.status === "held",
      "Chỉ người tạo được gửi lệnh chi đã chốt.",
      403,
    );
    n = a.total;
    terms = {
      ...terms,
      activity: a.id,
      version: a.version,
      recipient: a.recipient,
    };
    a.status = "paying";
    a.order = order;
  }
  terms.bankMemo = "NP" + randomBytes(10).toString("hex").toUpperCase();
  await db.query(
    "insert into npay.orders(id,group_id,member,kind,amount,status,terms) values($1,$2,$3,$4,$5,'pending',$6)",
    [order, g.id, id, kind, n, terms],
  );
  return { order, amount: n, activity: terms.activity };
}
export async function reconcile(
  db,
  { order, outcome, reference, amount: received, actor, channel },
) {
  check(uuid(order), "Mã lệnh không hợp lệ.", 400);
  const first = (
    await db.query("select group_id from npay.orders where id=$1", [order])
  ).rows[0];
  check(first, "Lệnh không tồn tại.", 404);
  const g = await locked(db, first.group_id),
    before = structuredClone(g);
  const o = (
    await db.query("select * from npay.orders where id=$1 for update", [order])
  ).rows[0];
  check(
    channel === "VND" &&
      o.terms.currency === channel &&
      ["confirmed", "failed"].includes(outcome),
    "Kênh hoặc kết quả không hợp lệ.",
  );
  check(amount(received) === o.amount, "Số tiền trên chứng từ không khớp.");
  reference = label(reference, "mã chứng từ", 160);
  if (o.status === "returned") {
    check(
      outcome === "confirmed" && o.bank_reference === reference,
      "Khoản nạp đã hoàn về nguồn.",
    );
    return { order, status: "returned" };
  }
  if (["confirmed", "failed"].includes(o.status)) {
    check(
      o.status === outcome && o.bank_reference === reference,
      "Lệnh đã có kết quả cuối.",
    );
    return { order, status: o.status };
  }
  check(
    o.status !== "review" || outcome === "confirmed",
    "Khoản đã nhận cần phân bổ lại hoặc hoàn về nguồn.",
  );
  if (o.bank_reference)
    check(o.bank_reference === reference, "Sai chứng từ đang đối soát.");
  if (o.status === "review") return { order, status: "review" };
  const a = g.activities[o.terms.activity];
  let details = {
    order,
    amount: o.amount,
    activity: o.terms.activity,
    reference,
    status: outcome,
  };
  if (outcome === "confirmed") {
    if (o.kind === "deposit") {
      try {
        const current = allocation(g, o.member, o.amount);
        check(
          isDeepStrictEqual(current, o.terms.plan),
          "Phân bổ đã thay đổi sau khi nhận tiền.",
        );
        details.plan = deposit(
          g,
          o.member,
          o.amount,
          order,
          new Date().toISOString(),
        );
      } catch (e) {
        if (!(e instanceof Problem)) throw e;
        details.status = "review";
        details.reason = e.message;
      }
    } else if (o.kind === "return") {
      const returned = await db.query(
        "update npay.orders set status='returned',terms=terms||$2 where id=$1 and status='review'",
        [o.terms.returnFor, { returnOrder: o.id }],
      );
      check(returned.rowCount, "Khoản nạp không còn chờ hoàn.");
    } else if (o.kind === "refund") {
      check(
        !obligations(g, o.member) && g.members[o.member].balance >= o.amount,
        "Hồ sơ hoàn vốn cần đối soát.",
      );
      g.members[o.member].balance -= o.amount;
    } else pay(g, a);
  } else if (o.kind === "payment") {
    check(a.status === "paying", "Sai trạng thái lệnh.");
    a.status = "held";
    delete a.order;
  }
  if (details.status === "review" && o.status === "review")
    return { order, status: "review" };
  await db.query(
    "update npay.orders set status=$2,bank_reference=$3 where id=$1",
    [order, details.status, channel === "VND" ? reference : null],
  );
  return record(db, g, before, actor, o.kind + "." + details.status, details);
}
