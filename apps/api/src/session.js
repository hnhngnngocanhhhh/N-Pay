import { check, uuid } from "./db.js";
export async function authenticate(pool, token, base, key, send = fetch) {
  const response = await send(new URL("/auth/v1/user", base), {
    headers: { apikey: key, Authorization: "Bearer " + token },
    signal: AbortSignal.timeout(9000),
  });
  check(
    response.ok,
    response.status >= 500
      ? "Supabase tạm thời chưa phản hồi."
      : "Phiên đăng nhập hết hạn.",
    response.status >= 500 ? 503 : 401,
  );
  const user = await response.json();
  check(
    uuid(user.id) && user.email_confirmed_at && user.email,
    "Email chưa xác minh.",
    401,
  );
  const claims = JSON.parse(Buffer.from(token.split(".")[1], "base64url"));
  check(uuid(claims.session_id), "Phiên đăng nhập không hợp lệ.", 401);
  const session = await pool.query(
    "select 1 from auth.sessions where id=$1 and user_id=$2",
    [claims.session_id, user.id],
  );
  check(session.rowCount, "Phiên đã đăng xuất.", 401);
  return {
    id: user.id,
    email: user.email,
    session: claims.session_id,
    name:
      typeof user.user_metadata?.display_name === "string"
        ? user.user_metadata.display_name.slice(0, 70)
        : undefined,
  };
}
