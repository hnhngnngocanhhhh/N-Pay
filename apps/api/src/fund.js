import { randomUUID } from "node:crypto";
import { amount, check, label, uuid } from "./db.js";

export const CAP = 300000;
export const newMember = (id, name) => ({
  id,
  name,
  balance: 0,
  activated: null,
  status: "active",
  restrictedUntil: null,
});
export const eligible = (m, now) =>
  m?.status === "active" &&
  m.activated &&
  (!m.restrictedUntil || m.restrictedUntil <= now);
export function holding(g, id) {
  return Object.values(g.activities).reduce(
    (sum, a) => sum + (a.parts[id]?.held || 0),
    0,
  );
}
export const available = (g, id) => g.members[id].balance - holding(g, id);
export const shortfall = (g, a, id) =>
  Math.max(0, a.parts[id].share - a.parts[id].held - available(g, id));
export function groupActivity(g, id, version) {
  const a = g.activities[id];
  check(uuid(id) && a, "Không tìm thấy hoạt động.", 404);
  check(
    a.version === version,
    "Đề xuất đã thay đổi. Hãy mở lại phiên bản mới.",
  );
  return a;
}
const open = (a) => ["proposal", "short"].includes(a.status);
const creator = (a, id) =>
  check(a.creator === id, "Chỉ người tạo hoạt động được thực hiện.", 403);
