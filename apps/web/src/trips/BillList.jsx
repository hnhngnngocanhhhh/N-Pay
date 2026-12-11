import { Link, useSearchParams } from "react-router-dom";
import { funds, time } from "../client";
import { tr } from "../locale";
import { Button, Empty, Field, useApp } from "../ui";
import { billState } from "./Bill";

export const searchText = (value) =>
  value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[đĐ]/g, "d")
    .toLowerCase();

export function BillList() {
  const { g, uid, base } = useApp();
  const [params, setParams] = useSearchParams();
  const query = params.get("q") || "";
  const status = ["choosing", "posted", "cancelled", "mine"].includes(
    params.get("status"),
  )
    ? params.get("status")
    : "all";
  function filter(key, value) {
    const next = new URLSearchParams(params);
    if (!value || value === "all") next.delete(key);
    else next.set(key, value);
    setParams(next, { replace: true });
  }
  const bills = g.trip.bills
    .slice()
    .reverse()
    .filter((bill) => {
      const match =
        status === "all" ||
        (status === "mine"
          ? bill.people.includes(uid)
          : bill.status === status);
      return (
        match &&
        searchText(
          bill.title +
            " " +
            g.members[bill.payer].name +
            " " +
            bill.items.map((i) => i.name).join(" "),
        ).includes(searchText(query.trim()))
      );
    });
  if (!g.trip.bills.length)
    return <Empty>{tr("Chụp bill đầu tiên để mọi người chọn món.")}</Empty>;
  return (
    <>
      <div className="trip-filters">
        <Field label={tr("Tìm hóa đơn")}>
          <input
            type="search"
            placeholder={tr("Tên quán, món hoặc người ứng tiền")}
            value={query}
            onChange={(e) => filter("q", e.target.value)}
          />
        </Field>
        <Field label={tr("Trạng thái hóa đơn")}>
          <select
            value={status}
            onChange={(e) => filter("status", e.target.value)}
          >
            <option value="all">{tr("Tất cả hóa đơn")}</option>
            <option value="choosing">{tr("Đang chọn món")}</option>
            <option value="posted">{tr("Đã tính nợ")}</option>
            <option value="cancelled">{tr("Đã hủy")}</option>
            <option value="mine">{tr("Có phần của tôi")}</option>
          </select>
        </Field>
      </div>
      <p className="muted" role="status">
        {bills.length} / {g.trip.bills.length} {tr("hóa đơn")}
      </p>
      {bills.map((b) => (
        <Link className="trip-line" to={base + "/bills/" + b.id} key={b.id}>
          <span>
            <strong>{b.title}</strong>
            <small>
              {g.members[b.payer].name} · {tr(billState[b.status])}
            </small>
            <small>{time(b.created)}</small>
          </span>
          <span>{funds(b.total)} →</span>
        </Link>
      ))}
      {!bills.length && <Empty>{tr("Không có hóa đơn phù hợp.")}</Empty>}
      {(query || status !== "all") && (
        <Button
          secondary
          onClick={() => {
            const next = new URLSearchParams(params);
            next.delete("q");
            next.delete("status");
            setParams(next, { replace: true });
          }}
        >
          {tr("Xóa bộ lọc")}
        </Button>
      )}
    </>
  );
}
