import { tr, locale } from "./locale";
import React, { useState } from "react";
import { BankNames } from "./bank";
import { ShareInvite } from "./invites";
import { displayCode, ManageFundCode } from "./fund-code";
import { Link, NavLink, useNavigate } from "react-router-dom";
import { activityPrerequisite, api, funds, held, time } from "./client";
import {
  Badge,
  Button,
  Details,
  Field,
  Form,
  Heading,
  Notice,
  Panel,
  Person,
  Stats,
  Table,
  useApp,
  useTask,
} from "./ui";

export function CreateFund() {
  const { refresh } = useApp(),
    task = useTask(),
    nav = useNavigate(),
    [currency, setCurrency] = useState("VND");
  return (
    <div className="narrow">
      <Heading
        title={tr("Tạo quỹ")}
        sub={tr(
          "Thành viên góp và xác nhận từng khoản chi bằng tài khoản riêng.",
        )}
      />
      <Panel title={tr("Thông tin quỹ")}>
        <Form
          task={task}
          cta={tr("Tạo quỹ")}
          submit={async (d) => {
            const r = await api("/groups", { ...d, currency });
            refresh().catch(() => {});
            nav("/g/" + r.group);
          }}
        >
          <Field label={tr("Tên quỹ")}>
            <input name="name" required maxLength="90" autoFocus />
          </Field>
          <Field label={tr("Đơn vị ghi sổ")}>
            <select
              value={currency}
              onChange={(e) => setCurrency(e.target.value)}
            >
              <option value="VND">
                {tr("Đồng Việt Nam · Đối soát ngân hàng")}
              </option>
              <option value="DEV">{tr("Lamport · Solana Devnet")}</option>
            </select>
          </Field>
          {currency === "VND" ? (
            <>
              <Field label={tr("Ngân hàng giữ quỹ")}>
                <input required name="bank" list="bank-names" />
              </Field>
              <BankNames />
              <Field label={tr("Số tài khoản nhận tiền")}>
                <input required name="account" />
              </Field>
              <Field label={tr("Chủ tài khoản")}>
                <input required name="holder" />
              </Field>
              <Notice>
                {tr(
                  "Người vận hành đối chiếu sao kê của tài khoản này trước khi ghi sổ.",
                )}
              </Notice>
            </>
          ) : (
            <Field
              label={tr("Địa chỉ ví giữ quỹ Devnet")}
              hint={tr(
                "Người giữ ví phải tham gia nhóm và liên kết Phantom để ký lệnh chi.",
              )}
            >
              <input required name="treasury" />
            </Field>
          )}
        </Form>
      </Panel>
    </div>
  );
}
export function GroupNav() {
  const { base } = useApp();
  return (
    <nav className="tabs" aria-label={tr("Trong nhóm")}>
      {[
        ["", tr("Tổng quan")],
        ["/activities", tr("Hoạt động")],
        ["/members", tr("Thành viên")],
        ["/manage", tr("Quản lý")],
      ].map(([p, t]) => (
        <NavLink key={t} end={!p} to={base + p}>
          {t}
        </NavLink>
      ))}
    </nav>
  );
}
export function Overview() {
  const { g, uid, base } = useApp(),
    [type, setType] = useState("all"),
    [days, setDays] = useState(7);
  const members = Object.values(g.members).filter((m) => m.status !== "left"),
    total = members.reduce((s, m) => s + m.balance, 0);
  const prerequisite = activityPrerequisite(g, uid);
  const loans = Object.values(g.loans).filter(
    (l) => l.status === "pending" && l.lender === uid,
  );
  const consents = Object.values(g.activities).filter(
    (a) => a.status === "proposal" && a.parts[uid]?.consent === null,
  );
  const due = loans.length + consents.length;
  const rows = [
    ...Object.values(g.activities).map((a) => ({
      activity: a.id,
      time: a.created,
      name: a.title,
      meta: Object.keys(a.parts).length + tr(" người · Chia đều"),
      out: a.total,
      mine: a.parts[uid]?.share,
      state: a.status,
      url: base + "/a/" + a.id,
      type: "out",
    })),
    ...g.orders
      .filter((o) => o.kind !== "payment")
      .map((o) => {
        const name = g.members[o.member].name;
        const row = {
          time: o.created_at,
          state: o.status,
          url: base + "/orders/" + o.id,
        };
        const allocated = o.status === "pending" || o.status === "confirmed";
        if (o.kind === "deposit")
          return {
            ...row,
            name: tr("Nạp quỹ của ") + name,
            meta: tr("Nạp quỹ"),
            type: "in",
            inc: o.amount,
            mine: allocated ? o.terms.plan?.credits?.[uid] : 0,
          };
        const refund = o.kind === "refund";
        const label = refund ? tr("Hoàn vốn") : tr("Hoàn về nguồn");
        return {
          ...row,
          name: label + " · " + name,
          meta: tr("Lệnh chi"),
          type: "out",
          out: o.amount,
          mine: refund && allocated && o.member === uid ? o.amount : 0,
        };
      }),
  ]
    .filter(
      (r) =>
        (type === "all" || r.type === type) &&
        (!days || Date.parse(r.time) >= Date.now() - days * 86400000),
    )
    .sort((a, b) => b.time.localeCompare(a.time));
  return (
    <>
      <Heading
        title={g.name}
        sub={
          <>
            {members.length +
              tr(" thành viên · ") +
              (g.currency === "DEV" ? tr("Quỹ Solana Devnet") : tr("Quỹ VNĐ"))}
            {g.fundCode && (
              <>
                {" "}
                ·{" "}
                <Link className="fund-code-link" to={base + "/manage"}>
                  {tr("Mã quỹ")} {displayCode(g.fundCode)}
                </Link>
              </>
            )}
          </>
        }
      >
        {g.canReconcile && (
          <Button secondary to={base + "/bank"}>
            {tr("Đối soát sao kê")}
          </Button>
        )}
        <Button to={base + (prerequisite?.path ?? "/activities/new")}>
          {prerequisite?.action ?? tr("+ Tạo hoạt động")}
        </Button>
      </Heading>
      <GroupNav />
      <Stats
        rows={[
          [
            tr("Quỹ của bạn"),
            funds(g.members[uid].balance, g),
            tr("Số dư riêng của ") + g.members[uid].name,
          ],
          [
            tr("Tổng quỹ nhóm"),
            funds(total, g),
            tr("Tổng số dư của ") + members.length + tr(" thành viên"),
          ],
          [
            tr("Việc đang chờ bạn"),
            due + tr(" yêu cầu"),
            due ? tr("Cần bạn xem xét") : tr("Đã xử lý hết"),
          ],
        ]}
      />
      {prerequisite && <Notice type="info">{prerequisite.reason}</Notice>}
      {loans.length > 0 ? (
        <Notice>
          <div>
            <strong>
              {g.members[loans[0].borrower].name}
              {tr(" xin vay ")}
              {funds(loans[0].amount, g)}
            </strong>
            <p>
              {g.activities[loans[0].activity].title}
              {tr(" đang chờ đủ tiền.")}
            </p>
          </div>
          <Link to={base + "/loans/" + loans[0].id}>{tr("Xem yêu cầu →")}</Link>
        </Notice>
      ) : consents.length > 0 ? (
        <Notice>
          <span>
            {consents[0].title}
            {tr(" đang chờ bạn xác nhận.")}
          </span>
          <Link to={base + "/a/" + consents[0].id}>{tr("Xem đề xuất →")}</Link>
        </Notice>
      ) : null}
      <div className="columns">
        <Panel
          title={tr("Thu chi của nhóm")}
          body={false}
          tools={
            <div className="filters">
              <select
                aria-label={tr("Loại khoản")}
                value={type}
                onChange={(e) => setType(e.target.value)}
              >
                <option value="all">{tr("Tất cả")}</option>
                <option value="in">{tr("Thu")}</option>
                <option value="out">{tr("Chi")}</option>
              </select>
              <select
                aria-label={tr("Thời gian")}
                value={days}
                onChange={(e) => setDays(Number(e.target.value))}
              >
                <option value="7">{tr("7 ngày qua")}</option>
                <option value="30">{tr("30 ngày qua")}</option>
                <option value="0">{tr("Mọi ngày")}</option>
              </select>
            </div>
          }
          foot={
            <>
              <span>{tr("Giao dịch đang chờ chưa được trừ vào số dư.")}</span>
              <Link to={base + "/activities"}>{tr("Hoạt động →")}</Link>
            </>
          }
        >
          <Table
            className="overview-table"
            headers={[
              tr("Ngày"),
              tr("Nội dung"),
              tr("Thu"),
              tr("Chi"),
              tr("Phần của bạn"),
              tr("Trạng thái"),
            ]}
            rows={rows.flatMap((r) => {
              const parent = [
                new Date(r.time).toLocaleDateString(
                  locale === "vi" ? "vi-VN" : "en-GB",
                  { day: "2-digit", month: "2-digit" },
                ),
                <>
                  <Link className="row-title" to={r.url}>
                    {r.name}
                  </Link>
                  <small>{r.meta}</small>
                </>,
                r.inc ? funds(r.inc, g) : "—",
                r.out ? funds(r.out, g) : "—",
                r.mine ? funds(r.mine, g) : "—",
                <Badge state={r.state} />,
              ];
              return [
                parent,
                ...loans
                  .filter((l) => r.activity === l.activity)
                  .map((l) => [
                    "",
                    <Link className="loan-subrow" to={base + "/loans/" + l.id}>
                      ↳ {g.members[l.borrower].name} {tr("xin vay")}{" "}
                      {funds(l.amount, g)}
                    </Link>,
                    "",
                    "",
                    "",
                    <Link to={base + "/loans/" + l.id}>
                      {tr("Xem yêu cầu →")}
                    </Link>,
                  ]),
              ];
            })}
            empty={tr("Chưa có thu chi trong khoảng thời gian này.")}
          />
        </Panel>
        <Panel
          title={tr("Thành viên")}
          body={false}
          tools={
            <small>
              {members.length}/{members.length}
            </small>
          }
          foot={
            <Link to={base + "/members"}>
              {tr("Xem thành viên và quyền quản lý →")}
            </Link>
          }
        >
          {members.map((m) => (
            <div key={m.id} className="member-row">
              <Person m={m} you={m.id === uid} />
              <strong>{funds(m.balance, g)}</strong>
            </div>
          ))}
          <div className="member-total">
            <strong>{tr("Tổng cộng")}</strong>
            <strong>{funds(total, g)}</strong>
          </div>
        </Panel>
      </div>
    </>
  );
}
export function Members({ manage = false, memberId }) {
  const { g, uid, cmd, base } = useApp(),
    task = useTask(),
    [message, setMessage] = useState("");
  const members = Object.values(g.members).filter((m) => m.status !== "left");
  if (memberId && g.members[memberId]) {
    const m = g.members[memberId],
      loans = Object.values(g.loans),
      holds = held(g, m.id);
    return (
      <div className="narrow">
        <Heading title={m.name} sub={g.name} />
        <GroupNav />
        <Panel title={tr("Thông tin quỹ")}>
          <Details
            rows={[
              [tr("Số dư"), funds(m.balance, g)],
              [tr("Đang giữ"), funds(holds, g)],
              [tr("Khả dụng"), funds(m.balance - holds, g)],
              [
                tr("Dư nợ"),
                funds(
                  loans
                    .filter((l) => l.borrower === m.id)
                    .reduce((s, l) => s + l.outstanding, 0),
                  g,
                ),
              ],
              [
                tr("Phải thu"),
                funds(
                  loans
                    .filter((l) => l.lender === m.id)
                    .reduce((s, l) => s + l.outstanding, 0),
                  g,
                ),
              ],
              [tr("Đã kích hoạt"), time(m.activated)],
              [tr("Hạn chế đến"), time(m.restrictedUntil)],
              [tr("Ví đã liên kết"), g.wallets[m.id] || "—"],
            ]}
          />
        </Panel>
      </div>
    );
  }
  return (
    <>
      <Heading
        title={manage ? tr("Quản lý nhóm") : tr("Thành viên")}
        sub={g.name}
      />
      <GroupNav />
      {manage ? (
        <div className="stack">
          {g.fundCode && <ManageFundCode />}
          <div className="columns balanced">
            <Panel title={tr("Mời thành viên")}>
              {uid === g.owner && g.members[uid].status === "active" ? (
                <Form
                  task={task}
                  cta={tr("Gửi lời mời trong ứng dụng")}
                  submit={async (d) => {
                    await cmd("invite.create", d);
                    setMessage(
                      tr(
                        "Đã tạo lời mời. Người nhận đăng nhập bằng email này để tham gia.",
                      ),
                    );
                  }}
                >
                  <Field label={tr("Email người nhận")}>
                    <input type="email" name="email" required />
                  </Field>
                  <Notice type="success">{message}</Notice>
                </Form>
              ) : (
                <p>{tr("Điều phối viên quản lý lời mời của nhóm.")}</p>
              )}
              {uid === g.owner && g.pendingInvites.length > 0 && (
                <Table
                  headers={[
                    tr("Email người nhận"),
                    tr("Hết hạn"),
                    tr("Thao tác"),
                  ]}
                  rows={g.pendingInvites.map((i) => [
                    i.email,
                    time(i.expires),
                    <div className="filters">
                      <ShareInvite key={i.id} id={i.id} />
                      <button
                        type="button"
                        className="text-button"
                        disabled={task.busy}
                        onClick={() =>
                          task.run(async () => {
                            await cmd("invite.revoke", { invite: i.id });
                            setMessage(tr("Đã thu hồi lời mời."));
                          })
                        }
                      >
                        {tr("Thu hồi lời mời")}
                      </button>
                    </div>,
                  ])}
                />
              )}
            </Panel>
            <Panel title={tr("Quyền điều phối")}>
              <Details
                rows={[[tr("Điều phối viên"), g.members[g.owner].name]]}
              />
              {uid === g.owner && members.length > 1 && (
                <Form
                  task={task}
                  cta={tr("Chuyển quyền")}
                  submit={(d) => cmd("group.admin", d)}
                >
                  <Field label={tr("Người nhận quyền")}>
                    <select name="owner" required>
                      <option value="">{tr("Chọn thành viên")}</option>
                      {members
                        .filter((m) => m.id !== uid && m.status === "active")
                        .map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.name}
                          </option>
                        ))}
                    </select>
                  </Field>
                </Form>
              )}
              <div className="actions">
                <Link to={base + "/leave"}>{tr("Rời nhóm và tất toán →")}</Link>
              </div>
            </Panel>
          </div>
        </div>
      ) : (
        <Panel body={false} title={tr("Số dư theo thành viên")}>
          <Table
            headers={[
              tr("Thành viên"),
              tr("Số dư"),
              tr("Đang giữ"),
              tr("Khả dụng"),
              tr("Trạng thái"),
            ]}
            rows={members.map((m) => [
              <Link to={base + "/members/" + m.id}>
                <Person m={m} you={m.id === uid} />
              </Link>,
              funds(m.balance, g),
              funds(held(g, m.id), g),
              funds(m.balance - held(g, m.id), g),
              m.restrictedUntil && Date.parse(m.restrictedUntil) > Date.now()
                ? tr("Hạn chế đến ") + time(m.restrictedUntil)
                : m.status === "leaving"
                  ? tr("Chờ tất toán")
                  : m.activated
                    ? tr("Đã kích hoạt")
                    : tr("Đang góp"),
            ])}
          />
        </Panel>
      )}
    </>
  );
}
