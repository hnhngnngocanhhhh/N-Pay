import express from "express";
import { check, uuid } from "../db.js";
import { askLedger } from "./ledger.js";
import {
  classifyBills,
  draftBill,
  suggestChoices,
  writeReminder,
} from "./expenses.js";

async function reserveRequest(pool, uid) {
  const result = await pool.query(
    `insert into npay.ai_usage as u values ($1, now(), 1, now(), 1)
     on conflict(actor) do update set
       minute_start = case when u.minute_start <= now()-interval '1 minute' then now() else u.minute_start end,
       minute_count = case when u.minute_start <= now()-interval '1 minute' then 1 else u.minute_count+1 end,
       day_start = case when u.day_start <= now()-interval '24 hours' then now() else u.day_start end,
       day_count = case when u.day_start <= now()-interval '24 hours' then 1 else u.day_count+1 end
     where (u.minute_count < 12 or u.minute_start <= now()-interval '1 minute')
       and (u.day_count < 120 or u.day_start <= now()-interval '24 hours')`,
    [uid],
  );
  check(
    result.rowCount,
    "Đã đạt giới hạn AI của tài khoản. Hãy thử lại sau.",
    429,
  );
}

export function registerAi(app, pool, groq) {
  const path = "/api/groups/:gid/ai/";
  const handle = (action) => async (req, res) => {
    const uid = req.user.id;
    check(uuid(req.params.gid), "Mã nhóm không hợp lệ.", 404);
    check(groq, "Máy chủ chưa cấu hình Groq.", 503);
    const { rows } = await pool.query(
      `select state,revision from npay.groups where id=$1 and state->>'currency'='VND'
        and state->'members'->$2::text->>'status'='active'`,
      [req.params.gid, uid],
    );
    const g = rows[0]?.state;
    check(g, "Bạn chưa tham gia nhóm này.", 403);
    const body = req.body;
    check(
      body && typeof body === "object" && !Array.isArray(body),
      "Dữ liệu không hợp lệ.",
      422,
    );
    const language =
      (action === "voice" ? req.query.language : body.language) === "en"
        ? "en"
        : "vi";
    if (!["ask", "voice"].includes(action))
      check(g.trip, "Bạn chưa tham gia chuyến đi.", 403);
    if (["draft", "receipt", "choices"].includes(action))
      check(!g.trip.closed, "Chuyến đi đã kết thúc.");
    await reserveRequest(pool, uid);
    let result;
    switch (action) {
      case "voice": {
        const mime = req.get("content-type")?.split(";")[0].trim();
        check(
          Buffer.isBuffer(body) &&
            body.length > 32 &&
            ["audio/webm", "audio/mp4", "audio/ogg"].includes(mime),
          "Bản ghi âm không hợp lệ.",
          422,
        );
        result = await groq.transcribe(body, mime.slice(6), language);
        break;
      }
      case "draft":
      case "receipt":
        result = await draftBill(groq, body, language, action === "receipt");
        break;
      case "choices":
        result = await suggestChoices(groq, g, uid, body);
        break;
      case "ask":
        result = await askLedger(groq, g, uid, body, language);
        break;
      case "categories":
        result = await classifyBills(groq, g.trip);
        break;
      case "reminder":
        result = await writeReminder(groq, g.trip, uid, body, language);
        break;
    }
    res.json({ ...result, revision: rows[0].revision });
  };
  app.post(
    path + "receipt",
    express.json({ limit: "1600kb" }),
    handle("receipt"),
  );
  app.post(
    path + "voice",
    express.raw({ type: "audio/*", limit: "2mb" }),
    handle("voice"),
  );
  for (const action of ["ask", "draft", "choices", "categories", "reminder"])
    app.post(path + action, handle(action));
}
