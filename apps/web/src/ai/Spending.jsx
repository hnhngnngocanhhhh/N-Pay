import { useState } from "react";
import { Link } from "react-router-dom";
import { askAI, funds } from "../client";
import { tr } from "../locale";
import { Button, Notice, Panel, useApp, useTask } from "../ui";
import { recentPostedBills } from "../../../../shared/trip-items.mjs";

const categories = {
  food: "Ăn uống",
  travel: "Di chuyển",
  stay: "Lưu trú",
  fun: "Vui chơi",
  shopping: "Mua sắm",
  other: "Khác",
};

function Budget() {
  const { g, uid, base } = useApp();
  const [days, setDays] = useState("3");
  const budget = g.trip.budgets[uid];
  if (g.trip.closed) return null;
  const spent = g.ledger.spent[uid] || 0;
  const left = budget - spent;
  return (
    <Panel title={tr("Ngân sách của tôi")}>
      {budget == null ? (
        <Link to={base}>{tr("Đặt ngân sách cá nhân")} →</Link>
      ) : (
        <>
          <div className="ai-budget">
            <strong>{funds(spent)}</strong>
            <span> / {funds(budget)}</span>
            <progress
              aria-label={tr("Tôi đã tiêu")}
              max={budget}
              value={Math.min(spent, budget)}
            />
          </div>
          {left > 0 ? (
            <>
              <label className="ai-days">
                {tr("Số ngày còn lại")}
                <input
                  type="number"
                  min="1"
                  max="365"
                  value={days}
                  onChange={(e) => setDays(e.target.value)}
                />
              </label>
              {Number.isInteger(Number(days)) && days > 0 && days <= 365 && (
                <p role="status">
                  {tr("Có thể chi mỗi ngày")}{" "}
                  <strong>{funds(Math.floor(left / days))}</strong>
                </p>
              )}
            </>
          ) : (
            <p>
              {tr(left === 0 ? "Đã dùng hết ngân sách" : "Vượt ngân sách")}{" "}
              {left < 0 && funds(-left)}
            </p>
          )}
          <small>{tr("Chỉ tính phần của bạn trong hóa đơn đã chốt.")}</small>
        </>
      )}
    </Panel>
  );
}

export function Spending() {
  const { g, uid, base, home } = useApp();
  const [mine, setMine] = useState(false);
  const [result, setResult] = useState(null);
  const task = useTask();
  const bills = g.trip.bills.filter((bill) => bill.status === "posted");
  const classified = result?.revision === g.revision;
  const selected = classified ? recentPostedBills(g.trip) : bills;
  const value = (bill) => (mine ? bill.shares[uid] || 0 : bill.total);
  const total = selected.reduce((sum, bill) => sum + value(bill), 0);
  const rows = classified
    ? Object.entries(categories).map(([id, name]) => {
        const entries = selected.filter(
          (bill) => result.labels[bill.id] === id && value(bill),
        );
        return {
          id,
          title: tr(name),
          entries,
          amount: entries.reduce((sum, bill) => sum + value(bill), 0),
        };
      })
    : bills.map((bill) => ({
        id: bill.id,
        title: bill.title,
        amount: value(bill),
      }));
  const visible = rows
    .filter((row) => row.amount)
    .sort((a, b) => b.amount - a.amount)
    .slice(0, classified ? 6 : 5);
  return (
    <div className="trip-home-list">
      <Panel
        title={tr(classified ? "Chi theo danh mục" : "Khoản chi lớn nhất")}
      >
        <div className="ai-actions">
          <div className="ai-switch">
            <button aria-pressed={!mine} onClick={() => setMine(false)}>
              {tr("Cả nhóm")}
            </button>
            <button aria-pressed={mine} onClick={() => setMine(true)}>
              {tr("Của tôi")}
            </button>
          </div>
          <strong>{funds(total)}</strong>
        </div>
        {!visible.length && (
          <p className="ai-caption">{tr("Chưa có khoản chi đã chốt.")}</p>
        )}
        {visible.map(({ id, title, amount, entries }) => {
          const bar = (
            <>
              <span className="ai-bar-title">
                <span>{title}</span>
                <strong>{funds(amount)}</strong>
              </span>
              <progress max={total} value={amount} aria-label={title} />
            </>
          );
          return entries ? (
            <details key={id} className="ai-category">
              <summary>{bar}</summary>
              {entries.map((bill) => (
                <Link
                  className="trip-line"
                  key={bill.id}
                  to={base + "/bills/" + bill.id}
                >
                  <span>{bill.title}</span>
                  <strong>{funds(value(bill))}</strong>
                </Link>
              ))}
            </details>
          ) : (
            <Link className="ai-bar" key={id} to={base + "/bills/" + id}>
              {bar}
            </Link>
          );
        })}
        {bills.length > 0 && home.aiEnabled && (
          <div className="ai-classify">
            {classified ? (
              <button className="text-button" onClick={() => setResult(null)}>
                {tr("Xem theo hóa đơn")}
              </button>
            ) : (
              <>
                <Button
                  secondary
                  disabled={task.busy}
                  onClick={() =>
                    task.run(async () => {
                      setResult(await askAI(g.id, "categories"));
                    })
                  }
                >
                  {tr(task.busy ? "Đang phân loại…" : "Phân loại với Groq")}
                </Button>
                <Notice type="error">{task.error}</Notice>
              </>
            )}
            <small>
              {tr(
                "Groq phân loại theo tên hóa đơn và món của tối đa 100 hóa đơn đã chốt gần nhất.",
              )}
            </small>
          </div>
        )}
      </Panel>
      <Budget />
    </div>
  );
}
