import { check, uuid } from "./db.js";

export async function limitFundCodeAttempts(db, actor) {
  const result = await db.query(
    `insert into npay.fund_code_limits as l values ($1, now(), 1)
     on conflict(actor) do update set
       started_at = case when l.started_at <= now()-interval '10 minutes' then now() else l.started_at end,
       attempts = case when l.started_at <= now()-interval '10 minutes' then 1 else l.attempts+1 end
     where l.attempts < 20 or l.started_at <= now()-interval '10 minutes'
     returning actor`,
    [actor],
  );
  check(
    result.rowCount,
    "Bạn đã tra mã nhiều lần. Vui lòng thử lại sau 10 phút.",
    429,
  );
}

export async function findFundByCode(db, user, body, joining = false) {
  const code =
    typeof body?.code === "string" ? body.code.replace(/[ -]/g, "") : "";
  check(/^\d{9}$/.test(code), "Mã quỹ gồm 9 chữ số.", 422);
  if (joining) check(uuid(body.group), "Vui lòng kiểm tra lại mã quỹ.", 422);
  const invalid = "Mã quỹ không còn hiệu lực. Kiểm tra lại mã với chủ quỹ.";
  const row = (
    await db.query(
      `select g.id, g.state->>'name' name, g.state->>'currency' currency,
       g.state ? 'trip' as is_trip, g.state->'trip'->>'closed' as trip_closed,
       g.state->'members'->(g.state->>'owner')->>'status' as owner_status,
       g.state->'members'->$2::text as me
     from npay.fund_codes c join npay.groups g on g.id=c.group_id
     where c.code=$1 and c.revoked_at is null and g.state->>'currency'='VND'`,
      [code, user.id],
    )
  ).rows[0];
  check(
    row && row.owner_status === "active" && (!joining || row.id === body.group),
    invalid,
    404,
  );
  const joined = Boolean(row.me && row.me.status !== "left");
  check(!row.trip_closed || joined, "Chuyến đi đã kết thúc.");
  if (row.me?.status === "left")
    check(
      !row.me.restrictedUntil ||
        Date.parse(row.me.restrictedUntil) <= Date.now(),
      "Thành viên đang bị hạn chế.",
    );
  return {
    group: row.id,
    name: row.name,
    ...(row.is_trip ? { mode: "trip" } : {}),
    currency: row.currency,
    joined,
  };
}
