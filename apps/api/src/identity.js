import { check, transaction, uuid } from "./db.js";

export function diditProvider(env = process.env) {
  if (!env.DIDIT_API_KEY || !uuid(env.DIDIT_WORKFLOW_ID)) return null;
  const workflow = env.DIDIT_WORKFLOW_ID;
  const callback = new URL("/identity", env.WEB_ORIGIN.split(",")[0]).href;
  async function call(path, method, body) {
    const response = await fetch(
      "https://verification.didit.me/v3/session/" + path,
      {
        method,
        redirect: "error",
        signal: AbortSignal.timeout(6500),
        headers: {
          "x-api-key": env.DIDIT_API_KEY,
          "Content-Type": "application/json",
        },
        ...(body && { body: JSON.stringify(body) }),
      },
    );
    if (response.status === 404 && method !== "POST") return null;
    check(response.ok, "Dịch vụ xác minh đang bận. Vui lòng thử lại.", 503);
    return method === "DELETE" ? null : response.json();
  }
  return {
    workflow,
    create: (ref) =>
      call("", "POST", { workflow_id: workflow, vendor_data: ref, callback }),
    decision: (id) => call(id + "/decision/", "GET"),
    erase: (id) =>
      call(id + "/delete/", "DELETE", {
        deletion_instruction: "privacy_erasure",
        instruction_id: "npay-" + id,
      }),
  };
}

function outcome(data, row) {
  if (!data) return "unsuccessful";
  check(
    data.session_id === row.session_id &&
      data.workflow_id === row.workflow_id &&
      data.vendor_data === row.reference,
    "Kết quả không khớp phiên xác minh.",
    502,
  );
  if (data.status !== "Approved")
    return ["Declined", "Expired", "Abandoned", "Kyc Expired"].includes(
      data.status,
    )
      ? "unsuccessful"
      : "pending";
  const ids = data.id_verifications ?? [];
  const passed = (checks) =>
    Array.isArray(checks) &&
    checks.length > 0 &&
    checks.every((c) => c.status === "Approved");
  const valid =
    data.environment === "live" &&
    !data.sandbox_scenario &&
    !data.shared_from_session &&
    data.session_kind === "user" &&
    ids.length === 1 &&
    passed(ids) &&
    ids[0].issuing_state === "VNM" &&
    ids[0].document_type === "Identity Card" &&
    /^\d{12}$/.test(ids[0].document_number ?? "") &&
    passed(data.liveness_checks) &&
    passed(data.face_matches);
  return valid ? "verified" : "unsuccessful";
}

async function sync(pool, provider, owner) {
  const result = await transaction(pool, async (db) => {
    const row = (
      await db.query(
        "select * from npay.identity_checks where owner=$1 for update",
        [owner],
      )
    ).rows[0];
    if (!provider || !row?.session_id || row.next_check > new Date())
      return { status: row?.status ?? "new" };
    let status = row.status;
    if (status === "pending") {
      if (Date.now() - row.started_at.getTime() > 7 * 86400000) {
        status = "unsuccessful";
      } else {
        try {
          status = outcome(await provider.decision(row.session_id), row);
        } catch (error) {
          await db.query(
            "update npay.identity_checks set next_check=now()+interval '1 minute' where owner=$1",
            [owner],
          );
          return { error };
        }
      }
    }
    await db.query(
      "update npay.identity_checks set status=$2,next_check=now()+interval '20 seconds',resume_url=case when $2='pending' then resume_url end where owner=$1",
      [owner, status],
    );
    return { status, erase: status !== "pending" && row.session_id };
  });
  if (result.error) throw result.error;
  // Commit the verdict before asking the provider to erase this session.
  if (result.erase) {
    try {
      await provider.erase(result.erase);
      await pool.query(
        "update npay.identity_checks set session_id=null,workflow_id=null where owner=$1 and session_id=$2",
        [owner, result.erase],
      );
    } catch {
      console.warn("Identity session cleanup pending");
    }
  }
  return { available: Boolean(provider), status: result.status };
}

export async function drainIdentity(pool, provider, limit = 12) {
  if (!provider) return;
  const { rows } = await pool.query(
    "select owner from npay.identity_checks where session_id is not null and next_check<=now() order by next_check limit $1",
    [limit],
  );
  for (let i = 0; i < rows.length; i += 4)
    await Promise.allSettled(
      rows.slice(i, i + 4).map((r) => sync(pool, provider, r.owner)),
    );
}

export function registerIdentity(app, pool, provider) {
  app.post("/api/identity/check", async (req, res) =>
    res.json(await sync(pool, provider, req.user.id)),
  );
  app.post("/api/identity/start", async (req, res) => {
    check(provider, "Dịch vụ xác minh CCCD chưa được kết nối.", 503);
    check(
      req.body?.consent === true,
      "Bạn cần đồng ý trước khi bắt đầu xác minh.",
      422,
    );
    const owner = req.user.id;
    await pool.query(
      "insert into npay.identity_checks(owner) values($1) on conflict do nothing",
      [owner],
    );
    const result = await transaction(pool, async (db) => {
      const row = (
        await db.query(
          "select * from npay.identity_checks where owner=$1 for update",
          [owner],
        )
      ).rows[0];
      if (row.status === "verified") return { status: "verified" };
      if (row.status === "pending")
        return { status: "pending", url: row.resume_url };
      check(!row.session_id, "Đang xóa phiên xác minh trước. Hãy thử lại sau.");
      check(
        !row.started_at || Date.now() - row.started_at.getTime() > 60000,
        "Hãy chờ một phút trước khi tạo phiên mới.",
        429,
      );
      const session = await provider.create(row.reference);
      const url = new URL(session.url);
      check(
        uuid(session.session_id) &&
          url.origin === "https://verify.didit.me" &&
          !url.username &&
          !url.password,
        "Dịch vụ trả về phiên xác minh không hợp lệ.",
        502,
      );
      await db.query(
        "update npay.identity_checks set status='pending',session_id=$2,workflow_id=$3,resume_url=$4,started_at=now(),next_check=now() where owner=$1",
        [owner, session.session_id, provider.workflow, url.href],
      );
      return { status: "pending", url: url.href };
    });
    res.json(result);
  });
}
