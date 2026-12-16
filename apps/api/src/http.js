import express from "express";
import { groqProvider } from "./ai/groq.js";
import { registerAi } from "./ai/routes.js";
import { receiptChain, DEVNET } from "./receipt-chain.js";
import { registerIdentity, diditProvider, drainIdentity } from "./identity.js";
import {
  processPostedProof,
  cronAuthorized,
  drainProofs,
  verifyReceipt,
} from "./receipt-proofs.js";
import { registerSepayWebhook, sepayConnections } from "./sepay.js";
import cors from "cors";
import { once, check, label, transaction, Problem, uuid } from "./db.js";
import {
  home,
  createGroup,
  groupView,
  respondToInvite,
  joinByCode,
  command,
} from "./groups.js";
import { member } from "./store.js";
import { allocation } from "./fund.js";
import { registrationRoutes, notifyLogin } from "./registration.js";
import { confirmStatement } from "./bank.js";
import { findFundByCode, limitFundCodeAttempts } from "./fund-codes.js";

export function createApp(
  pool,
  authenticate,
  {
    origins = [],
    registration,
    sepay = sepayConnections(),
    defer = () => {},
    chain = receiptChain({ seed: null }),
    identity = diditProvider(),
    groq = groqProvider(),
  } = {},
) {
  const app = express();
  app.disable("x-powered-by");
  if (process.env.RENDER === "true" || process.env.VERCEL === "1")
    app.set("trust proxy", 1);
  app.use(
    cors({
      origin: origins,
      allowedHeaders: ["Authorization", "Content-Type", "Idempotency-Key"],
    }),
  );
  // Verify the exact signed bytes before the general JSON parser consumes them.
  registerSepayWebhook(app, pool, sepay);
  // Bill photos are parsed only after authentication and have a separate size limit.
  const json = express.json({ limit: "32kb" });
  app.use((req, res, next) =>
    /^\/api\/groups\/[^/]+\/(commands\/trip\.(bill|edit-bill)|ai\/receipt)\/?$/.test(req.path)
      ? next()
      : json(req, res, next),
  );
  registrationRoutes(app, pool, registration);
  app.get("/healthz", async (req, res) => {
    await pool.query("select 1 from npay.groups limit 0");
    res.json({ status: "ok" });
  });
  app.get("/api/receipt-issuer", async (req, res) => {
    res.set("Cache-Control", "no-store").json({
      address: await chain.identity(),
      cluster: chain.genesis === DEVNET ? "devnet" : "local",
      mainnet: false,
    });
  });
  app.get("/api/internal/receipt-proofs", async (req, res) => {
    check(
      cronAuthorized(req.get("authorization"), process.env.CRON_SECRET),
      "Không có quyền.",
      401,
    );
    const [result] = await Promise.all([
      drainProofs(pool, chain),
      drainIdentity(pool, identity),
    ]);
    res.set("Cache-Control", "no-store").json(result);
  });
  app.use("/api", async (req, res, next) => {
    res.set("Cache-Control", "no-store");
    const token = req.get("authorization")?.match(/^Bearer ([^ ]+)$/)?.[1];
    check(token, "Vui lòng đăng nhập.", 401);
    req.user = await authenticate(token);
    next();
  });
  registerIdentity(app, pool, identity);
  registerAi(app, pool, groq);
  const write = (fn) => async (req, res) => {
    const result = await once(
      pool,
      req.user.id,
      req.get("Idempotency-Key"),
      { path: req.path, body: req.body },
      (db) => fn(db, req),
    );
    res.json(result);
    if (req.params.kind === "trip.choose" && result.status === "posted") {
      defer(
        processPostedProof(pool, chain, req.params.gid, result.bill).catch(() =>
          console.warn("Receipt proof queued for retry"),
        ),
      );
    }
  };
  app.post("/api/groups/:gid/bills/:id/proof", async (req, res) => {
    res.json(
      await verifyReceipt(
        pool,
        chain,
        req.user.id,
        req.params.gid,
        req.params.id,
      ),
    );
  });
  app.post(
    [
      "/api/groups/:gid/commands/trip.bill",
      "/api/groups/:gid/commands/trip.edit-bill",
    ],
    express.json({ limit: "1700kb" }),
    write((db, r) =>
      command(
        db,
        r.user,
        r.params.gid,
        r.path.split("/").filter(Boolean).at(-1),
        r.body,
      ),
    ),
  );
  app.get("/api/groups/:gid/bills/:id/photo", async (r, res) => {
    check(uuid(r.params.gid) && uuid(r.params.id), "Không tìm thấy ảnh.", 404);
    const { rows } = await pool.query(
      "select p.image from npay.trip_photos p join npay.groups g on g.id=p.group_id where p.group_id=$1 and p.bill_id=$2 and g.state->'members'->$3::text->>'status'='active'",
      [r.params.gid, r.params.id, r.user.id],
    );
    check(rows.length, "Không tìm thấy ảnh.", 404);
    res
      .set("X-Content-Type-Options", "nosniff")
      .type("image/jpeg")
      .send(rows[0].image);
  });
  let nextProofSweep = 0;
  app.get("/api/me", async (req, res) => {
    if (Date.now() >= nextProofSweep) {
      nextProofSweep = Date.now() + 60_000;
      if (identity)
        defer(
          drainIdentity(pool, identity, 2).catch(() =>
            console.warn("Identity sweep deferred"),
          ),
        );
      defer(
        drainProofs(pool, chain, 3).catch(() =>
          console.warn("Receipt proof sweep deferred"),
        ),
      );
    }
    defer(
      notifyLogin(pool, req.user, registration?.mail).catch(() =>
        console.warn("Login notification unavailable"),
      ),
    );
    res.json({ ...(await home(pool, req.user)), aiEnabled: Boolean(groq) });
  });
  app.post(
    "/api/profile",
    write(async (db, r) => {
      const name = label(r.body.name, "tên hiển thị", 70);
      await db.query(
        "insert into npay.settings values($1,$2) on conflict(owner) do update set display_name=excluded.display_name",
        [r.user.id, name],
      );
      // Lock in UUID order to avoid racing a group write and losing its ledger changes.
      await db.query(
        "update npay.groups set state=jsonb_set(state,array['members',$1,'name'],to_jsonb($2::text)),revision=revision+1 where id in (select id from npay.groups where (state->'members') ? $1 order by id for update)",
        [r.user.id, name],
      );
      return { name };
    }),
  );
  app.post(
    "/api/groups",
    write((db, r) => createGroup(db, r.user, r.body, new Date().toISOString())),
  );
  app.post(
    "/api/invites/accept",
    write((db, r) => respondToInvite(db, r.user, r.body, true)),
  );
  const checkCodeLimit = async (req, res, next) => {
    await limitFundCodeAttempts(pool, req.user.id);
    next();
  };
  app.post("/api/fund-codes/preview", checkCodeLimit, async (req, res) =>
    res.json(await findFundByCode(pool, req.user, req.body)),
  );
  app.post(
    "/api/fund-codes/join",
    checkCodeLimit,
    write((db, req) => joinByCode(db, req.user, req.body)),
  );
  app.post(
    "/api/invites/decline",
    write((db, r) => respondToInvite(db, r.user, r.body, false)),
  );
  app.get("/api/groups/:gid", async (r, res) =>
    res.json(
      await transaction(pool, async (db) => {
        await db.query(
          "set transaction isolation level repeatable read read only",
        );
        return groupView(db, r.user, r.params.gid, sepay);
      }),
    ),
  );
  app.post("/api/groups/:gid/preview", async (r, res) => {
    const g = await groupView(pool, r.user, r.params.gid);
    res.json(allocation(g, r.user.id, r.body.amount));
  });
  app.post(
    "/api/groups/:gid/orders/:order/confirm-statement",
    write((db, r) =>
      confirmStatement(db, r.user, r.params.gid, r.params.order, r.body),
    ),
  );
  app.post(
    "/api/groups/:gid/commands/:kind",
    write((db, r) =>
      command(
        db,
        r.user,
        r.params.gid,
        r.params.kind,
        r.body,
        undefined,
        sepay,
      ),
    ),
  );
  app.get("/api/groups/:gid/history", async (r, res) => {
    const gid = r.params.gid;
    check(uuid(gid), "Mã nhóm không hợp lệ.", 404);
    const g = (
      await pool.query(
        "select state from npay.groups where id=$1 and state->>'currency'='VND'",
        [gid],
      )
    ).rows[0]?.state;
    check(g, "Không tìm thấy nhóm.", 404);
    member(g, r.user.id);
    if (r.query.event) {
      check(uuid(r.query.event), "Mã biên nhận không hợp lệ.", 422);
      const e = (
        await pool.query(
          "select * from npay.events where group_id=$1 and id=$2",
          [gid, r.query.event],
        )
      ).rows[0];
      check(e, "Không tìm thấy biên nhận.", 404);
      return res.json(e);
    }
    const offset = Number(r.query.offset || 0);
    check(
      Number.isSafeInteger(offset) && offset >= 0,
      "Trang không hợp lệ.",
      422,
    );
    const keyword = String(r.query.q || "").slice(0, 160);
    const owner = String(r.query.member || ""),
      kind = String(r.query.kind || "").slice(0, 64);
    check(!owner || uuid(owner), "Mã thành viên không hợp lệ.", 422);
    const rows = (
      await pool.query(
        `select id,actor,kind,details,created_at from npay.events
   where group_id=$1 and ($2='' or strpos(lower(concat_ws(' ',id::text,actor,kind,details::text,changes::text)),lower($2))>0)
   and ($4='' or actor=$4 or strpos(changes::text,$4)>0) and ($5='' or kind=$5)
   order by created_at desc,id desc limit 51 offset $3`,
        [gid, keyword, offset, owner, kind],
      )
    ).rows;
    res.json({ rows: rows.slice(0, 50), more: rows.length > 50 });
  });
  app.use((req, res) =>
    res.status(404).json({ error: "Không tìm thấy đường dẫn." }),
  );
  app.use((err, req, res, next) => {
    if (err instanceof Problem)
      return res.status(err.status).json({ error: err.message });
    if (err.code === "23505")
      return res.status(409).json({
        error:
          "Lệnh, địa chỉ ví hoặc chứng từ đã tồn tại. Kiểm tra lại lịch sử.",
      });
    if (err.type === "entity.parse.failed" || err.type === "entity.too.large")
      return res.status(400).json({ error: "Dữ liệu không hợp lệ." });
    console.error(
      "Request failed",
      req.method,
      req.route?.path,
      err.code || err.name,
    );
    res
      .status(503)
      .json({ error: "Chưa thể đồng bộ. Tra cứu lệnh hiện tại rồi thử lại." });
  });
  return app;
}
