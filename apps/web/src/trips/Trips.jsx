import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { api, funds, time } from "../client";
import { tr } from "../locale";
import {
  Button,
  Empty,
  Feedback,
  Field,
  Form,
  Heading,
  Panel,
  Stats,
  useApp,
  useTask,
} from "../ui";
import { JoinFund } from "../fund-code";
import { BillList, searchText } from "./BillList";
import { TripTools } from "./TripTools";
import { RepaymentAccount, RepaymentQR } from "./RepaymentAccount";
import { SepayStart, SepayDetails } from "./Sepay";
import { DebtReminder } from "../ai/DebtReminder";
import "./trips.css";

export function TripHome() {
  const { home } = useApp(),
    trips = home.groups.filter((g) => g.is_trip);
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("all");
  const visible = trips.filter(
    (g) =>
      searchText(g.name).includes(searchText(query.trim())) &&
      (status === "all" || Boolean(g.trip_closed) === (status === "closed")),
  );
  const tasks = trips
    .flatMap((group) => group.tasks.map((task) => ({ ...task, group })))
    .sort(
      (a, b) => a.created.localeCompare(b.created) || a.id.localeCompare(b.id),
    );
  return (
    <>
      <Heading
        title={tr("Chuyến đi của tôi")}
        sub={tr("Xin chào, ") + home.user.name}
      >
        <Button to="/new">{tr("Tạo chuyến đi")}</Button>
      </Heading>
      <div className="trip-columns">
        <div className="trip-home-list">
          {tasks.length > 0 && (
            <Panel
              title={tr("Việc chờ bạn")}
              tools={<small>{tasks.length}</small>}
            >
              {tasks.map((t) => {
                const payment =
                  t.kind === "confirm-repayment" || t.kind === "review-sepay";
                return (
                  <Link
                    key={t.id}
                    className="trip-line"
                    to={
                      "/g/" +
                      t.group.id +
                      (payment ? "/debts?payment=" + t.id : "/bills/" + t.id)
                    }
                  >
                    <span>
                      <strong>
                        {tr(
                          payment
                            ? t.kind === "review-sepay"
                              ? "Đối chiếu khoản chuyển"
                              : "Xác nhận tiền đã nhận"
                            : t.kind === "review-items"
                              ? "Bổ sung phần còn thiếu"
                              : "Chọn món của tôi",
                        )}{" "}
                        · {t.title}
                      </strong>
                      <small>{t.group.name}</small>
                    </span>
                    <span>{payment ? funds(t.amount) + " " : ""}→</span>
                  </Link>
                );
              })}
            </Panel>
          )}
          <Panel title={tr("Các chuyến đi")}>
            {trips.length > 0 && (
              <div className="trip-filters">
                <Field label={tr("Tìm chuyến đi")}>
                  <input
                    type="search"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder={tr("Nhập tên chuyến đi")}
                  />
                </Field>
                <Field label={tr("Trạng thái chuyến đi")}>
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value)}
                  >
                    <option value="all">{tr("Tất cả chuyến đi")}</option>
                    <option value="active">{tr("Đang đi")}</option>
                    <option value="closed">{tr("Đã kết thúc")}</option>
                  </select>
                </Field>
              </div>
            )}
            {trips.length ? (
              visible.length ? (
                visible.map((g) => (
                  <Link to={"/g/" + g.id} className="trip-line" key={g.id}>
                    <span>
                      <strong>{g.name}</strong>
                      <small>
                        {g.count} {tr("thành viên")}
                      </small>
                    </span>
                    <span>
                      {tr(g.trip_closed ? "Đã kết thúc" : "Đang đi")} →
                    </span>
                  </Link>
                ))
              ) : (
                <Empty>{tr("Không có chuyến đi phù hợp.")}</Empty>
              )
            ) : (
              <Empty>
                {tr("Tạo chuyến đi đầu tiên hoặc nhập mã bạn bè gửi.")}
              </Empty>
            )}
          </Panel>
        </div>
        <JoinFund trip />
      </div>
      <p>
        <Link to="/funds">{tr("Sổ quỹ nhóm và lời mời")} →</Link>
      </p>
    </>
  );
}
export function NewTrip() {
  const { refresh } = useApp(),
    task = useTask(),
    nav = useNavigate();
  return (
    <div className="narrow">
      <Heading title={tr("Tạo chuyến đi")} />
      <Panel>
        <Form
          task={task}
          cta={tr("Tạo chuyến đi")}
          submit={async ({ name }) => {
            const result = await api("/groups", { mode: "trip", name });
            // A successful create stays successful if the overview cannot refresh.
            refresh().catch(() => {});
            nav("/g/" + result.group);
          }}
        >
          <Field
            label={tr("Tên chuyến đi")}
            hint={tr("Sau khi tạo, chia sẻ mã 9 chữ số để bạn bè tham gia.")}
          >
            <input
              required
              maxLength={90}
              name="name"
              placeholder={tr("Nhập tên chuyến đi")}
            />
          </Field>
        </Form>
      </Panel>
    </div>
  );
}
function Pair({ d }) {
  const { g, uid, cmd, home } = useApp(),
    task = useTask();
  const [entered, setEntered] = useState(null);
  const [channel, setChannel] = useState("");
  const value = entered ?? String(d.amount);
  const pending = g.trip.payments.find(
    (p) =>
      p.from === d.from &&
      p.to === d.to &&
      ["pending", "awaiting_transfer", "bank_review"].includes(p.status),
  );
  return (
    <article className="trip-pair">
      <div className="trip-line">
        <span>
          {g.members[d.from].name} → {g.members[d.to].name}
        </span>
        <strong>{funds(d.amount)}</strong>
      </div>
      {uid === d.from &&
        (pending ? (
          <small>
            {pending.method?.startsWith("sepay") ? (
              <a href={"#repayment-" + pending.id}>
                {tr("Xem lần trả SePay")} →
              </a>
            ) : (
              <>
                {tr("Đang chờ xác nhận đã nhận")} · {funds(pending.amount)}
              </>
            )}
          </small>
        ) : g.trip.payouts?.[d.to]?.sepay ? (
          <SepayStart debt={d} />
        ) : (
          <details>
            <summary>
              {tr(
                g.trip.payouts?.[d.to]
                  ? "Chuyển khoản hoặc ghi tiền đã trả"
                  : "Ghi khoản đã trả",
              )}
            </summary>
            <Form
              task={task}
              cta={tr("Báo đã trả")}
              submit={(v) =>
                cmd("trip.payment", {
                  to: d.to,
                  amount: Number(v.amount),
                  channel: v.channel,
                })
              }
            >
              <Field
                label={tr("Số tiền đã trả (₫)")}
                hint={tr(
                  "Nhập một phần hoặc toàn bộ sau khi trả tiền mặt hoặc chuyển khoản.",
                )}
              >
                <input
                  type="number"
                  min="1"
                  max={d.amount}
                  value={value}
                  onChange={(e) => setEntered(e.target.value)}
                  required
                  name="amount"
                />
              </Field>
              <Field label={tr("Hình thức đã trả")}>
                <select
                  required
                  name="channel"
                  value={channel}
                  onChange={(e) => setChannel(e.target.value)}
                >
                  <option value="">{tr("Chọn hình thức")}</option>
                  <option value="cash">{tr("Tiền mặt")}</option>
                  <option value="transfer">{tr("Chuyển khoản")}</option>
                </select>
              </Field>
              {channel !== "cash" && (
                <RepaymentQR debt={d} amount={Number(value)} />
              )}
            </Form>
          </details>
        ))}
      {uid === d.to && !pending && home.aiEnabled && (
        <DebtReminder key={d.amount} debt={d} />
      )}
      {uid === d.to &&
        !pending &&
        g.trip.payouts?.[uid] &&
        (g.trip.payouts[uid].sepay ? (
          <SepayStart debt={d} receiving />
        ) : (
          <details>
            <summary>{tr("Mã QR nhận hoàn tiền")}</summary>
            <RepaymentQR debt={d} amount={d.amount} />
          </details>
        ))}
    </article>
  );
}
export function TripDebts() {
  const { g, uid, cmd } = useApp(),
    task = useTask();
  const [params] = useSearchParams();
  const selected = params.get("payment");
  useEffect(() => {
    if (selected) document.getElementById("repayment-" + selected)?.focus();
  }, [selected]);
  const mine = g.ledger.debts.filter((d) => d.from === uid);
  const waiting = g.trip.payments.some(
    (p) =>
      p.from === uid &&
      ["pending", "awaiting_transfer", "bank_review"].includes(p.status),
  );
  return (
    <>
      <Heading title={tr("Công nợ chuyến đi")} sub={g.name} />
      <div className="trip-columns">
        <Panel title={tr("Ai còn nợ ai")}>
          {g.ledger.debts.length ? (
            g.ledger.debts.map((d) => <Pair key={d.from + d.to} d={d} />)
          ) : (
            <Empty>{tr("Không còn khoản nợ nào từ hóa đơn đã chốt.")}</Empty>
          )}
          {mine.length > 0 &&
            !waiting &&
            !mine.some((d) => g.trip.payouts?.[d.to]?.sepay) && (
              <details>
                <summary>
                  {tr("Trả hết các khoản của tôi")} ·{" "}
                  {funds(mine.reduce((n, d) => n + d.amount, 0))}
                </summary>
                <p>
                  {tr(
                    "Sau khi đã trả đúng số tiền cho từng người bên dưới, gửi xác nhận một lần. Mỗi người sẽ xác nhận phần mình nhận được.",
                  )}
                </p>
                {mine.map((d) => (
                  <div className="trip-line" key={d.to}>
                    {g.members[d.to].name}
                    <strong>{funds(d.amount)}</strong>
                  </div>
                ))}
                <Button
                  disabled={task.busy}
                  onClick={() =>
                    task.run(() =>
                      cmd("trip.settle-all", {
                        debts: mine.map(({ to, amount }) => ({ to, amount })),
                      }),
                    )
                  }
                >
                  {tr("Tôi đã trả các khoản trên")}
                </Button>
              </details>
            )}
          <Feedback task={task} />
          <RepaymentAccount />
        </Panel>
        <Panel title={tr("Các lần trả tiền")}>
          {!g.trip.payments.length && (
            <Empty>{tr("Chưa ghi nhận lần trả nào.")}</Empty>
          )}
          {g.trip.payments
            .slice()
            .reverse()
            .map((p) => (
              <article
                className="trip-pair"
                id={"repayment-" + p.id}
                tabIndex={-1}
                key={p.id}
              >
                <div className="trip-line">
                  <span>
                    {g.members[p.from].name} → {g.members[p.to].name}
                    <small>{time(p.created)}</small>
                  </span>
                  <strong>{funds(p.amount)}</strong>
                </div>
                {p.channel && (
                  <small>
                    {tr(p.channel === "cash" ? "Tiền mặt" : "Chuyển khoản")}
                  </small>
                )}
                {p.purpose === "advance" && <small>{tr("Góp trước")}</small>}
                {p.method?.startsWith("sepay") ||
                p.method === "advance_manual" ? (
                  <SepayDetails payment={p} />
                ) : (
                  <small>
                    {tr(
                      {
                        pending: "Chờ người nhận xác nhận",
                        confirmed: "Đã nhận tiền",
                        rejected: "Người nhận từ chối",
                      }[p.status],
                    )}
                  </small>
                )}
                {p.to === uid && p.status === "pending" && (
                  <div className="actions">
                    <Button
                      disabled={task.busy}
                      onClick={() =>
                        task.run(() => cmd("trip.received", { payment: p.id }))
                      }
                    >
                      {tr("Xác nhận đã nhận")}
                    </Button>
                    <Button
                      secondary
                      disabled={task.busy}
                      onClick={() =>
                        task.run(() => cmd("trip.reject", { payment: p.id }))
                      }
                    >
                      {tr("Chưa nhận tiền")}
                    </Button>
                  </div>
                )}
              </article>
            ))}
        </Panel>
      </div>
    </>
  );
}
export function TripOverview() {
  const { g, uid, cmd, base } = useApp(),
    task = useTask(),
    [showBudget, setBudget] = useState(false);
  const spent = g.ledger.spent[uid] || 0,
    budget = g.trip.budgets[uid];
  const sum = (key) =>
    g.ledger.debts
      .filter((d) => d[key] === uid)
      .reduce((n, d) => n + d.amount, 0);
  const pending = g.trip.payments.filter(
    (p) => p.to === uid && p.status === "pending",
  ).length;
  return (
    <>
      <Heading
        title={g.name}
        sub={
          tr(g.trip.closed ? "Đã kết thúc" : "Đang đi") +
          " · " +
          Object.keys(g.members).length +
          " " +
          tr("thành viên")
        }
      >
        <Button secondary to={base + "/advances"}>
          {tr("Góp trước")}
        </Button>
        {!g.trip.closed && (
          <Button to={base + "/bills/new"}>{tr("Thêm hóa đơn")}</Button>
        )}
      </Heading>
      <Stats
        rows={[
          [
            tr("Tôi đã tiêu"),
            funds(spent),
            budget == null
              ? tr("Chưa đặt ngân sách cá nhân")
              : tr(spent > budget ? "Vượt ngân sách" : "Ngân sách còn lại") +
                " · " +
                funds(Math.abs(budget - spent)),
          ],
          [
            tr("Tôi còn phải trả"),
            funds(sum("from")),
            tr("Từ các hóa đơn đã chốt"),
          ],
          [
            tr("Tôi cần nhận lại"),
            funds(sum("to")),
            tr("Đã bù trừ theo từng người"),
          ],
        ]}
      />
      <div className="trip-columns">
        <Panel
          title={tr("Hóa đơn chuyến đi")}
          tools={<Link to={base + "/debts"}>{tr("Xem công nợ")} →</Link>}
        >
          {pending > 0 && (
            <p>
              <Link to={base + "/debts"}>
                {tr("Lần trả chờ bạn xác nhận")} · {pending} →
              </Link>
            </p>
          )}
          <BillList />
        </Panel>
        <Panel title={tr("Thành viên")}>
          <TripTools />
          <p>
            {Object.values(g.members)
              .map((m) =>
                g.verifiedMembers?.includes(m.id)
                  ? m.name + " (" + tr("Đã xác minh") + ")"
                  : m.name,
              )
              .join(" · ")}
          </p>
          <button
            className="text-button"
            onClick={() => setBudget(!showBudget)}
          >
            {tr(
              budget == null
                ? "Đặt ngân sách cá nhân"
                : "Sửa ngân sách cá nhân",
            )}
          </button>
          {showBudget && (
            <Form
              task={task}
              cta={tr("Lưu ngân sách")}
              submit={async (v) => {
                await cmd("trip.budget", { amount: Number(v.amount) });
                setBudget(false);
              }}
            >
              <Field label={tr("Ngân sách của tôi (₫)")}>
                <input
                  type="number"
                  min="1"
                  max="2147483647"
                  required
                  name="amount"
                  defaultValue={budget ?? ""}
                />
              </Field>
              {budget != null && (
                <Button
                  secondary
                  type="button"
                  disabled={task.busy}
                  onClick={() =>
                    task.run(async () => {
                      await cmd("trip.budget", { remove: true });
                      setBudget(false);
                    })
                  }
                >
                  {tr("Bỏ ngân sách cá nhân")}
                </Button>
              )}
            </Form>
          )}
          {!g.trip.closed && g.owner === uid && (
            <details>
              <summary>{tr("Kết thúc chuyến đi")}</summary>
              <p>
                {tr(
                  "Chốt tất cả hóa đơn trước khi kết thúc. Mọi người vẫn có thể trả nợ sau chuyến.",
                )}
              </p>
              <Button
                secondary
                disabled={task.busy}
                onClick={() => task.run(() => cmd("trip.close", {}))}
              >
                {tr("Xác nhận kết thúc")}
              </Button>
            </details>
          )}
          {!showBudget && <Feedback task={task} />}
        </Panel>
      </div>
    </>
  );
}
