import { tr, locale } from "./locale";
import { createClient } from "@supabase/supabase-js";
import { jsonRequest } from "./request";
const url = import.meta.env.VITE_SUPABASE_URL,
  key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
const apiUrl = import.meta.env.VITE_API_URL;
const base =
  apiUrl === "/" ? window.location.origin : apiUrl?.replace(/\/$/, "");
const storage = {
  getItem: (k) => sessionStorage.getItem(k) ?? localStorage.getItem(k),
  setItem(k, v) {
    const sessionOnly = localStorage.getItem("npay-remember") === "no";
    (sessionOnly ? localStorage : sessionStorage).removeItem(k);
    (sessionOnly ? sessionStorage : localStorage).setItem(k, v);
  },
  removeItem(k) {
    localStorage.removeItem(k);
    sessionStorage.removeItem(k);
  },
};
export const auth =
  url && key ? createClient(url, key, { auth: { storage } }).auth : null;
export const configured = Boolean(auth && base);
export async function register(step, body) {
  if (!configured)
    throw Error(
      tr("Dịch vụ tài khoản chưa được kết nối. Vui lòng thử lại sau."),
    );
  const { response, result } = await jsonRequest(
    base + "/api/registration/" + step,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(20000),
    },
  );
  if (!response.ok) throw Error(tr(result.error));
  return result;
}
const pending = new Map();
export async function receiptImage(group, bill, signal) {
  const { data } = await auth.getSession();
  const response = await fetch(
    base + "/api/groups/" + group + "/bills/" + bill + "/photo",
    {
      headers: { Authorization: "Bearer " + data.session?.access_token },
      signal,
    },
  );
  if (!response.ok) throw Error(tr("Không tìm thấy ảnh."));
  return response.blob();
}
export async function api(path, body, { readOnly = false } = {}) {
  if (!configured)
    throw Error(
      tr("Dịch vụ tài khoản chưa được kết nối. Vui lòng thử lại sau."),
    );
  const { data } = await auth.getSession();
  if (!data.session) throw Error(tr("Phiên đã hết hạn. Hãy đăng nhập lại."));
  const audio = body instanceof Blob;
  const payload = audio ? body : JSON.stringify(body);
  const fingerprint =
    !readOnly && body !== undefined && data.session.user.id + path + payload;
  let key = fingerprint && pending.get(fingerprint);
  if (fingerprint && !key) {
    key = crypto.randomUUID();
    pending.set(fingerprint, key);
  }
  const { response: r, result } = await jsonRequest(base + "/api" + path, {
    method: body === undefined ? "GET" : "POST",
    headers: {
      Authorization: "Bearer " + data.session.access_token,
      ...(body !== undefined &&
        !audio && { "Content-Type": "application/json" }),
      ...(key && { "Idempotency-Key": key }),
    },
    body: payload,
    signal: AbortSignal.timeout(35000),
  });
  if (fingerprint && (r.ok || r.status < 500)) pending.delete(fingerprint);
  if (r.status === 401) {
    await auth.signOut({ scope: "local" });
    window.location.replace(
      "/login?expired=1&next=" +
        encodeURIComponent(window.location.pathname + window.location.search),
    );
  }
  if (!r.ok) throw Error(tr(result.error) || tr("Chưa thể tải dữ liệu."));
  return result;
}
export function askAI(group, action, input) {
  const path = "/groups/" + group + "/ai/" + action;
  if (action === "voice")
    return api(path + "?language=" + locale, input, { readOnly: true });
  return api(path, { ...input, language: locale }, { readOnly: true });
}
export const funds = (n) =>
  new Intl.NumberFormat(locale === "vi" ? "vi-VN" : "en-GB").format(n) + " ₫";
export const time = (s) =>
  s ? new Date(s).toLocaleString(locale === "vi" ? "vi-VN" : "en-GB") : "—";
export const held = (g, id) =>
  Object.values(g.activities).reduce((v, a) => v + (a.parts[id]?.held || 0), 0);
export const canJoin = (m) =>
  m.status === "active" &&
  m.activated &&
  (!m.restrictedUntil || Date.parse(m.restrictedUntil) <= Date.now());
export const openOrder = (g, member, kind) =>
  g.orders.find(
    (o) =>
      o.member === member &&
      o.kind === kind &&
      ["pending", "review"].includes(o.status),
  );
