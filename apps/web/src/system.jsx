import { tr } from "./locale";
import React, { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { auth, api, funds, kinds, time } from "./client";
import {
  Button,
  Details,
  Feedback,
  Field,
  Form,
  Heading,
  Notice,
  Panel,
  ReadState,
  Table,
  useApp,
  useRead,
  useTask,
} from "./ui";

export function Profile({ wallet = false }) {
  const { home, refresh } = useApp(),
    task = useTask(),
    [note, setNote] = useState(""),
    nav = useNavigate();
  async function connect() {
    const provider = window.phantom?.solana;
    if (!provider)
      throw Error(tr("Cần mở trang bằng trình duyệt có ví Phantom."));
    const { publicKey } = await provider.connect();
    const address = publicKey.toString();
    const { message } = await api("/wallet/challenge", { address });
    const signed = await provider.signMessage(
      new TextEncoder().encode(message),
      "utf8",
    );
    await api("/wallet/verify", {
      signature: btoa(String.fromCharCode(...signed.signature)),
    });
    await refresh();
  }
  if (wallet)
    return (
      <>
        <Heading title={tr("Ví của tôi")} sub={home.user.name} />
        <div className="columns balanced">
          <Panel
            title={
              home.wallet ? tr("Ví đã liên kết") : tr("Liên kết ví Solana")
            }
          >
            {home.wallet ? (
              <Details
                rows={[
                  [tr("Địa chỉ"), home.wallet.address],
                  [tr("Đã xác minh"), time(home.wallet.verified_at)],
                ]}
              />
            ) : (
              <p>
                {tr(
                  "Kết nối Phantom rồi ký thông điệp để chứng minh quyền kiểm soát ví.",
                )}
              </p>
            )}
            <Feedback task={task} />
            <div className="actions">
              <Button disabled={task.busy} onClick={() => task.run(connect)}>
                {home.wallet
                  ? tr("Xác minh ví thay thế")
                  : tr("Kết nối Phantom")}
              </Button>
              {home.wallet && (
                <Button
                  danger
                  disabled={task.busy}
                  onClick={() =>
                    task.run(async () => {
                      await api("/wallet/remove", {});
                      await refresh();
                    })
                  }
                >
                  {tr("Gỡ liên kết ví")}
                </Button>
              )}
            </div>
          </Panel>
          <Panel title={tr("Mạng và tài sản")}>
            <Details
              rows={[
                [tr("Mạng"), "Solana Devnet"],
                [tr("Tài sản"), tr("SOL thử nghiệm")],
                [tr("Đơn vị sổ"), "Lamport"],
                [tr("Phí mạng"), tr("Ví ký thanh toán")],
              ]}
            />
          </Panel>
        </div>
      </>
    );
  return (
    <div className="narrow">
      <Heading title={tr("Tài khoản của tôi")} />
      <Panel title={tr("Hồ sơ")}>
        <Form
          task={task}
          cta={tr("Lưu tên hiển thị")}
          submit={async (d) => {
            await api("/profile", d);
            await refresh();
            setNote(tr("Đã lưu tên hiển thị."));
          }}
        >
          <Field label={tr("Email đã xác minh")}>
            <input disabled value={home.user.email} />
          </Field>
          <Field label={tr("Tên hiển thị")}>
            <input
              required
              name="name"
              maxLength="70"
              defaultValue={home.user.name}
            />
          </Field>
          <Notice type="success">{note}</Notice>
        </Form>
        <div className="actions">
          <Link to="/reset-password">{tr("Đổi mật khẩu")}</Link>
          {home.groups.some((g) => g.currency === "DEV") && (
            <Link to="/wallet">{tr("Ví Solana của tôi →")}</Link>
          )}
          <Button
            secondary
            onClick={() =>
              task.run(async () => {
                const { error } = await auth.signOut();
                if (error) throw error;
                nav("/login");
              })
            }
          >
            {tr("Đăng xuất")}
          </Button>
        </div>
      </Panel>
    </div>
  );
}
export function History({ id }) {
  const { g, base } = useApp(),
    [params, setParams] = useSearchParams(),
    search = params.get("q") || "";
  const offset = Math.max(0, Number(params.get("offset")) || 0),
    [input, setInput] = useState(search);
  const member = params.get("member") || "",
    kind = params.get("kind") || "";
  const filter = (next) =>
    setParams({ q: search, member, kind, offset: 0, ...next });
  const path =
    "/groups/" +
    g.id +
    "/history?" +
    (id
      ? "event=" + id
      : new URLSearchParams({ q: search, offset, member, kind }));
  const read = useRead(() => api(path), path),
    data = read.value,
    person = (u) => g.members[u]?.name || u;
  if (!data) return <ReadState read={read} />;
  if (id) {
    const changes = data.changes?.members || {},
      info = data.details;
    const holds = Object.values(data.changes.activities || {}).flatMap((c) =>
      Object.entries(c.after.parts).map(([u, p]) => [
        person(u),
        funds(p.share, g),
        funds(c.before?.parts[u]?.held || 0, g),
        funds(p.held, g),
      ]),
    );
    const debts = Object.values(data.changes.loans || {}).map((c) => [
      person(c.after.borrower),
      person(c.after.lender),
      funds(c.before?.outstanding || 0, g),
      funds(c.after.outstanding, g),
    ]);
    return (
      <div className="narrow">
        <Heading title={tr("Biên nhận")} sub={g.name}>
          <Button secondary onClick={() => window.print()}>
            {tr("In biên nhận")}
          </Button>
        </Heading>
        <Panel title={kinds[data.kind] || data.kind}>
          <Details
            rows={[
              [tr("Mã biên nhận"), data.id],
              [tr("Thời điểm"), time(data.created_at)],
              [tr("Người thực hiện"), person(data.actor)],
              ...(info.member ? [[tr("Thành viên"), person(info.member)]] : []),
              ...(info.amount ? [[tr("Số tiền"), funds(info.amount, g)]] : []),
              ...(info.reference ? [[tr("Chứng từ"), info.reference]] : []),
              ...(info.order
                ? [
                    [
                      tr("Lệnh"),
                      <Link to={base + "/orders/" + info.order}>
                        {info.order}
                      </Link>,
                    ],
                  ]
                : []),
              ...(info.activity
                ? [
                    [
                      tr("Hoạt động"),
                      <Link to={base + "/a/" + info.activity}>
                        {g.activities[info.activity]?.title}
                      </Link>,
                    ],
                  ]
                : []),
              ...(info.loan
                ? [
                    [
                      tr("Khoản vay"),
                      <Link to={base + "/loans/" + info.loan}>
                        {info.loan}
                      </Link>,
                    ],
                  ]
                : []),
            ]}
          />
          {info.status !== "review" && info.plan?.payments?.length > 0 && (
            <Panel title={tr("Phân bổ tiền nạp")}>
              <Details
                rows={[
                  ...info.plan.payments.map((p) => [
                    tr("Trả ") + person(p.lender) + " · " + p.loan.slice(0, 8),
                    funds(p.amount, g),
                  ]),
                  [
                    tr("Ghi vào quỹ của người nạp"),
                    funds(info.plan.remainder, g),
                  ],
                ]}
              />
            </Panel>
          )}
          {Object.keys(changes).length > 0 && (
            <Table
              headers={[tr("Chủ quỹ"), tr("Số dư trước"), tr("Số dư sau")]}
              rows={Object.entries(changes).map(([u, c]) => [
                person(u),
                funds(c.before?.balance || 0, g),
                funds(c.after.balance, g),
              ])}
            />
          )}{" "}
          {holds.length > 0 && (
            <Table
              headers={[
                tr("Thành viên"),
                tr("Phần chi"),
                tr("Giữ trước"),
                tr("Giữ sau"),
              ]}
              rows={holds}
            />
          )}{" "}
          {debts.length > 0 && (
            <Table
              headers={[
                tr("Người vay"),
                tr("Người cho vay"),
                tr("Nợ trước"),
                tr("Nợ sau"),
              ]}
              rows={debts}
            />
          )}
          <div className="actions">
            <Link to={base + "/history"}>{tr("← Lịch sử giao dịch")}</Link>
          </div>
        </Panel>
      </div>
    );
  }
  return (
    <>
      <Heading
        title={tr("Lịch sử giao dịch")}
        sub={g.name + tr(" · Mới nhất trước")}
      />
      <Panel
        title={tr("Sổ giao dịch")}
        body={false}
        tools={
          <form
            className="filters"
            onSubmit={(e) => {
              e.preventDefault();
              filter({ q: input });
            }}
          >
            <select
              aria-label={tr("Thành viên")}
              value={member}
              onChange={(e) => filter({ member: e.target.value })}
            >
              <option value="">{tr("Tất cả thành viên")}</option>
              {Object.values(g.members).map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
            <select
              aria-label={tr("Loại khoản")}
              value={kind}
              onChange={(e) => filter({ kind: e.target.value })}
            >
              <option value="">{tr("Tất cả giao dịch")}</option>
              {Object.entries(kinds).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
            <input
              value={input}
              aria-label={tr("Tìm mã hoặc thành viên")}
              placeholder={tr("Tìm mã, thành viên…")}
              onChange={(e) => setInput(e.target.value)}
            />
            <Button secondary>{tr("Tìm")}</Button>
          </form>
        }
      >
        <Table
          headers={[
            tr("Thời gian"),
            tr("Nội dung"),
            tr("Người thực hiện"),
            tr("Số tiền"),
            tr("Chứng từ"),
          ]}
          rows={data.rows.map((e) => [
            time(e.created_at),
            kinds[e.kind] || e.kind,
            person(e.actor),
            e.details.amount ? funds(e.details.amount, g) : "—",
            <Link to={base + "/history/" + e.id}>{tr("Biên nhận →")}</Link>,
          ])}
        />
        <div className="panel-foot">
          <button
            className="text-button"
            disabled={!offset}
            onClick={() => filter({ offset: Math.max(0, offset - 50) })}
          >
            {tr("Trang trước")}
          </button>
          <button
            className="text-button"
            disabled={!data.more}
            onClick={() => filter({ offset: offset + 50 })}
          >
            {tr("Trang sau")}
          </button>
        </div>
      </Panel>
    </>
  );
}
