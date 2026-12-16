import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { createApp } from "../src/http.js";
import { groqProvider } from "../src/ai/groq.js";
import { askLedger } from "../src/ai/ledger.js";
import { cluster } from "./cluster.js";

const sample = {
  title: "Bữa sáng",
  items: [{ name: "Phở", amount: 90000, units: 2 }],
  adjustment: -10000,
  total: null,
};

test("Fund assistant reports spendable balance and restricts loan details to the viewer", async () => {
  const fund = {
    bank: { account: "private" },
    members: {
      me: { balance: 90000, status: "active" },
      other: { balance: 50000, status: "active" },
    },
    activities: {
      trip: {
        id: "trip",
        title: "Lunch",
        status: "held",
        parts: { me: { share: 30000, held: 30000 } },
      },
    },
    loans: {
      a: {
        id: "a",
        activity: "trip",
        lender: "other",
        borrower: "me",
        outstanding: 10000,
      },
      b: {
        id: "b",
        activity: "trip",
        lender: "other",
        borrower: "third",
        outstanding: 12345,
      },
    },
  };
  const groq = {
    async generate({ data }) {
      assert.equal(data.facts[0].value, 140000);
      assert.equal(data.facts[3].value, 60000);
      assert.equal(data.facts[4].value, 10000);
      assert.ok(!JSON.stringify(data).includes("private"));
      assert.ok(!data.facts.some((fact) => fact.value === 12345));
      return { answer: "Available to spend: [[3]].", sources: [3] };
    },
  };
  const reply = await askLedger(
    groq,
    fund,
    "me",
    { text: "What's available?" },
    "en",
  );
  assert.equal(reply.answer, "Available to spend: 60,000 ₫.");
  assert.equal(reply.sources[0].path, "/fund");
});

test("Open receipts cannot reverse the viewer's debt direction even when Groq cites one", async () => {
  const g = {
    members: { me: { name: "An" }, other: { name: "Bình" } },
    trip: {
      budgets: { me: 120000 },
      payments: [],
      bills: [
        {
          id: "meal",
          title: "Lunch",
          status: "posted",
          payer: "me",
          total: 90000,
          shares: { me: 65000, other: 25000 },
        },
        {
          id: "open",
          title: "Coffee",
          status: "choosing",
          total: 80000,
          people: ["me", "other"],
          choices: {},
        },
      ],
    },
  };
  const ask = (topics) =>
    askLedger(
      {
        generate: async () => ({
          topics,
          answer: "Bạn còn nợ Bình.",
          sources: [9],
        }),
      },
      g,
      "me",
      { text: "Công nợ của tôi?" },
      "vi",
    );
  const payable = await ask(["owe"]);
  assert.equal(payable.sources.length, 1);
  assert.equal(payable.sources[0].value, 0);
  assert.ok(!payable.answer.includes("Bình"));
  const incoming = await ask(["receive", "budget"]);
  assert.match(incoming.answer, /25\.000 ₫/);
  assert.match(incoming.answer, /55\.000 ₫/);
  assert.equal(incoming.sources[1].title, "Còn nợ · Bình → tôi");
  assert.deepEqual(
    (await ask(["pending"])).sources.map((row) => row.path),
    ["/bills/open"],
  );
});

test("Groq transport uses one server key and rejects errors, invalid JSON and partial output", async () => {
  assert.equal(groqProvider({}), null);
  const calls = [];
  let output;
  const provider = groqProvider(
    { GROQ_API_KEY: "test-only" },
    async (url, options) => {
      calls.push({ url, options });
      return output;
    },
  );
  for (const status of [401, 429, 500]) {
    output = new Response("hidden details", { status });
    await assert.rejects(
      provider.generate({ data: {}, schema: {} }),
      (error) =>
        error.status === (status === 429 ? 429 : status === 401 ? 503 : 502) &&
        !error.message.includes("hidden details"),
    );
  }
  for (const [finish_reason, content] of [
    ["length", "{}"],
    ["stop", "broken"],
  ]) {
    output = Response.json({
      choices: [{ finish_reason, message: { content } }],
    });
    await assert.rejects(provider.generate({ data: {}, schema: {} }), {
      status: 502,
    });
  }
  const payload = JSON.parse(calls[0].options.body);
  assert.equal(payload.response_format.json_schema.strict, true);
  output = Response.json({
    choices: [{ finish_reason: "stop", message: { content: "{}" } }],
  });
  await provider.generate({ image: "encoded", schema: {}, data: {} });
  const vision = JSON.parse(calls.at(-1).options.body);
  assert.equal(
    vision.messages[1].content[1].image_url.url,
    "data:image/jpeg;base64,encoded",
  );
  assert.equal(vision.response_format.type, "json_object");
  output = Response.json({ text: "hai tô phở" });
  assert.deepEqual(await provider.transcribe(Buffer.alloc(50), "webm", "vi"), {
    text: "hai tô phở",
  });
  const audio = calls.at(-1);
  assert.equal(audio.options.body.get("file").name, "recording.webm");
  assert.equal(audio.options.body.get("language"), "vi");
  for (const { url, options } of calls) {
    assert.equal(new URL(url).origin, "https://api.groq.com");
    assert.equal(options.headers.Authorization, "Bearer test-only");
  }
});

