import { useState } from "react";
import { advanceBalances } from "../../../../shared/advance-balances.mjs";
import { funds } from "../client";
import { tr } from "../locale";
import { Button, Field, Form, Heading, Panel, useApp, useTask } from "../ui";
import { RepaymentAccount } from "./RepaymentAccount";
import { SepayDetails } from "./Sepay";

function PlanForm({ plan }) {
  const { g, uid, cmd } = useApp(),
    task = useTask();
  return (
    <Form
      task={task}
      cta={tr("Lưu mức góp")}
      submit={(v) =>
        cmd("trip.advance-plan", {
          collector: v.collector,
          target: Number(v.target),
        })
      }
    >
      <Field label={tr("Người thu tiền")}>
        <select name="collector" defaultValue={plan?.collector || uid}>
          {Object.values(g.members)
            .filter((m) => m.status === "active")
            .map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
        </select>
      </Field>
      <Field label={tr("Mức góp ban đầu mỗi người (₫)")}>
        <input
          required
          name="target"
          type="number"
          min="1"
          max="2147483647"
          defaultValue={plan?.target}
        />
      </Field>
    </Form>
  );
}

function AdvanceRequest({ plan, rows }) {
  const { g, uid, cmd, base } = useApp(),
    task = useTask();
  const isCollector = plan.collector === uid;
  const people = Object.values(g.members).filter(
    (m) => m.status === "active" && m.id !== plan.collector,
  );
  const [selected, setSelected] = useState("");
  const from = isCollector ? selected || people[0]?.id : uid;
  if (!from) return <p>{tr("Chưa có thành viên góp tiền.")}</p>;
  const open = g.trip.payments.find(
    (p) =>
      p.from === from &&
      p.to === plan.collector &&
      ["awaiting_transfer", "bank_review", "pending"].includes(p.status),
  );
  return (
    <>
      {isCollector && (
        <Field label={tr("Tạo mã cho thành viên")}>
          <select value={from} onChange={(e) => setSelected(e.target.value)}>
            {people.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>
        </Field>
      )}
      {open?.purpose === "advance" && open.status === "awaiting_transfer" ? (
        <SepayDetails payment={open} />
      ) : open ? (
        <Button secondary to={base + "/debts?payment=" + open.id}>
          {tr("Xem khoản đang chờ xác nhận")}
        </Button>
      ) : !plan.hasAccount ? (
        <p>{tr("Người thu cần lưu tài khoản nhận.")}</p>
      ) : (
        <Form
          key={from}
          task={task}
          cta={tr("Tạo QR góp trước")}
          submit={(v) =>
            cmd("trip.advance-request", { from, amount: Number(v.amount) })
          }
        >
          <Field label={tr("Số tiền góp lần này (₫)")}>
            <input
              required
              name="amount"
              type="number"
              min="1"
              max="2147483647"
              defaultValue={
                Math.max(0, plan.target - rows[from].contributed) || ""
              }
            />
          </Field>
        </Form>
      )}
    </>
  );
}

export function Advances() {
  const { g, base, uid } = useApp(),
    plan = g.trip.advancePlan;
  const rows = advanceBalances(g.members, g.trip, g.ledger);
  return (
    <>
      <Heading title={tr("Góp trước")} sub={g.name}>
        <Button secondary to={base + "/debts"}>
          {tr("Xem công nợ")}
        </Button>
      </Heading>
      <div className="trip-columns">
        <Panel title={tr("Theo dõi từng người")}>
          {plan ? (
            <>
              <p>
                {tr("Người thu tiền")} ·{" "}
                <strong>{g.members[plan.collector].name}</strong>
                <br />
                {tr("Mức góp ban đầu mỗi người")} · {funds(plan.target)}
              </p>
              {Object.entries(rows).map(([id, row]) => {
                const net = row.due - row.receivable;
                return (
                  <div className="trip-line" key={id}>
                    <span>
                      <strong>{g.members[id].name}</strong>
                      <small>
                        {id === plan.collector
                          ? tr("Người thu tiền")
                          : tr("Đã góp") +
                            " " +
                            funds(row.contributed) +
                            " · " +
                            tr("Thiếu mức góp ban đầu") +
                            " " +
                            funds(Math.max(0, plan.target - row.contributed))}
                      </small>
                    </span>
                    <span>
                      {net
                        ? tr(net > 0 ? "Còn phải trả" : "Cần nhận lại") +
                          " " +
                          funds(Math.abs(net))
                        : tr("Đã cân bằng")}
                    </span>
                  </div>
                );
              })}
              <p className="muted">
                {tr(
                  "Số dư ròng tính từ hóa đơn đã chốt và tiền đã nhận. Mở Công nợ để xem ai trả hoặc hoàn cho ai.",
                )}
              </p>
            </>
          ) : (
            <p>
              {tr(
                "Người tạo chuyến chọn người thu và mức góp để mở góp trước.",
              )}
            </p>
          )}
          {uid === g.owner && !g.trip.closed && (
            <details open={!plan}>
              <summary>{tr("Thiết lập góp trước")}</summary>
              <PlanForm plan={plan} />
            </details>
          )}
        </Panel>
        <Panel title={tr("Chuyển khoản góp trước")}>
          {plan && uid === plan.collector && <RepaymentAccount advance />}
          {g.trip.closed ? (
            <p>{tr("Chuyến đi đã kết thúc.")}</p>
          ) : plan ? (
            <AdvanceRequest plan={plan} rows={rows} />
          ) : (
            <p>
              {tr(
                "Mã QR sẽ xuất hiện sau khi mở góp trước và lưu tài khoản nhận.",
              )}
            </p>
          )}
        </Panel>
      </div>
    </>
  );
}