export function activityPrerequisite(g, uid) {
  const me = g.members[uid];
  if (me.status === "leaving")
    return {
      path: "/leave",
      action: tr("Xem hồ sơ tất toán"),
      reason: tr("Bạn đang làm thủ tục rời nhóm."),
    };
  if (me.restrictedUntil && Date.parse(me.restrictedUntil) > Date.now())
    return {
      path: "/fund",
      action: tr("Quỹ của tôi"),
      reason: tr("Hạn chế đến ") + time(me.restrictedUntil),
    };
  if (!me.activated) {
    const order = openOrder(g, uid, "deposit");
    if (order)
      return {
        path: "/orders/" + order.id,
        action: tr("Xem lệnh nạp"),
        reason: tr("Quỹ của bạn đang có lệnh nạp chờ xử lý."),
      };
    return {
      path: "/fund/deposit",
      action: tr("Nạp quỹ"),
      reason:
        tr("Cần góp thêm ") +
        funds(300000 - me.balance, g) +
        tr(" để kích hoạt."),
    };
  }
  const members = Object.values(g.members);
  if (members.filter(canJoin).length < 2) {
    const invite =
      uid === g.owner &&
      members.filter((m) => m.status === "active").length < 2;
    return {
      path: invite ? "/manage" : "/members",
      action: invite ? tr("Mời thành viên") : tr("Xem thành viên"),
      reason: tr("Cần hai thành viên đủ điều kiện để tạo hoạt động chung."),
    };
  }
  return null;
}
export const states = {
  returned: tr("Đã hoàn về nguồn"),
  proposal: tr("Chờ xác nhận"),
  short: tr("Chờ đủ tiền"),
  held: tr("Đã giữ tiền"),
  paying: tr("Đang thanh toán"),
  paid: tr("Đã hoàn tất"),
  cancelled: tr("Đã hủy"),
  cancelling: tr("Đang xin hủy"),
  pending: tr("Đang chờ"),
  review: tr("Đang đối soát"),
  confirmed: tr("Hoàn tất"),
  failed: tr("Không thành công"),
  declined: tr("Đã từ chối"),
  expired: tr("Hết hiệu lực"),
  withdrawn: tr("Đã rút"),
  active: tr("Đang nợ"),
  left: tr("Đã rời"),
  leaving: tr("Chờ tất toán"),
};
export const kinds = {
  "group.join-code": tr("Tham gia bằng mã quỹ"),
  "group.rotate-code": tr("Đổi mã quỹ"),
  "bank.reviewer.grant": tr("Cấp quyền đối soát"),
  "bank.reviewer.revoke": tr("Thu hồi quyền đối soát"),
  "return.request": tr("Yêu cầu hoàn về nguồn"),
  "return.confirmed": tr("Đã hoàn về nguồn"),
  "return.failed": tr("Hoàn vốn thất bại"),
  "deposit.reallocate": tr("Phân bổ lại khoản nạp"),
  "group.create": tr("Tạo nhóm"),
  "invite.create": tr("Gửi lời mời"),
  "invite.revoke": tr("Thu hồi lời mời"),
  "invite.decline": tr("Từ chối lời mời"),
  "invite.accept": tr("Tham gia nhóm"),
  "group.leave": tr("Yêu cầu rời nhóm"),
  "group.admin": tr("Chuyển điều phối"),
  "activity.create": tr("Tạo hoạt động"),
  "activity.edit": tr("Sửa đề xuất"),
  "activity.consent": tr("Phản hồi đề xuất"),
  "activity.close": tr("Chốt hoạt động"),
  "activity.cancel": tr("Xử lý hủy"),
  "activity.leave": tr("Rời hoạt động"),
  "loan.request": tr("Yêu cầu vay"),
  "loan.approve": tr("Giải ngân"),
  "loan.decline": tr("Từ chối cho vay"),
  "loan.withdraw": tr("Rút yêu cầu"),
  "deposit.request": tr("Lập lệnh nạp"),
  "deposit.confirmed": tr("Nạp quỹ"),
  "deposit.failed": tr("Lệnh nạp thất bại"),
  "deposit.review": tr("Đối soát khoản nạp"),
  "payment.request": tr("Lập lệnh chi"),
  "payment.confirmed": tr("Chi hoạt động"),
  "payment.failed": tr("Lệnh chi thất bại"),
  "refund.request": tr("Yêu cầu hoàn vốn"),
  "refund.confirmed": tr("Hoàn vốn"),
  "refund.failed": tr("Hoàn vốn thất bại"),
};
