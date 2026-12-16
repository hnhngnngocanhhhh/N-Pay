import { check, label } from "../db.js";
import { available, holding } from "../fund.js";
import { tripLedger } from "../trips.js";
import { object, redact } from "./groq.js";

function tripFacts(g, uid, t, add) {
  const { trip, members } = g;
  const { spent, debts } = tripLedger(trip);
  const posted = trip.bills.filter((bill) => bill.status === "posted");
  const choosing = trip.bills.filter((bill) => bill.status === "choosing");
  const budget = trip.budgets[uid];
  const mine = spent[uid] || 0;
  const name = (id) => (id === uid ? t("tôi", "me") : members[id].name);
  const sum = (side) =>
    debts.reduce(
      (total, row) => total + (row[side] === uid ? row.amount : 0),
      0,
    );
  const total = add(
    t("Tổng chi đã chốt", "Total posted"),
    posted.reduce((s, bill) => s + bill.total, 0),
    "/summary",
  );
  const spending = add(
    t("Tôi đã tiêu", "My spending"),
    mine,
    "/summary/" + uid,
  );
  const owe = add(t("Tôi còn phải trả", "I owe"), sum("from"), "/debts");
  const receive = add(t("Tôi cần nhận lại", "Owed to me"), sum("to"), "/debts");
  const topics = {
    summary: [total, spending],
    owe: [owe],
    receive: [receive],
    budget: [],
    pending: [],
  };
  if (budget != null) {
    const limit = add(t("Ngân sách của tôi", "My budget"), budget, "");
    const left = add(t("Ngân sách còn lại", "Budget left"), budget - mine, "");
    topics.budget.push(left, limit);
  }
  add(t("Hóa đơn chờ chọn món", "Open receipts"), choosing.length, "", "count");
  add(
    t("Hóa đơn đã chốt", "Posted receipts"),
    posted.length,
    "/summary",
    "count",
  );
  for (const { from, to, amount } of debts) {
    const pair = add(
      t("Còn nợ", "Owes") + " · " + name(from) + " → " + name(to),
      amount,
      "/debts",
    );
    if (from === uid) topics.owe.push(pair);
    if (to === uid) topics.receive.push(pair);
  }
  for (const p of trip.payments.slice().reverse()) {
    if (p.from !== uid && p.to !== uid) continue;
    if (
      !["confirmed", "pending", "awaiting_transfer", "bank_review"].includes(
        p.status,
      )
    )
      continue;
    const kind =
      p.purpose === "advance"
        ? t("Góp trước", "Advance")
        : t("Trả nợ", "Repayment");
    const status =
      p.status === "confirmed"
        ? t("đã nhận", "received")
        : t("đang chờ", "pending");
    add(
      kind + " · " + name(p.from) + " → " + name(p.to) + " · " + status,
      p.amount,
      "/debts?payment=" + p.id,
    );
  }
  for (const bill of choosing) {
    const waiting = bill.people.filter(
      (id) => !Object.hasOwn(bill.choices, id),
    );
    const state = waiting.length
      ? t("Chờ ", "Waiting for ") + waiting.map(name).join(", ")
      : t("Thiếu phần", "Unclaimed items");
    const open = add(
      state + " · " + bill.title,
      bill.total,
      "/bills/" + bill.id,
    );
    if (waiting.includes(uid) || (!waiting.length && bill.people.includes(uid)))
      topics.pending.push(open);
  }
  for (const [id, value] of Object.entries(spent)) {
    if (id !== uid)
      add(t("Đã tiêu", "Spent") + " · " + name(id), value, "/summary/" + id);
  }
  for (const bill of posted.slice().reverse()) {
    const path = "/bills/" + bill.id;
    add(
      bill.title + t(" · ứng bởi ", " · paid by ") + name(bill.payer),
      bill.total,
      path,
    );
    if (bill.shares[uid])
      add(
        t("Phần của tôi", "My share") + " · " + bill.title,
        bill.shares[uid],
        path,
      );
  }
  return topics;
}

