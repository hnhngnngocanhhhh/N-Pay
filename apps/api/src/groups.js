import { randomUUID } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { locked, member, record } from "./store.js";
import { check, label, uuid } from "./db.js";
import {
  abandon,
  activityCommand,
  loanCommand,
  newMember,
  obligations,
} from "./fund.js";
import { createOrder, publicOrders, acceptAllocation } from "./orders.js";
import { hasBankAccess } from "./bank.js";
import { findFundByCode } from "./fund-codes.js";
import { applyTripCommand, saveBillPhoto, tripLedger } from "./trips.js";
import { queuePostedBill } from "./receipt-proofs.js";
import {
  connectionFor,
  publicSepayPayment,
  requestSepay,
  reviewSepay,
} from "./sepay.js";

async function nameFor(db, user) {
  const row = (
    await db.query("select display_name from npay.settings where owner=$1", [
      user.id,
    ])
  ).rows[0];
  return row?.display_name || user.name || user.email.split("@")[0];
}
export async function createGroup(db, user, p, now) {
  const isTrip = p.mode === "trip";
  check(
    p.currency === "VND" || (isTrip && p.currency === undefined),
    "Đơn vị quỹ không hợp lệ.",
    422,
  );
  const bank = !isTrip
    ? {
        bank: label(p.bank, "ngân hàng"),
        account: label(p.account, "số tài khoản", 40),
        holder: label(p.holder, "chủ tài khoản"),
      }
    : null;
  const g = {
    id: randomUUID(),
    name: label(p.name, "tên nhóm", 90),
    owner: user.id,
    currency: "VND",
    bank,
    created: now,
    members: { [user.id]: newMember(user.id, await nameFor(db, user)) },
    activities: {},
    loans: {},
    ...(isTrip
      ? { trip: { bills: [], payments: [], budgets: {}, closed: null } }
      : {}),
  };
  await db.query("insert into npay.groups(id,state) values($1,$2)", [g.id, g]);
  await db.query("select npay.issue_fund_code($1)", [g.id]);
  return record(db, g, {}, user.id, "group.create", { group: g.id });
}
export async function home(db, user) {
  const groups = (
    await db.query(
      `select id,state->>'name' name,state->>'currency' currency,state->'members'->$1::text as me,
 (state ? 'trip') as is_trip, state->'trip'->>'closed' as trip_closed,
 (state->>'owner'=$1) as coordinator,
 (select coalesce(sum((a.value->'parts'->$1::text->>'held')::integer),0)::int from jsonb_each(state->'activities') a) as held,
 (select coalesce(jsonb_agg(to_jsonb(t) order by t.created, t.id),'[]'::jsonb)
  from (
    select a.key id, 'expense' kind, a.value->>'title' title, a.value->>'created' created,
      (a.value->'parts'->$1::text->>'share')::int amount
    from jsonb_each(state->'activities') a where a.value->>'status'='proposal'
      and a.value->'parts'->$1::text->'consent'='null'::jsonb
    union all
    select l.key, 'loan', state->'members'->(l.value->>'borrower')->>'name', l.value->>'created',
      (l.value->>'amount')::int
    from jsonb_each(state->'loans') l where l.value->>'lender'=$1 and l.value->>'status'='pending'
      and state->'activities'->(l.value->>'activity')->>'status'='short'
    union all
    select b->>'id', case when b->'choices' ? $1 then 'review-items' else 'choose-items' end,
      b->>'title', b->>'created', null::integer
    from jsonb_array_elements(state->'trip'->'bills') b
    where b->>'status'='choosing' and b->'people' ? $1
      and (not (b->'choices' ? $1) or not exists (
        select 1 from jsonb_array_elements_text(b->'people') diner(id) where not (b->'choices' ? diner.id)))
    union all
    select p->>'id',case when p->>'status'='bank_review' then 'review-sepay' else 'confirm-repayment' end,state->'members'->(p->>'from')->>'name',
      p->>'created',(p->>'amount')::bigint
    from jsonb_array_elements(state->'trip'->'payments') p
    where p->>'to'=$1 and p->>'status' in ('pending','bank_review')
  ) t) as tasks,
 (select count(*)::int from jsonb_each(state->'members') m where m.value->>'status'<>'left') as count
 from npay.groups where state->>'currency'='VND' and (state->'members') ? $1 and state->'members'->$1::text->>'status'<>'left'
 order by created_at desc,id`,
      [user.id],
    )
  ).rows;
  const invites = (
    await db.query(
      `select i.id,g.state->>'name' name,i.expires from npay.invites i
       join npay.groups g on g.id=i.group_id where g.state->>'currency'='VND' and i.email=lower($1)
       and i.accepted_at is null and i.closed_at is null and i.expires>now()
       and coalesce(g.state->'members'->$2::text->>'status','left')='left'
       order by i.expires,i.id`,
      [user.email, user.id],
    )
  ).rows;
  return {
    groups,
    invites,
    user: { id: user.id, email: user.email, name: await nameFor(db, user) },
  };
}
export async function groupView(db, user, id, connections = []) {
  check(uuid(id), "Mã nhóm không hợp lệ.", 404);
  const row = (
    await db.query(
      `select state,revision,array(select owner from npay.identity_checks
      where status='verified' and owner in (select jsonb_object_keys(state->'members')::uuid)) as verified_members
      from npay.groups where id=$1`,
      [id],
    )
  ).rows[0];
  check(row?.state.currency === "VND", "Không tìm thấy nhóm.", 404);
  member(row.state, user.id);
  const orders = await publicOrders(db, id);
  const trip = row.state.trip;
  const ledger = trip && tripLedger(trip);
  const recipients = new Set([
    user.id,
    ...(ledger?.debts ?? []).filter((d) => d.from === user.id).map((d) => d.to),
  ]);
  return {
    ...row.state,
    ...(row.state.trip
      ? {
          trip: {
            ...row.state.trip,
            ...(trip.advancePlan && {
              advancePlan: {
                ...trip.advancePlan,
                hasAccount: Boolean(trip.payouts?.[trip.advancePlan.collector]),
                sepay: Boolean(
                  connectionFor(
                    connections,
                    trip.advancePlan.collector,
                    trip.payouts?.[trip.advancePlan.collector],
                  ),
                ),
              },
            }),
            payments: trip.payments.map((p) =>
              publicSepayPayment(p, user.id, connections, trip.payouts),
            ),
            payouts: Object.fromEntries(
              Object.entries(trip.payouts ?? {})
                .filter(([id]) => recipients.has(id))
                .map(([id, payout]) => [
                  id,
                  {
                    ...payout,
                    sepay: Boolean(connectionFor(connections, id, payout)),
                  },
                ]),
            ),
            budgets: Object.hasOwn(trip.budgets, user.id)
              ? { [user.id]: trip.budgets[user.id] }
              : {},
          },
          ledger,
          verifiedMembers: row.verified_members,
        }
      : {}),
    fundCode:
      row.state.owner === user.id &&
      row.state.members[user.id].status === "active"
        ? (
            await db.query(
              "select code from npay.fund_codes where group_id=$1 and revoked_at is null",
              [id],
            )
          ).rows[0]?.code
        : undefined,
    pendingInvites:
      row.state.owner === user.id
        ? (
            await db.query(
              "select id,email,expires from npay.invites where group_id=$1 and accepted_at is null and closed_at is null and expires>now() order by expires,id",
              [id],
            )
          ).rows
        : [],
    revision: row.revision,
    canReconcile: await hasBankAccess(db, row.state, user.id),
    orders,
  };
}
async function addMember(db, g, user) {
  check(!g.trip?.closed, "Chuyến đi đã kết thúc.");
  const m = g.members[user.id];
  check(!m || m.status === "left", "Bạn đã là thành viên.");
  check(
    !m?.restrictedUntil || Date.parse(m.restrictedUntil) <= Date.now(),
    "Thành viên đang bị hạn chế.",
  );
  g.members[user.id] = newMember(user.id, await nameFor(db, user));
}
export async function joinByCode(db, user, body) {
  check(uuid(body?.group), "Vui lòng kiểm tra lại mã quỹ.", 422);
  // Serialize with rotation, group closure and email invitations before validating the code.
  const g = await locked(db, body.group);
  const preview = await findFundByCode(db, user, body, true);
  if (preview.joined) return { group: g.id };
  const before = structuredClone(g);
  await addMember(db, g, user);
  await db.query(
    "update npay.invites set accepted_at=now() where group_id=$1 and email=lower($2) and accepted_at is null and closed_at is null and expires>now()",
    [g.id, user.email],
  );
  return record(db, g, before, user.id, "group.join-code", { group: g.id });
}
export async function respondToInvite(db, user, p, accept) {
  check(uuid(p.invite), "Lời mời không hợp lệ.");
  const target = (
    await db.query(
      "select group_id from npay.invites where id=$1 and email=lower($2)",
      [p.invite, user.email],
    )
  ).rows[0];
  check(target, "Lời mời đã hết hạn hoặc sai người nhận.", 403);
  // Every invitation decision takes the group lock before touching the invitation.
  const g = await locked(db, target.group_id),
    before = structuredClone(g);
  const result = await db.query(
    accept
      ? "update npay.invites set accepted_at=clock_timestamp() where id=$1 and accepted_at is null and closed_at is null and expires>clock_timestamp()"
      : "update npay.invites set closed_at=clock_timestamp() where id=$1 and accepted_at is null and closed_at is null and expires>clock_timestamp()",
    [p.invite],
  );
  check(
    result.rowCount && g.members[g.owner].status === "active",
    "Lời mời đã hết hạn hoặc sai người nhận.",
    403,
  );
  if (!accept)
    return record(db, g, before, user.id, "invite.decline", {
      invite: p.invite,
    });
  await addMember(db, g, user);
  return record(db, g, before, user.id, "invite.accept", {
    group: g.id,
    invite: p.invite,
  });
}
export async function command(
  db,
  user,
  gid,
  kind,
  p,
  now = new Date().toISOString(),
  connections = [],
) {
  const g = await locked(db, gid),
    m = member(g, user.id),
    before = structuredClone(g);
  let result;
  if (kind === "group.rotate-code") {
    check(
      g.owner === user.id && m.status === "active",
      "Chỉ điều phối viên được đổi mã quỹ.",
      403,
    );
    check(!g.trip?.closed, "Chuyến đi đã kết thúc.");
    const revoked = await db.query(
      "update npay.fund_codes set revoked_at=now() where group_id=$1 and code=$2 and revoked_at is null",
      [gid, p.code],
    );
    check(revoked.rowCount, "Mã quỹ đã thay đổi. Mở lại trang quản lý.");
    await db.query("select npay.issue_fund_code($1)", [gid]);
    return record(db, g, before, user.id, kind, { group: gid });
  }
  if (g.trip) {
    if (
      kind === "trip.payment" &&
      connectionFor(connections, p.to, g.trip.payouts?.[p.to])
    ) {
      check(
        p.channel === "cash",
        "Hãy dùng mã SePay cho khoản chuyển ngân hàng.",
      );
    }
    if (kind === "trip.settle-all" && Array.isArray(p.debts)) {
      check(
        !p.debts.some((d) =>
          connectionFor(connections, d?.to, g.trip.payouts?.[d?.to]),
        ),
        "Hãy dùng mã SePay cho khoản chuyển ngân hàng.",
      );
    }
    const result =
      kind === "trip.sepay-request" || kind === "trip.advance-request"
        ? await requestSepay(
            db,
            g,
            user.id,
            p,
            now,
            connections,
            kind === "trip.advance-request",
          )
        : kind === "trip.sepay-review"
          ? reviewSepay(g, user.id, p, now)
          : applyTripCommand(g, user.id, kind, p, now);
    if (kind === "trip.bill" || kind === "trip.edit-bill")
      await saveBillPhoto(db, g, result.bill, p.photo);
    if (kind === "trip.choose" && result.status === "posted")
      await queuePostedBill(
        db,
        gid,
        g.trip.bills.find((b) => b.id === result.bill),
      );
    return record(db, g, before, user.id, kind, result);
  }
  if (kind.startsWith("activity.")) {
    result = activityCommand(g, user.id, kind, p, now);
  } else if (kind.startsWith("loan."))
    result = loanCommand(g, user.id, kind, p, now);
  else if (kind === "deposit.reallocate")
    result = await acceptAllocation(db, g, user.id, p, now);
  else if (
    [
      "deposit.request",
      "payment.request",
      "refund.request",
      "return.request",
    ].includes(kind)
  ) {
    if (kind === "deposit.request") {
      const existing = (
        await db.query(
          "select id,amount,terms,status from npay.orders where group_id=$1 and member=$2 and kind='deposit' and status in ('pending','review')",
          [gid, user.id],
        )
      ).rows[0];
      if (existing) {
        check(
          existing.status === "pending" &&
            existing.amount === p.amount &&
            isDeepStrictEqual(existing.terms.plan, p.plan),
          "Bạn đã có lệnh nạp đang xử lý. Mở Quỹ của tôi để xem lệnh.",
        );
        return { order: existing.id, amount: existing.amount };
      }
    }
    result = await createOrder(db, g, user.id, kind, p);
  } else if (kind === "invite.create") {
    check(
      user.id === g.owner && m.status === "active",
      "Chỉ điều phối viên được mời.",
      403,
    );
    const email = label(p.email, "email", 254).toLowerCase();
    check(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email), "Email không hợp lệ.", 422);
    check(email !== user.email.toLowerCase(), "Bạn đã là thành viên.");
    const currentMembers = Object.values(g.members)
      .filter((entry) => entry.status !== "left")
      .map((entry) => entry.id);
    const joined = await db.query(
      "select 1 from auth.users where lower(email)=$1 and id=any($2::uuid[])",
      [email, currentMembers],
    );
    check(!joined.rowCount, "Người nhận đã là thành viên của nhóm.");
    const previous = await db.query(
      "select id from npay.invites where group_id=$1 and email=$2 and accepted_at is null and closed_at is null and expires>now() limit 1",
      [gid, email],
    );
    if (previous.rowCount) return { invite: previous.rows[0].id };
    const invite = randomUUID();
    await db.query(
      "insert into npay.invites(id,group_id,email,expires) values($1,$2,$3,now()+interval '7 days')",
      [invite, g.id, email],
    );
    result = { invite };
  } else if (kind === "invite.revoke") {
    check(user.id === g.owner, "Chỉ điều phối viên được thu hồi lời mời.", 403);
    check(uuid(p.invite), "Lời mời không hợp lệ.");
    const closed = await db.query(
      "update npay.invites set closed_at=clock_timestamp() where id=$1 and group_id=$2 and accepted_at is null and closed_at is null and expires>clock_timestamp()",
      [p.invite, gid],
    );
    check(closed.rowCount, "Lời mời này không còn chờ phản hồi.");
    result = { invite: p.invite };
  } else if (kind === "group.admin") {
    check(
      user.id === g.owner &&
        uuid(p.owner) &&
        g.members[p.owner]?.status === "active",
      "Chọn điều phối viên đang trong nhóm.",
      403,
    );
    g.owner = p.owner;
    result = { owner: p.owner };
  } else if (kind === "group.leave") {
    check(
      g.owner !== user.id ||
        Object.values(g.members).every(
          (o) => o.id === user.id || o.status === "left",
        ),
      "Hãy chuyển quyền điều phối trước khi rời nhóm.",
    );
    check(p.ack === true, "Xác nhận các nghĩa vụ trước khi rời.");
    for (const a of Object.values(g.activities)) {
      if (
        a.parts[user.id] &&
        ["held", "paying", "cancelling"].includes(a.status)
      )
        abandon(g, a, user.id, p, now);
      if (a.parts[user.id] && ["proposal", "short"].includes(a.status)) {
        a.parts[user.id].consent = false;
        a.status = "proposal";
      }
    }
    const pending = (
      await db.query(
        "select 1 from npay.orders where group_id=$1 and member=$2 and status in ('pending','review')",
        [g.id, user.id],
      )
    ).rowCount;
    m.status =
      m.balance || obligations(g, user.id) || pending ? "leaving" : "left";
    if (g.owner === user.id)
      await db.query(
        "update npay.invites set closed_at=now() where group_id=$1 and accepted_at is null and closed_at is null",
        [gid],
      );
    await db.query(
      "delete from npay.bank_reviewers where group_id=$1 and member_id=$2",
      [g.id, user.id],
    );
    result = { status: m.status };
  } else check(false, "Không tìm thấy lệnh.", 404);
  return record(db, g, before, user.id, kind, result);
}