test("AI endpoints use authorized ledger data, validate drafts and never post or store generated data", async (t) => {
  const { pool, close } = await cluster();
  t.after(close);
  const uid = randomUUID(),
    peer = randomUUID(),
    outsider = randomUUID();
  const inputs = [];
  let answer;
  const groq = {
    generate: async (input) => {
      inputs.push(input);
      return answer;
    },
    transcribe: async (bytes, format, lang) => ({
      text: [bytes.length, format, lang].join("-"),
    }),
  };
  const server = createApp(pool, async (id) => ({ id }), { groq }).listen(
    0,
    "127.0.0.1",
  );
  await new Promise((resolve) => server.once("listening", resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const id = randomUUID(),
    bill = randomUUID(),
    item = randomUUID();
  const state = {
    id,
    currency: "VND",
    members: {
      [uid]: { status: "active", name: "An" },
      [peer]: { status: "active", name: "Bình" },
    },
    bank: { account: "SECRET_BANK" },
    trip: {
      payouts: { [uid]: { holder: "SECRET_PAYOUT" } },
      budgets: { [uid]: 100000, [peer]: 9876543 },
      bills: [
        {
          id: randomUUID(),
          status: "posted",
          payer: uid,
          shares: { [uid]: 10000, [peer]: 30000 },
          total: 40000,
          title: "Cà phê",
          items: sample.items,
        },
        { id: randomUUID(), status: "cancelled", title: "SECRET_CANCELLED" },
        {
          id: bill,
          revision: 2,
          status: "choosing",
          people: [uid, peer],
          choices: { [peer]: [item] },
          total: 90000,
          title: "Bữa sáng",
          items: [{ id: item, ...sample.items[0] }],
        },
      ],
      payments: [
        {
          from: peer,
          to: uid,
          status: "confirmed",
          amount: 1000,
          memo: "SECRET_MEMO",
        },
      ],
    },
  };
  await pool.query("insert into npay.groups(id,state) values($1,$2)", [
    id,
    state,
  ]);
  async function call(action, body, actor = uid) {
    const binary = Buffer.isBuffer(body);
    const response = await fetch(
      "http://127.0.0.1:" +
        server.address().port +
        "/api/groups/" +
        id +
        "/ai/" +
        action,
      {
        method: "POST",
        headers: {
          ...(actor && { Authorization: "Bearer " + actor }),
          "Content-Type": binary ? "audio/webm" : "application/json",
        },
        body: binary ? body : JSON.stringify(body),
      },
    );
    return { status: response.status, ...(await response.json()) };
  }
  assert.equal((await call("ask", {}, null)).status, 401);
  assert.equal((await call("ask", {}, outsider)).status, 403);
  assert.equal(
    (await call("receipt", { photo: "x".repeat(1700000) })).status,
    400,
  );
  assert.equal(
    (await call("receipt", { photo: "https://invalid" })).status,
    422,
  );
  assert.equal(inputs.length, 0);
  answer = sample;
  const draft = await call("draft", { text: "Hai phở mỗi tô 45k, giảm 10k" });
  assert.equal(draft.total, 80000);
  assert.equal(draft.estimated, true);
  const photo = Buffer.concat([
    Buffer.from([255, 216, 255]),
    Buffer.alloc(40000),
    Buffer.from([255, 217]),
  ]).toString("base64");
  assert.equal((await call("receipt", { photo })).total, null);
  assert.equal(inputs.at(-1).image, photo);
  answer = { ...sample, items: [{ name: "Phở", amount: -4 }] };
  assert.equal((await call("draft", { text: "Phở" })).status, 422);
  answer = { topics: ["receive"], answer: "", sources: [] };
  const response = await call("ask", {
    text: "Tôi còn được nhận bao nhiêu?",
    facts: [{ value: 9999 }],
  });
  assert.equal(response.answer, "Bạn cần nhận 29.000 ₫.");
  assert.deepEqual(response.sources[0], {
    title: "Tôi cần nhận lại",
    value: 29000,
    unit: "VND",
    path: "/debts",
  });
  const context = JSON.stringify(inputs.at(-1));
  assert.ok(
    !context.includes(uid) &&
      !context.includes(peer) &&
      !context.includes("SECRET") &&
      !context.includes("9876543"),
  );
  answer = { topics: [], answer: "Bạn cần nhận 700.000 ₫.", sources: [3] };
  assert.ok(
    !(await call("ask", { text: "Tôi cần nhận?" })).answer.includes("700"),
  );
  answer = { topics: [], answer: "Sai [[999]].", sources: [] };
  assert.equal((await call("ask", { text: "Tôi cần nhận?" })).status, 502);
  answer = { matches: [{ index: 0, count: 2 }] };
  const request = { text: "Phở", bill, revision: 2 };
  assert.equal((await call("choices", request)).status, 502);
  answer = { matches: [{ index: 0, count: 1 }] };
  assert.deepEqual((await call("choices", request)).counts, { [item]: 1 });
  answer = { message: "Nhắc bạn gửi lại {amount} nhé." };
  const reminder = await call("reminder", {
    from: peer,
    amount: 29000,
    tone: "friendly",
  });
  assert.equal(reminder.message, "Nhắc bạn gửi lại 29.000 ₫ nhé.");
  assert.deepEqual(inputs.at(-1).data, { tone: "friendly", language: "vi" });
  answer = { assignments: [{ index: 0, category: "food" }] };
  assert.deepEqual((await call("categories", {})).labels, {
    [state.trip.bills[0].id]: "food",
  });
  assert.equal(
    (await call("voice?language=en", Buffer.alloc(100))).text,
    "100-webm-en",
  );
  assert.equal((await call("ask", { text: "tổng" })).status, 429);
  assert.deepEqual(
    (await pool.query("select state from npay.groups")).rows[0].state,
    state,
  );
  assert.equal((await pool.query("select * from npay.commands")).rowCount, 0);
  assert.equal((await pool.query("select * from npay.events")).rowCount, 0);
});