// Use the model to identify the question. Only the ledger determines who owes whom.
function tripAnswer(topics, requested, t) {
  const money = (value) => value.toLocaleString(t("vi-VN", "en-GB")) + " ₫";
  const lines = [],
    sources = [];
  for (const key of new Set(requested)) {
    const rows = topics[key];
    const value = rows[0]?.value;
    sources.push(...rows);
    switch (key) {
      case "owe":
        lines.push(
          value
            ? t("Bạn còn phải trả ", "You owe ") + money(value) + "."
            : t(
                "Bạn đã hết nợ trong chuyến đi này.",
                "You owe nothing on this trip.",
              ),
        );
        break;
      case "receive":
        lines.push(
          value
            ? t("Bạn cần nhận ", "You are owed ") + money(value) + "."
            : t(
                "Bạn đã nhận đủ tiền theo sổ.",
                "No repayments are due to you.",
              ),
        );
        break;
      case "summary":
        lines.push(
          t("Tổng chi đã chốt là ", "Posted expenses total ") +
            money(value) +
            t(". Phần của bạn là ", ". Your share is ") +
            money(rows[1].value) +
            ".",
        );
        break;
      case "budget":
        if (!rows.length)
          lines.push(
            t("Bạn chưa đặt ngân sách cá nhân.", "You have not set a budget."),
          );
        else
          lines.push(
            (value < 0
              ? t("Bạn vượt ngân sách ", "You are over budget by ")
              : t("Ngân sách còn lại là ", "Your remaining budget is ")) +
              money(Math.abs(value)) +
              ".",
          );
        break;
      case "pending":
        lines.push(
          rows.length
            ? t(
                "Hóa đơn cần bạn kiểm tra hoặc chọn món",
                "Receipts needing your attention",
              ) +
                " · " +
                rows.length
            : t(
                "Bạn đã xử lý hết các hóa đơn đang chờ.",
                "No receipts need your attention.",
              ),
        );
        break;
    }
  }
  return { answer: lines.join("\n"), sources };
}

function fundFacts(g, uid, t, add) {
  const members = Object.values(g.members).filter((m) => m.status !== "left");
  add(
    t("Tổng quỹ nhóm", "Group balance"),
    members.reduce((s, m) => s + m.balance, 0),
    "",
  );
  add(t("Số dư của tôi", "My balance"), g.members[uid].balance, "/fund");
  add(t("Đang giữ", "Held"), holding(g, uid), "/fund");
  add(t("Có thể dùng", "Available"), available(g, uid), "/fund");
  for (const loan of Object.values(g.loans)) {
    if (![loan.borrower, loan.lender].includes(uid)) continue;
    if (!loan.outstanding && loan.status !== "pending") continue;
    const role =
      loan.borrower === uid
        ? t("Tôi vay", "Borrowed")
        : t("Tôi cho vay", "Lent");
    const status =
      loan.status === "pending"
        ? t("Chờ duyệt", "Pending")
        : t("Còn nợ", "Outstanding");
    add(
      role + " · " + status + " · " + g.activities[loan.activity].title,
      loan.outstanding || loan.amount,
      "/loans/" + loan.id,
    );
  }
  for (const activity of Object.values(g.activities)) {
    const part = activity.parts[uid];
    if (!part || activity.status === "cancelled") continue;
    const status =
      activity.status === "proposal" && part.consent === null
        ? t("Chờ tôi duyệt", "Awaiting my approval")
        : activity.status;
    add(
      activity.title + " · " + status + t(" · phần của tôi", " · my share"),
      part.share,
      "/a/" + activity.id,
    );
  }
}

