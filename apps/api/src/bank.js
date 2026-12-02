import { check, uuid, label } from "./db.js";
import { locked, record } from "./store.js";
import { reconcile } from "./orders.js";

export async function hasBankAccess(db, group, user) {
  if (group.currency !== "VND" || group.members[user]?.status !== "active")
    return false;
  const access = await db.query(
    "select 1 from npay.bank_reviewers where group_id=$1 and member_id=$2",
    [group.id, user],
  );
  return access.rowCount > 0;
}

export async function setBankAccess(db, groupId, user, action, operator) {
  check(
    uuid(user) && ["grant", "revoke"].includes(action),
    "Kiểm tra thành viên và thao tác.",
  );
  const group = await locked(db, groupId);
  const actor = "bank:" + label(operator, "người vận hành");
  let changed;
  if (action === "grant") {
    check(
      group.currency === "VND" && group.members[user]?.status === "active",
      "Cần thành viên đang ở trong nhóm VNĐ.",
    );
    changed = await db.query(
      "insert into npay.bank_reviewers(group_id,member_id,granted_by) values($1,$2,$3) on conflict do nothing",
      [group.id, user, operator],
    );
  } else {
    changed = await db.query(
      "delete from npay.bank_reviewers where group_id=$1 and member_id=$2",
      [group.id, user],
    );
  }
  if (changed.rowCount)
    await record(db, group, group, actor, "bank.reviewer." + action, {
      member: user,
    });
}

export async function confirmStatement(db, user, groupId, orderId, evidence) {
  const group = await locked(db, groupId);
  check(
    await hasBankAccess(db, group, user.id),
    "Bạn chưa được cấp quyền đối soát cho nhóm này.",
    403,
  );
  check(uuid(orderId), "Mã lệnh không hợp lệ.", 422);
  const order = (
    await db.query(
      "select kind,terms from npay.orders where group_id=$1 and id=$2",
      [group.id, orderId],
    )
  ).rows[0];
  check(
    order?.terms.currency === "VND",
    "Không tìm thấy lệnh ngân hàng trong nhóm.",
    404,
  );
  check(
    evidence.checkedParties === true,
    "Cần đối chiếu bên gửi và bên nhận trên sao kê.",
    422,
  );
  check(
    evidence.direction === (order.kind === "deposit" ? "in" : "out"),
    "Chiều giao dịch trên sao kê không khớp.",
    422,
  );
  check(
    label(evidence.account, "số tài khoản", 40) === group.bank.account,
    "Tài khoản quỹ trên sao kê không khớp.",
    422,
  );
  check(
    label(evidence.memo, "nội dung chuyển khoản").toUpperCase() ===
      (order.terms.bankMemo || orderId).toUpperCase(),
    "Mã chuyển khoản trên sao kê không khớp.",
    422,
  );
  return reconcile(db, {
    order: orderId,
    outcome: "confirmed",
    channel: "VND",
    amount: evidence.amount,
    reference: evidence.reference,
    actor: user.id,
  });
}
