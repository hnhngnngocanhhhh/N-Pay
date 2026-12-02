import { tr } from "./locale";
import React, { useState } from "react";
import { Link, Navigate, useNavigate, useSearchParams } from "react-router-dom";
import { api, canJoin, funds, held, openOrder, time } from "./client";
import { DepositQR, StatementForm } from "./bank";
import {
  Badge,
  Button,
  Details,
  Feedback,
  Field,
  Form,
  Heading,
  Notice,
  Panel,
  Stats,
  Table,
  useApp,
  useTask,
} from "./ui";

export function Fund({ deposit = false, leave = false }) {
  const { g, uid, base, cmd, refresh, reload } = useApp(),
    task = useTask(),
    nav = useNavigate();
  const [plan, setPlan] = useState(null),
    [n, setN] = useState(""),
    [ack, setAck] = useState(false);
  const m = g.members[uid],
    h = held(g, uid),
    loans = Object.values(g.loans);
  const debt = loans.reduce(
      (s, l) => s + (l.borrower === uid ? l.outstanding : 0),
      0,
    ),
    credit = loans.reduce(
      (s, l) => s + (l.lender === uid ? l.outstanding : 0),
      0,
    );
  const money = (v) => funds(v, g);
  const pendingDeposit = openOrder(g, uid, "deposit");
  const pendingRefund = openOrder(g, uid, "refund");
  if (leave)
    return (
      <div className="narrow">
        <Heading title={tr("Rời nhóm và tất toán")} sub={g.name} />
        <Panel title={tr("Nghĩa vụ của bạn")}>
          <Details
            rows={[
              [tr("Số dư"), money(m.balance)],
              [tr("Đang giữ"), money(h)],
              [tr("Dư nợ"), money(debt)],
              [tr("Phải thu"), money(credit)],
            ]}
          />
          <Notice>
            {tr(
              "Rời khi đã chốt chi sẽ giữ nguyên nghĩa vụ và hạn chế tham gia mới 168 giờ. Hồ sơ được đóng sau khi tất toán.",
            )}
          </Notice>
          <Form
            task={task}
            cta={
              m.status === "leaving"
                ? tr("Kiểm tra hoàn tất rời nhóm")
                : tr("Yêu cầu rời nhóm")
            }
            submit={async () => {
              const r = await cmd("group.leave", { ack }, false);
              if (r.status === "left") {
                await refresh();
                nav("/");
              } else {
                await Promise.all([refresh(), reload()]);
              }
            }}
          >
            <label className="inline-check">
              <input
                type="checkbox"
                required
                checked={ack}
                onChange={(e) => setAck(e.target.checked)}
              />
              {tr("Tôi hiểu các nghĩa vụ khi rời nhóm.")}
            </label>
          </Form>
          {pendingRefund && (
            <div className="actions">
              <Button secondary to={base + "/orders/" + pendingRefund.id}>
                {tr("Xem lệnh hoàn vốn")}
              </Button>
            </div>
          )}
          {!pendingRefund &&
            m.status === "leaving" &&
            m.balance > 0 &&
            !credit &&
            !debt &&
            !h && (
              <Form
                task={task}
                cta={tr("Tạo lệnh hoàn vốn")}
                submit={async (d) => {
                  const r = await cmd("refund.request", d);
                  nav(base + "/orders/" + r.order);
                }}
              >
                <Field label={tr("Tài khoản nhận hoàn vốn")}>
                  <input name="recipient" required />
                </Field>
              </Form>
            )}
        </Panel>
      </div>
    );
  if (deposit && pendingDeposit)
    return <Navigate replace to={base + "/orders/" + pendingDeposit.id} />;
  if (deposit)
    return (
      <div className="narrow">
        <Heading
          title={plan ? tr("Xem trước khoản nạp") : tr("Nạp quỹ")}
          sub={g.name}
        />
        <Panel title={plan ? tr("Phân bổ tiền nạp") : tr("Số tiền muốn nạp")}>
          {plan ? (
            <>
              <Details
                rows={[
                  [tr("Tổng nạp"), money(Number(n))],
                  ...plan.payments.map((p) => [
                    tr("Trả ") +
                      g.members[p.lender].name +
                      " · " +
                      p.loan.slice(0, 8),
                    money(p.amount),
                  ]),
                  [tr("Ghi vào quỹ của bạn"), money(plan.remainder)],
                  [tr("Số dư sau nạp"), money(m.balance + plan.remainder)],
                ]}
              />
              <Notice>
                {tr(
                  "Lệnh tạo ra sẽ có mã riêng để đối chiếu trước khi ghi có.",
                )}
              </Notice>
              <Feedback task={task} />
              <div className="actions">
                <Button secondary onClick={() => setPlan(null)}>
                  {tr("Sửa số tiền")}
                </Button>
                <Button
                  disabled={task.busy}
                  onClick={() =>
                    task.run(async () => {
                      const r = await cmd("deposit.request", {
                        amount: Number(n),
                        plan,
                      });
                      nav(base + "/orders/" + r.order);
                    })
                  }
                >
                  {tr("Tạo lệnh nạp")}
                </Button>
              </div>
            </>
          ) : (
            <Form
              task={task}
              cta={tr("Xem trước khoản nạp")}
              submit={async () =>
                setPlan(
                  await api("/groups/" + g.id + "/preview", {
                    amount: Number(n),
                  }),
                )
              }
            >
              <Field
                label={
                  tr("Số tiền (") +
                  (g.currency === "DEV" ? "lamport" : tr("VNĐ")) +
                  ")"
                }
                hint={tr("Hạn mức mỗi người ") + money(300000)}
              >
                <input
                  autoFocus
                  required
                  type="number"
                  min="1"
                  step="1"
                  value={n}
                  onChange={(e) => setN(e.target.value)}
                />
              </Field>
              <Details
                rows={[
                  [tr("Số dư hiện tại"), money(m.balance)],
                  [tr("Nợ sẽ được trả trước"), money(debt)],
                ]}
              />
            </Form>
          )}
        </Panel>
      </div>
    );
  const orders = g.orders.filter((o) => o.member === uid);
  return (
    <>
      <Heading title={tr("Quỹ của tôi")} sub={g.name}>
        <Button
          to={
            pendingDeposit
              ? base + "/orders/" + pendingDeposit.id
              : base + "/fund/deposit"
          }
        >
          {pendingDeposit ? tr("Xem lệnh nạp") : tr("+ Nạp quỹ")}
        </Button>
      </Heading>
      <Stats
        rows={[
          [tr("Số dư của bạn"), money(m.balance), tr("Gồm cả phần đang giữ")],
          [tr("Đang giữ"), money(h), tr("Dành cho hoạt động đã cam kết")],
          [
            tr("Khả dụng"),
            money(m.balance - h),
            tr("Có thể dùng cho chi chung"),
          ],
        ]}
      />
      {!m.activated && (
        <Notice>
          <div>
            <strong>
              {tr("Cần góp thêm ")}
              {money(300000 - m.balance)}
              {tr(" để kích hoạt.")}
            </strong>
            <p>{tr("Bạn có thể chia thành nhiều lần nạp.")}</p>
          </div>
        </Notice>
      )}
      <div className="columns balanced">
        <div className="stack">
          <Panel title={tr("Các lệnh của bạn")} body={false}>
            <Table
              headers={[
                tr("Ngày"),
                tr("Nội dung"),
                tr("Số tiền"),
                tr("Trạng thái"),
              ]}
              rows={orders.map((o) => [
                time(o.created_at),
                <Link to={base + "/orders/" + o.id}>{orderNames[o.kind]}</Link>,
                money(o.amount),
                <Badge state={o.status} />,
              ])}
            />
          </Panel>
          <Panel title={tr("Khoản đang giữ")} body={false}>
            <Table
              headers={[tr("Hoạt động"), tr("Giữ cho bạn")]}
              rows={Object.values(g.activities)
                .filter((a) => a.parts[uid]?.held)
                .map((a) => [
                  <Link to={base + "/a/" + a.id}>{a.title}</Link>,
                  money(a.parts[uid].held),
                ])}
            />
          </Panel>
        </div>
        <Panel title={tr("Nghĩa vụ cá nhân")}>
          <Details
            rows={[
              [
                tr("Trạng thái quỹ"),
                m.status === "leaving"
                  ? tr("Chờ tất toán")
                  : m.activated
                    ? tr("Đã kích hoạt")
                    : tr("Đang góp"),
              ],
              [tr("Dư nợ"), money(debt)],
              [tr("Phải thu"), money(credit)],
              [tr("Hạn chế đến"), time(m.restrictedUntil)],
            ]}
          />
          <div className="actions">
            <Link to={base + "/loans"}>{tr("Xem khoản vay")}</Link>
            <Link to={base + "/leave"}>{tr("Rời nhóm")}</Link>
          </div>
        </Panel>
      </div>
    </>
  );
}
export const orderNames = {
  deposit: tr("Nạp quỹ"),
  payment: tr("Thanh toán hoạt động"),
  refund: tr("Hoàn vốn"),
  return: tr("Hoàn về nguồn"),
};
export function Order({ o, chain = false }) {
  const { g, base, home, reload, cmd, uid } = useApp(),
    task = useTask(),
    [prepared, setPrepared] = useState(null),
    [allocation, setAllocation] = useState(null);
  const url = base + "/orders/" + o.id,
    bank = o.terms.recipient,
    dev = g.currency === "DEV";
  const nav = useNavigate(),
    returnOrder = g.orders.find(
      (x) => x.terms.returnFor === o.id && x.status !== "failed",
    );
  async function prepare() {
    setPrepared(await api("/chain/" + o.id + "/prepare", {}));
  }
  async function sign() {
    const provider = window.phantom?.solana;
    if (!provider) throw Error(tr("Hãy mở trang bằng trình duyệt có Phantom."));
    await provider.connect();
    if (provider.publicKey.toString() !== o.terms.source)
      throw Error(tr("Phantom đang dùng ví khác với ví nguồn."));
    const { Transaction } = await import("@solana/web3.js");
    const raw = Uint8Array.from(atob(prepared.tx), (c) => c.charCodeAt(0));
    const signed = await provider.signTransaction(Transaction.from(raw));
    const encoded = btoa(String.fromCharCode(...signed.serialize()));
    await api("/chain/" + o.id + "/submit", { signed: encoded });
    setPrepared(null);
    await reload();
  }
  const recipient =
    typeof bank === "string"
      ? bank
      : [bank.bank, bank.account, bank.holder].join(" · ");
  return (
    <div className="narrow">
      <Heading
        title={chain ? tr("Xác nhận giao dịch Devnet") : orderNames[o.kind]}
        sub={g.name}
      />
      <Panel>
        <div className="result">
          <span
            className={
              "result-mark " +
              (o.status === "confirmed"
                ? ""
                : o.status === "failed"
                  ? "error"
                  : "pending")
            }
          >
            {o.status === "confirmed" ? "✓" : o.status === "failed" ? "×" : "…"}
          </span>
          <h2>
            <Badge state={o.status} />
          </h2>
          <div className="large-amount">{funds(o.amount, g)}</div>
        </div>
        <Details
          rows={[
            [tr("Mã lệnh"), o.id],
            [tr("Người lập"), g.members[o.member].name],
            [tr("Thời điểm"), time(o.created_at)],
            [
              tr("Kênh"),
              dev
                ? tr("Solana Devnet · SOL thử nghiệm")
                : tr("Chuyển khoản ngân hàng"),
            ],
            [tr("Người nhận"), recipient],
            ...(!dev
              ? [[tr("Nội dung chuyển khoản"), o.terms.bankMemo || o.id]]
              : []),
            ...(dev ? [[tr("Ví nguồn"), o.terms.source]] : []),
            ...(prepared ? [[tr("Phí mạng"), prepared.fee + " lamport"]] : []),
            ...(o.bank_reference ? [[tr("Mã sao kê"), o.bank_reference]] : []),
            ...(o.signature
              ? [
                  [
                    tr("Chữ ký"),
                    <a
                      href={
                        "https://explorer.solana.com/tx/" +
                        o.signature +
                        "?cluster=devnet"
                      }
                      target="_blank"
                      rel="noreferrer"
                    >
                      {o.signature}
                    </a>,
                  ],
                ]
              : []),
          ]}
        />
        {!dev &&
          o.kind === "deposit" &&
          o.member === uid &&
          o.status === "pending" && <DepositQR order={o} />}
        {o.status === "pending" && (
          <Notice>
            {dev
              ? tr("Chữ ký được đối chiếu ở trạng thái finalized.")
              : tr(
                  "Dùng đúng nội dung chuyển khoản của lệnh. Số dư được cập nhật sau khi đối chiếu sao kê.",
                )}
          </Notice>
        )}
        {g.canReconcile && !dev && o.status === "pending" && (
          <StatementForm order={o} />
        )}
        {o.status === "review" && (
          <Notice>
            {tr(
              "Đã nhận chứng từ. Phân bổ hiện tại cần được đối soát trước khi ghi có.",
            )}
          </Notice>
        )}
        {o.status === "review" && o.member === uid && (
          <div className="flow-actions">
            {allocation && (
              <Details
                rows={[
                  ...allocation.payments.map((p) => [
                    tr("Hoàn khoản ") + p.loan.slice(0, 8),
                    funds(p.amount, g),
                  ]),
                  [tr("Góp vào quỹ riêng"), funds(allocation.remainder, g)],
                ]}
              />
            )}
            <Button
              disabled={task.busy}
              onClick={() =>
                task.run(async () => {
                  if (!allocation) {
                    setAllocation(
                      await api("/groups/" + g.id + "/preview", {
                        amount: o.amount,
                      }),
                    );
                    return;
                  }
                  await cmd("deposit.reallocate", {
                    order: o.id,
                    plan: allocation,
                  });
                })
              }
            >
              {allocation ? tr("Đồng ý và ghi có") : tr("Xem lại phân bổ")}
            </Button>
          </div>
        )}
        {o.status === "review" &&
          o.member === uid &&
          (returnOrder ? (
            <Link to={base + "/orders/" + returnOrder.id}>
              {tr("Xem lệnh hoàn")}
            </Link>
          ) : (
            <Button
              secondary
              disabled={task.busy}
              onClick={() =>
                task.run(async () => {
                  const r = await cmd("return.request", { order: o.id });
                  nav(base + "/orders/" + r.order);
                })
              }
            >
              {tr("Yêu cầu hoàn về nguồn")}
            </Button>
          ))}
        {o.terms.plan && (
          <Details
            rows={o.terms.plan.payments
              .map((p) => [
                tr("Hoàn khoản ") + p.loan.slice(0, 8),
                funds(p.amount, g),
              ])
              .concat([
                [
                  tr("Phần góp của người nạp"),
                  funds(o.terms.plan.remainder, g),
                ],
              ])}
          />
        )}
        <Feedback task={task} />
        <div className="actions">
          <Link to={base + "/history?q=" + o.id}>
            {tr("Lịch sử & biên nhận")}
          </Link>
          {dev &&
            o.status === "pending" &&
            !o.signature &&
            (home.wallet?.address === o.terms.source ||
              (o.kind !== "deposit" && g.owner === uid)) &&
            (chain ? (
              <Button
                disabled={task.busy}
                onClick={() => task.run(prepared ? sign : prepare)}
              >
                {prepared ? tr("Ký bằng Phantom") : tr("Lấy giao dịch và phí")}
              </Button>
            ) : (
              <Button to={url + "/sign"}>{tr("Kiểm tra và ký")}</Button>
            ))}
          {o.status === "pending" && (
            <Button
              secondary
              disabled={task.busy}
              onClick={() =>
                task.run(async () => {
                  if (dev && o.signature)
                    await api("/chain/" + o.id + "/sync", {});
                  await reload();
                })
              }
            >
              {tr("Tra cứu kết quả")}
            </Button>
          )}
        </div>
      </Panel>
    </div>
  );
}
export function Loans({ l, create = false }) {
  const { g, uid, base, cmd } = useApp(),
    nav = useNavigate(),
    [query] = useSearchParams(),
    task = useTask(),
    [filter, setFilter] = useState("all");
  const short = (id) => {
    const a = g.activities[id],
      p = a?.parts[uid];
    return p
      ? Math.max(0, p.share - p.held - g.members[uid].balance + held(g, uid))
      : 0;
  };
  const eligible = Object.values(g.activities).filter(
    (a) => a.status === "short" && short(a.id) > 0,
  );
  const [act, setAct] = useState(
    query.get("activity") || eligible[0]?.id || "",
  );
  if (create)
    return (
      <div className="narrow">
        <Heading title={tr("Gửi yêu cầu vay")} sub={g.name} />
        <Panel title={tr("Bù phần thiếu cho hoạt động")}>
          <Form
            task={task}
            cta={tr("Gửi yêu cầu")}
            submit={async (d) => {
              const r = await cmd("loan.request", {
                activity: act,
                version: g.activities[act].version,
                lender: d.lender,
                amount: Number(d.amount),
              });
              nav(base + "/loans/" + r.loan);
            }}
          >
            <Field label={tr("Hoạt động")}>
              <select
                required
                value={act}
                onChange={(e) => setAct(e.target.value)}
              >
                <option value="">{tr("Chọn hoạt động thiếu tiền")}</option>
                {eligible.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.title}
                  </option>
                ))}
              </select>
            </Field>
            <Field label={tr("Người cho vay")}>
              <select required name="lender">
                <option value="">{tr("Chọn thành viên")}</option>
                {Object.values(g.members)
                  .filter((m) => m.id !== uid && canJoin(m))
                  .map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
              </select>
            </Field>
            <Field
              label={tr("Số tiền vay")}
              hint={tr("Còn thiếu ") + funds(short(act), g)}
            >
              <input
                required
                name="amount"
                min="1"
                max={short(act)}
                step="1"
                type="number"
              />
            </Field>
          </Form>
        </Panel>
      </div>
    );
  if (!l) {
    const list = Object.values(g.loans)
      .filter((x) => filter === "all" || x.status === filter)
      .sort((a, b) => b.created.localeCompare(a.created));
    return (
      <>
        <Heading title={tr("Khoản vay")} sub={g.name}>
          <Button to={base + "/loans/new"}>{tr("+ Yêu cầu vay")}</Button>
        </Heading>
        <Panel
          title={tr("Khoản vay trong nhóm")}
          tools={
            <select
              className="compact"
              aria-label={tr("Trạng thái")}
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
            >
              <option value="all">{tr("Tất cả")}</option>
              <option value="pending">{tr("Chờ quyết định")}</option>
              <option value="active">{tr("Đang nợ")}</option>
              <option value="paid">{tr("Đã trả hết")}</option>
            </select>
          }
          body={false}
        >
          <Table
            headers={[
              tr("Hoạt động"),
              tr("Người vay"),
              tr("Người cho vay"),
              tr("Tiền gốc"),
              tr("Dư nợ"),
              tr("Trạng thái"),
            ]}
            rows={list.map((l) => [
              <Link to={base + "/loans/" + l.id}>
                {g.activities[l.activity].title}
              </Link>,
              g.members[l.borrower].name,
              g.members[l.lender].name,
              funds(l.amount, g),
              funds(l.outstanding, g),
              <Badge state={l.status} />,
            ])}
          />
        </Panel>
      </>
    );
  }
  const a = g.activities[l.activity],
    decision = l.status === "pending" && uid === l.lender;
  const actOn = (k) =>
    cmd("loan." + k, { activity: a.id, version: l.version, loan: l.id });
  return (
    <>
      <Heading
        title={decision ? tr("Quyết định cho vay") : tr("Chi tiết khoản vay")}
        sub={g.name}
      />
      <div className="columns balanced decision-layout">
        <div className="stack">
          <Panel title={tr("Thông tin khoản vay")}>
            <Details
              rows={[
                [
                  tr("Hoạt động"),
                  <Link to={base + "/a/" + a.id}>{a.title}</Link>,
                ],
                [tr("Mục đích"), a.purpose],
                [tr("Người vay"), g.members[l.borrower].name],
                [tr("Người cho vay"), g.members[l.lender].name],
                [tr("Tiền gốc"), funds(l.amount, g)],
                [tr("Dư nợ"), funds(l.outstanding, g)],
                [tr("Trạng thái"), <Badge state={l.status} />],
                [tr("Thời điểm yêu cầu"), time(l.created)],
              ]}
            />
          </Panel>
          <Panel title={tr("Các lần hoàn nợ")} body={false}>
            <Table
              headers={[tr("Thời điểm"), tr("Số tiền"), tr("Chứng từ")]}
              rows={l.repaid.map((p) => [
                time(p.time),
                funds(p.amount, g),
                <Link to={base + "/orders/" + p.order}>
                  {tr("Mở lệnh nạp")}
                </Link>,
              ])}
            />
          </Panel>
        </div>
        <Panel
          title={decision ? tr("Xem xét yêu cầu") : tr("Tình trạng khoản vay")}
        >
          <div className="large-amount">{funds(l.amount, g)}</div>
          {decision && (
            <Details
              rows={[
                [
                  tr("Khả dụng sau khi cho vay"),
                  funds(g.members[uid].balance - held(g, uid) - l.amount, g),
                ],
              ]}
            />
          )}
          <Notice>
            {tr(
              "Nếu hoạt động bị hủy sau giải ngân, người vay vẫn hoàn nợ từ lần nạp tiếp theo.",
            )}
          </Notice>
          <Feedback task={task} />
          <div className="flow-actions">
            {decision && (
              <>
                <Button
                  disabled={task.busy}
                  onClick={() => task.run(() => actOn("approve"))}
                >
                  {tr("Đồng ý cho vay")}
                </Button>
                <Button
                  secondary
                  disabled={task.busy}
                  onClick={() => task.run(() => actOn("decline"))}
                >
                  {tr("Từ chối yêu cầu")}
                </Button>
              </>
            )}
            {uid === l.borrower && l.status === "pending" && (
              <Button
                secondary
                onClick={() => task.run(() => actOn("withdraw"))}
              >
                {tr("Rút yêu cầu")}
              </Button>
            )}
          </div>
        </Panel>
      </div>
    </>
  );
}