export async function askLedger(groq, g, uid, body, language) {
  const t = (vi, en) => (language === "vi" ? vi : en);
  const facts = [];
  function add(title, value, path, unit = "VND") {
    const fact = { title: redact(title).slice(0, 120), value, unit, path };
    facts.push(fact);
    return fact;
  }
  const topics = g.trip ? tripFacts(g, uid, t, add) : null;
  if (!g.trip) fundFacts(g, uid, t, add);
  // Prioritize relevant detail on long ledgers. Keep the authoritative totals first.
  const question = label(body.text, "câu hỏi", 800);
  if (facts.length > 80) {
    const words = question
      .toLowerCase()
      .split(/\s+/)
      .filter((word) => word.length >= 2);
    const details = facts.splice(12).map((fact) => {
      const title = fact.title.toLowerCase();
      return {
        fact,
        score: words.filter((word) => title.includes(word)).length,
      };
    });
    details.sort((a, b) => b.score - a.score);
    facts.push(...details.slice(0, 68).map((entry) => entry.fact));
  }
  const history = body.history ?? [];
  check(
    Array.isArray(history) && history.length <= 3,
    "Kiểm tra câu hỏi.",
    422,
  );
  const result = await groq.generate({
    name: "ledger",
    instruction: [
      topics
        ? "First classify the user's question, independent of whether balances are zero. Set topics to all that apply: owe (who I owe / tôi nợ ai), receive (who owes me / ai nợ tôi), budget (my remaining budget), summary (overall trip expenses), pending (receipts waiting on me). For general personal debt questions include both owe and receive. When topics is nonempty return empty answer and empty sources; N-Pay will answer from the ledger. For other questions use an empty topics array and answer below."
        : "",
      "Answer the current question in the requested language in at most four concise plain-text sentences. Use previous questions only to resolve follow-ups. Only discuss this N-Pay ledger. If information is missing say so. Details may be partial, totals are authoritative. Never sum partial lists. Pending receipts and pending transfers are excluded from posted balances.",
      "Cite the most relevant facts in sources as zero-based indexes (up to six). To mention an amount or count in answer, write [[index]] using its fact index, e.g. [[2]]. The app inserts the formatted amount. Never output any other digits, amounts, currency symbols, calculations or URLs. Do not instruct anyone to transfer money or confirm a payment.",
    ].join("\n"),
    data: {
      language,
      type: g.trip ? "trip" : "fund",
      facts: facts.map(({ title, value, unit }, index) => ({
        index,
        title,
        value,
        unit,
      })),
      previousQuestions: history.map((text) =>
        redact(label(text, "câu hỏi", 800)),
      ),
      question: redact(question),
    },
    schema: object({
      ...(topics && {
        topics: {
          type: "array",
          items: { type: "string", enum: Object.keys(topics) },
        },
      }),
      answer: { type: "string" },
      sources: { type: "array", items: { type: "integer" } },
    }),
  });
  const invalid = "Groq trả về kết quả chưa hợp lệ. Hãy thử lại.";
  if (topics) {
    check(
      Array.isArray(result.topics) &&
        result.topics.every(
          (key) => typeof key === "string" && Object.hasOwn(topics, key),
        ),
      invalid,
      502,
    );
    if (result.topics.length) return tripAnswer(topics, result.topics, t);
  }
  check(
    typeof result.answer === "string" &&
      result.answer.trim() &&
      result.answer.length <= 1800 &&
      Array.isArray(result.sources),
    invalid,
    502,
  );
  const references = new Set();
  const placeholder = /\[\[(\d+)\]\]/g;
  const plain = result.answer.replace(placeholder, "");
  const answer = result.answer.replace(placeholder, (_, index) => {
    const fact = facts[index];
    check(fact, invalid, 502);
    references.add(Number(index));
    return (
      fact.value.toLocaleString(t("vi-VN", "en-GB")) +
      (fact.unit === "VND" ? " ₫" : "")
    );
  });
  for (const index of result.sources) {
    check(Number.isInteger(index) && facts[index], invalid, 502);
    references.add(index);
  }
  const sources = [...references].slice(0, 6).map((index) => facts[index]);
  // If the model typed its own figures, show only the selected ledger rows.
  if (/[\d₫]|https?:|www\.|VND/i.test(plain)) {
    check(sources.length, invalid, 502);
    return {
      answer: t(
        "Bạn có thể đối chiếu các khoản sau trong sổ.",
        "Check these entries in your ledger.",
      ),
      sources,
    };
  }
  return { answer: answer.trim(), sources };
}
