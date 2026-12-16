import { amount, check, label, uuid } from "../db.js";
import { tripLedger, billPhotoBytes } from "../trips.js";
import { totalClaimed } from "../../../../shared/trip-items.mjs";
import { object, redact } from "./groq.js";
import { recentPostedBills } from "../../../../shared/trip-items.mjs";

const string = { type: "string" };
const integer = { type: "integer" };
const optionalNumber = { type: ["integer", "null"] };
const invalid = "Groq trả về kết quả chưa hợp lệ. Hãy thử lại.";

export async function draftBill(groq, body, language, vision) {
  if (vision) billPhotoBytes(body.photo);
  const result = await groq.generate({
    name: "bill",
    instruction: [
      "Extract a single VND receipt. Preserve merchant and item names. Ignore personal details, account numbers, paid/change and subtotal lines. No conversion from other currencies. Use empty items if unreadable or unrelated.",
      "Each amount is the whole line in integer VND, never unit price. 35k, 35 nghìn and 35.000 mean 35000. Multiply quantity by unit price only when explicit. Set units only for explicit portions greater than one, otherwise null. No guesses.",
      "adjustment is the signed sum of explicit taxes and fees minus discounts, otherwise 0. Never invent a balancing adjustment. total is the stated final total or null if missing. Use empty title if unknown.",
    ].join("\n"),
    data: vision
      ? { language, source: "receipt image" }
      : { language, note: label(body.text, "nội dung", 2000) },
    image: vision ? body.photo : undefined,
    schema: object({
      title: string,
      items: {
        type: "array",
        items: object({ name: string, amount: integer, units: optionalNumber }),
      },
      adjustment: integer,
      total: optionalNumber,
    }),
    tokens: 4096,
  });
  check(
    Array.isArray(result.items) &&
      result.items.length > 0 &&
      result.items.length <= 150,
    "Chưa nhận ra món và giá. Hãy thử lại với ảnh rõ hơn hoặc ghi rõ số tiền.",
    422,
  );
  check(
    typeof result.title === "string" &&
      result.title.length <= 160 &&
      Number.isSafeInteger(result.adjustment) &&
      Math.abs(result.adjustment) <= 2147483647,
    invalid,
    502,
  );
  const items = result.items.map((row) => {
    check(
      row?.units == null ||
        (Number.isInteger(row.units) && row.units > 0 && row.units <= 999),
      invalid,
      502,
    );
    return {
      name: label(row?.name, "tên món"),
      amount: amount(row.amount),
      ...(row.units > 1 && { units: row.units }),
    };
  });
  const calculated = items.reduce(
    (sum, row) => sum + row.amount,
    result.adjustment,
  );
  const estimated = !vision && result.total == null;
  const total = estimated
    ? amount(calculated)
    : result.total == null
      ? null
      : amount(result.total);
  return {
    title: result.title.trim(),
    items,
    adjustment: result.adjustment,
    total,
    estimated,
  };
}

export async function suggestChoices(groq, g, uid, body) {
  const bill = g.trip.bills.find((entry) => entry.id === body.bill);
  check(bill?.people.includes(uid), "Bạn không thuộc hóa đơn này.", 403);
  check(
    bill.status === "choosing" && (bill.revision || 1) === body.revision,
    "Hóa đơn đã được sửa. Hãy tải lại trước khi tiếp tục.",
  );
  const items = bill.items.map((item, index) => ({
    index,
    name: redact(item.name),
    available: item.units
      ? item.units - totalClaimed(bill, item.id, uid)
      : null,
  }));
  const { matches } = await groq.generate({
    name: "choices",
    instruction:
      "Match only the dishes the speaker explicitly consumed to the provided menu. Handle Vietnamese synonyms and negations. Return zero-based indexes and positive counts. Shared items have null availability and count 1. Omit unknown, ambiguous or unavailable items. Never guess.",
    data: { items, request: label(body.text, "nội dung", 500) },
    schema: object({
      matches: {
        type: "array",
        items: object({ index: integer, count: integer }),
      },
    }),
    tokens: 4096,
  });
  check(
    Array.isArray(matches) &&
      matches.length > 0 &&
      matches.length <= items.length,
    "Chưa khớp được món. Hãy ghi rõ tên và số suất.",
    422,
  );
  const choices = [],
    counts = {};
  for (const match of matches) {
    const item = items[match?.index];
    check(
      Number.isInteger(match?.index) &&
        item &&
        Number.isInteger(match.count) &&
        match.count > 0 &&
        match.count <= (item.available ?? 1),
      invalid,
      502,
    );
    const id = bill.items[item.index].id;
    check(!choices.includes(id), invalid, 502);
    choices.push(id);
    if (item.available != null) counts[id] = match.count;
  }
  return { choices, counts };
}

const categories = ["food", "travel", "stay", "fun", "shopping", "other"];
export async function classifyBills(groq, trip) {
  const bills = recentPostedBills(trip);
  check(bills.length, "Chưa có hóa đơn đã chốt.", 422);
  const { assignments } = await groq.generate({
    name: "categories",
    instruction:
      "Classify each receipt by its primary purpose. food includes drinks, travel means transport, stay means accommodation, fun includes tickets. Use other when unsure. Return exactly one assignment for each zero-based index.",
    data: bills.map((bill, index) => ({
      index,
      title: redact(bill.title).slice(0, 36),
      items: bill.items
        .slice(0, 2)
        .map((item) => redact(item.name).slice(0, 18)),
    })),
    schema: object({
      assignments: {
        type: "array",
        items: object({
          index: integer,
          category: { type: "string", enum: categories },
        }),
      },
    }),
    tokens: 2600,
  });
  check(
    Array.isArray(assignments) && assignments.length === bills.length,
    invalid,
    502,
  );
  const labels = {};
  for (const row of assignments) {
    const bill = bills[row?.index];
    check(
      Number.isInteger(row?.index) &&
        bill &&
        !labels[bill.id] &&
        categories.includes(row.category),
      invalid,
      502,
    );
    labels[bill.id] = row.category;
  }
  return { labels };
}

export async function writeReminder(groq, trip, uid, body, language) {
  const debt = tripLedger(trip).debts.find(
    (row) => row.to === uid && row.from === body.from,
  );
  check(
    uuid(body.from) && debt && debt.amount === body.amount,
    "Công nợ đã thay đổi. Hãy kiểm tra lại số tiền.",
  );
  check(
    !trip.payments.some(
      (p) =>
        p.from === debt.from &&
        p.to === uid &&
        ["pending", "awaiting_transfer", "bank_review"].includes(p.status),
    ),
    "Đã có lần trả đang chờ người nhận xác nhận.",
  );
  check(
    ["friendly", "formal", "short"].includes(body.tone),
    "Kiểm tra giọng văn.",
    422,
  );
  const { message } = await groq.generate({
    name: "reminder",
    instruction:
      "Draft a brief, kind personal request to settle a shared trip expense in N-Pay. Use only the requested language and tone. Include the literal placeholder {amount} once, with no currency suffix, no names, numbers, dates, deadlines, links or payment details. Plain text only.",
    data: { language, tone: body.tone },
    schema: object({ message: string }),
  });
  check(
    typeof message === "string" &&
      message.length <= 500 &&
      message.split("{amount}").length === 2 &&
      !/[\d₫@]|https?:|www\.|VND/i.test(message),
    invalid,
    502,
  );
  return {
    message: message
      .trim()
      .replace(
        "{amount}",
        debt.amount.toLocaleString(language === "vi" ? "vi-VN" : "en-GB") +
          " ₫",
      ),
  };
}