function expireLoans(g, id) {
  for (const l of Object.values(g.loans))
    if (l.activity === id && l.status === "pending") l.status = "expired";
}
function permitTerms(g, id, p, now) {
  check(eligible(g.members[id], now), "Bạn chưa đủ điều kiện tạo hoạt động.");
  const ids = p.participants;
  check(
    Array.isArray(ids) && ids.length >= 2 && new Set(ids).size === ids.length,
    "Chọn ít nhất hai thành viên khác nhau.",
    422,
  );
  check(
    ids.every((x) => uuid(x) && eligible(g.members[x], now)),
    "Danh sách có thành viên chưa đủ điều kiện.",
  );
  const total = amount(p.total);
  check(
    total >= ids.length && Math.ceil(total / ids.length) <= CAP,
    "Phần chia nằm ngoài hạn mức.",
  );
  const sorted = [...ids].sort();
  return {
    title: label(p.title, "tên hoạt động"),
    purpose: label(p.purpose, "mục đích", 600),
    recipient: label(p.recipient, "người hưởng và tài khoản nhận"),
    total,
    parts: Object.fromEntries(
      sorted.map((x, i) => [
        x,
        {
          share:
            Math.floor(total / ids.length) + (i < total % ids.length ? 1 : 0),
          held: 0,
          consent: null,
          cancel: false,
          abandoned: null,
        },
      ]),
    ),
  };
}
export function activityCommand(g, id, kind, p, now) {
  if (kind === "activity.create") {
    const a = {
      id: randomUUID(),
      creator: id,
      created: now,
      version: 1,
      status: "proposal",
      ...permitTerms(g, id, p, now),
    };
    g.activities[a.id] = a;
    return { activity: a.id, version: a.version };
  }
  const a = groupActivity(g, p.activity, p.version);
  const part = a.parts[id];
  switch (kind) {
    case "activity.edit":
      creator(a, id);
      check(
        open(a) && Object.values(a.parts).every((s) => !s.held),
        "Cần hủy phiên bản đã giữ tiền trước.",
      );
      expireLoans(g, a.id);
      Object.assign(a, permitTerms(g, id, p, now), {
        version: a.version + 1,
        status: "proposal",
      });
      break;
    case "activity.consent":
      check(open(a) && part, "Bạn không thể xác nhận đề xuất này.", 403);
      check(typeof p.agree === "boolean", "Thiếu quyết định.", 422);
      if (p.agree)
        check(eligible(g.members[id], now), "Bạn chưa đủ điều kiện tham gia.");
      part.consent = p.agree;
      a.status = "proposal";
      break;
    case "activity.close": {
      creator(a, id);
      check(open(a), "Hoạt động đã chốt hoặc đã đóng.");
      const rows = Object.entries(a.parts);
      check(
        rows.every(
          ([user, s]) => s.consent === true && eligible(g.members[user], now),
        ),
        "Từng người tham gia cần đủ điều kiện và đồng ý phiên bản hiện tại.",
      );
      const missing = rows.filter(([user]) => shortfall(g, a, user) > 0);
      if (missing.length) {
        a.status = "short";
        return {
          activity: a.id,
          status: a.status,
          missing: Object.fromEntries(
            missing.map(([user]) => [user, shortfall(g, a, user)]),
          ),
        };
      }
      for (const [, s] of rows) s.held = s.share;
      a.status = "held";
      expireLoans(g, a.id);
      break;
    }
    case "activity.cancel":
      check(
        open(a) || ["held", "cancelling"].includes(a.status),
        "Hoạt động không thể hủy ở bước này.",
      );
      if (a.status !== "cancelling") {
        creator(a, id);
        a.reason = label(p.reason, "lý do hủy", 500);
      }
      if (!open(a)) {
        if (a.status === "cancelling")
          check(part, "Chỉ người đã cam kết được duyệt hủy.", 403);
        if (part) part.cancel = true;
        a.status = "cancelling";
        if (!Object.values(a.parts).every((s) => s.cancel)) break;
      }
      for (const s of Object.values(a.parts)) s.held = 0;
      a.status = "cancelled";
      expireLoans(g, a.id);
      break;
    case "activity.leave":
      check(part, "Bạn không tham gia hoạt động.", 403);
      if (open(a)) {
        part.consent = false;
        a.status = "proposal";
        break;
      }
      check(
        ["held", "cancelling", "paying"].includes(a.status),
        "Hoạt động đã đóng.",
      );
      abandon(g, a, id, p, now);
      break;
    default:
      check(false, "Lệnh hoạt động không hợp lệ.", 400);
  }
  return { activity: a.id, version: a.version, status: a.status };
}
export function abandon(g, a, id, p, now) {
  const part = a.parts[id];
  check(p.ack === true, "Cần xác nhận giữ nghĩa vụ và hạn chế 168 giờ.");
  if (!part.abandoned) {
    part.abandoned = now;
    const until = new Date(Date.parse(now) + 168 * 3600000).toISOString();
    const m = g.members[id];
    if (!m.restrictedUntil || until > m.restrictedUntil)
      m.restrictedUntil = until;
  }
}
export function loanCommand(g, id, kind, p, now) {
  const a = groupActivity(g, p.activity, p.version);
  if (kind === "loan.request") {
    const lender = p.lender,
      n = amount(p.amount);
    check(
      a.status === "short" && a.parts[id] && eligible(g.members[id], now),
      "Chỉ người thiếu tiền trong hoạt động được yêu cầu vay.",
    );
    check(
      uuid(lender) && lender !== id && eligible(g.members[lender], now),
      "Người cho vay không hợp lệ.",
    );
    check(n <= shortfall(g, a, id), "Khoản vay vượt phần còn thiếu.");
    const loan = {
      id: randomUUID(),
      borrower: id,
      lender,
      activity: a.id,
      version: a.version,
      amount: n,
      outstanding: 0,
      status: "pending",
      created: now,
      repaid: [],
    };
    g.loans[loan.id] = loan;
    return { activity: a.id, loan: loan.id };
  }
  const l = g.loans[p.loan];
  check(
    uuid(p.loan) &&
      l &&
      l.activity === a.id &&
      l.version === a.version &&
      l.status === "pending",
    "Yêu cầu đã đóng hoặc thay đổi.",
  );
  if (kind === "loan.withdraw") {
    check(l.borrower === id, "Chỉ người vay được rút yêu cầu.", 403);
    l.status = "withdrawn";
  } else {
    check(l.lender === id, "Chỉ người cho vay được quyết định.", 403);
    if (kind === "loan.decline") l.status = "declined";
    else {
      check(
        kind === "loan.approve" && a.status === "short",
        "Khoản vay chưa thể giải ngân.",
      );
      const b = g.members[l.borrower],
        m = g.members[id],
        pSelf = a.parts[id];
      check(
        eligible(m, now) && eligible(b, now),
        "Thành viên chưa đủ điều kiện.",
      );
      check(
        l.amount <= shortfall(g, a, b.id) && b.balance + l.amount <= CAP,
        "Phần thiếu hoặc hạn mức đã thay đổi.",
      );
      check(
        available(g, id) - l.amount >= (pSelf ? pSelf.share - pSelf.held : 0),
        "Số dư còn lại không đủ cho phần của bạn.",
      );
      m.balance -= l.amount;
      b.balance += l.amount;
      a.parts[b.id].held += l.amount;
      l.status = "active";
      l.outstanding = l.amount;
      l.disbursed = now;
    }
  }
  l.decided = now;
  return { activity: a.id, loan: l.id, status: l.status };
}
export function allocation(g, id, n) {
  let remainder = amount(n);
  const payments = [],
    credits = {};
  const debts = Object.values(g.loans)
    .filter((l) => l.borrower === id && l.outstanding > 0)
    .sort(
      (a, b) =>
        a.disbursed.localeCompare(b.disbursed) || a.id.localeCompare(b.id),
    );
  for (const l of debts) {
    if (!remainder) break;
    const paid = Math.min(remainder, l.outstanding);
    payments.push({ loan: l.id, lender: l.lender, amount: paid });
    credits[l.lender] = (credits[l.lender] || 0) + paid;
    remainder -= paid;
  }
  credits[id] = remainder;
  for (const [user, credit] of Object.entries(credits)) {
    const room = CAP - g.members[user].balance;
    check(
      credit <= room,
      g.members[user].name + " chỉ còn có thể nhận " + room + " đơn vị.",
    );
  }
  return { payments, credits, remainder };
}
export function deposit(g, id, n, order, now) {
  const plan = allocation(g, id, n);
  for (const p of plan.payments) {
    const l = g.loans[p.loan];
    l.outstanding -= p.amount;
    l.repaid.push({ order, amount: p.amount, time: now });
    if (!l.outstanding) l.status = "paid";
  }
  for (const [user, credit] of Object.entries(plan.credits))
    g.members[user].balance += credit;
  if (g.members[id].balance === CAP && !g.members[id].activated)
    g.members[id].activated = now;
  return plan;
}
export function pay(g, a) {
  check(a.status === "paying", "Lệnh chi không còn hiệu lực.");
  for (const [id, s] of Object.entries(a.parts)) {
    check(s.held === s.share, "Phần giữ không khớp.");
    g.members[id].balance -= s.held;
    s.held = 0;
  }
  a.status = "paid";
}
export function obligations(g, id) {
  return (
    Object.values(g.loans).some(
      (l) => l.outstanding && [l.lender, l.borrower].includes(id),
    ) ||
    Object.values(g.activities).some(
      (a) =>
        !["paid", "cancelled"].includes(a.status) &&
        (a.creator === id ||
          a.parts[id]?.consent === true ||
          a.parts[id]?.held),
    )
  );
}
export function verifyGroup(g) {
  for (const [id, m] of Object.entries(g.members)) {
    check(
      Number.isSafeInteger(m.balance) &&
        m.balance >= 0 &&
        m.balance <= CAP &&
        available(g, id) >= 0,
      "Sổ quỹ không cân đối.",
      500,
    );
  }
}
