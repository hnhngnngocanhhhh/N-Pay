import { useState } from "react";
import { locale, tr } from "../locale";
import { PreviewDialog } from "./PreviewDialog";
import s from "./Landing.module.css";

// The public example from the v3 design. It stays in this component and never writes to the ledger.
const diners = [
  { name: "An", balance: 180000 },
  { name: "Bình", balance: 20000 },
  { name: "Chi", balance: 150000 },
  { name: "Dũng", balance: 90000 },
  { name: "Hà", balance: 150000 },
];
const numbers = new Intl.NumberFormat(locale === "vi" ? "vi-VN" : "en-GB");
const money = (amount) => numbers.format(amount) + " ₫";
const limit = 1000000000;
function readAmount(input) {
  const raw = input.trim();
  const grouped =
    locale === "vi" ? /^\d{1,3}(?:\.\d{3})+$/ : /^\d{1,3}(?:,\d{3})+$/;
  if (!/^\d+$/.test(raw) && !grouped.test(raw)) return null;
  const value = Number(raw.replace(/[.,]/g, ""));
  return Number.isSafeInteger(value) && value > 0 && value <= limit
    ? value
    : null;
}
export function BillCalculator() {
  const [input, setInput] = useState(() => numbers.format(200000));
  const [included, setIncluded] = useState(() =>
    diners.map((_, index) => index < 4),
  );
  const [detail, setDetail] = useState(false);
  const total = readAmount(input);
  const count = included.filter(Boolean).length;
  const ready = total !== null && count > 0;
  const base = ready ? Math.floor(total / count) : 0;
  let extra = ready ? total % count : 0;
  const rows = diners.map((person, index) => {
    let share = 0;
    if (included[index] && ready) {
      share = base;
      if (extra > 0) {
        share++;
        extra--;
      }
    }
    return {
      ...person,
      selected: included[index],
      share,
      missing: Math.max(0, share - person.balance),
    };
  });
  const short = rows.filter((p) => p.missing > 0);
  let note = tr("Tất cả thành viên tham gia đủ tiền");
  if (total === null)
    note = tr("Nhập số tiền nguyên từ 1 đến 1.000.000.000 ₫.");
  else if (!count) note = tr("Chọn người tham gia để chia hóa đơn.");
  else if (short.length)
    note = short
      .map((p) => p.name + " " + tr("còn thiếu") + " " + money(p.missing))
      .join(" · ");
  return (
    <div className={s.preview}>
      <div className={s["preview-head"]}>
        <h3>{tr("Bảng tính chia tiền")}</h3>
        <span className={s.tag}>{tr("Mô phỏng")}</span>
      </div>
      <div className={s["preview-body"]}>
        <div className={s["calc-head"]}>
          <label htmlFor="landing-total">{tr("Tổng hóa đơn")}</label>
          <div className={s["money-input"]}>
            <input
              id="landing-total"
              inputMode="numeric"
              autoComplete="off"
              maxLength={24}
              value={input}
              aria-invalid={total === null}
              aria-describedby="landing-note"
              onChange={(e) => setInput(e.target.value)}
              onBlur={() => {
                if (total !== null) setInput(numbers.format(total));
              }}
            />
            <span>₫</span>
          </div>
        </div>
        <div className={s["calc-result"]}>
          <span>
            {ready ? money(total) + " ÷ " + count + " " + tr("người") : "—"}
          </span>
          <div>
            <span>{tr("Phần của bạn")}</span>
            <strong>{ready ? money(rows[0].share) : "—"}</strong>
          </div>
        </div>
      </div>
      <div className={s.tableWrap}>
        <table className={s.ledger}>
          <thead>
            <tr>
              <th scope="col">{tr("Thành viên")}</th>
              <th scope="col" className={s.num}>
                {tr("Số dư")}
              </th>
              <th scope="col" className={s.num}>
                {tr("Phần chi")}
              </th>
              <th scope="col">{tr("Trạng thái")}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((p, index) => (
              <tr key={p.name}>
                <td>
                  <label>
                    <input
                      type="checkbox"
                      checked={p.selected}
                      onChange={() =>
                        setIncluded((previous) =>
                          previous.map((v, i) => (i === index ? !v : v)),
                        )
                      }
                    />
                    {p.name}
                    {index === 0 ? " " + tr("(bạn)") : ""}
                  </label>
                </td>
                <td className={s.num}>{money(p.balance)}</td>
                <td className={s.num}>{ready ? money(p.share) : "—"}</td>
                <td
                  className={
                    !p.selected || !ready
                      ? s.out
                      : p.missing
                        ? s.warn
                        : undefined
                  }
                >
                  {!p.selected
                    ? tr("Không đi")
                    : !ready
                      ? "—"
                      : p.missing
                        ? tr("Thiếu") + " " + money(p.missing)
                        : tr("Đủ tiền")}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className={s["calc-foot"]}>
        <span
          id="landing-note"
          aria-live="polite"
          className={short.length || total === null ? s.warn : s.out}
        >
          {note}
        </span>
        <button
          className={s.inlineAction}
          type="button"
          disabled={!ready}
          onClick={() => setDetail(true)}
        >
          {tr("Xem chi tiết khoản chi")}
        </button>
      </div>
      {detail && (
        <PreviewDialog
          title={tr("Chi tiết khoản chi mẫu")}
          onDismiss={() => setDetail(false)}
        >
          <div className={s.exampleDetails}>
            <p>
              {tr("Tổng hóa đơn")} <strong>{money(total)}</strong>
            </p>
            <dl>
              {rows
                .filter((p) => p.selected)
                .map((p) => (
                  <div key={p.name}>
                    <dt>{p.name}</dt>
                    <dd>{money(p.share)}</dd>
                  </div>
                ))}
            </dl>
            <small>{note}</small>
          </div>
        </PreviewDialog>
      )}
    </div>
  );
}
