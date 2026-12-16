import { useEffect, useState } from "react";
import {
  useApp,
  useTask,
  Heading,
  Panel,
  Notice,
  Feedback,
  Button,
  Details,
} from "../ui";
import { funds, time, receiptImage } from "../client";
import { tr } from "../locale";
import { BillReminder } from "./BillReminder";
import { ChoiceDraft } from "../ai/ChoiceDraft";
import { ReceiptProof } from "./ReceiptProof";
import { claimedUnits, totalClaimed } from "../../../../shared/trip-items.mjs";
export const billState = {
  choosing: "Đang chọn món",
  posted: "Đã tính nợ",
  cancelled: "Đã hủy",
};
export function Bill({ bill }) {
  const { g, uid, cmd, base } = useApp(),
    task = useTask(),
    [choice, setChoice] = useState(bill.choices[uid] ?? []);
  const [counts, setCounts] = useState(bill.counts?.[uid] ?? {});
  const [photo, setPhoto] = useState(""),
    [show, setShow] = useState(false),
    [error, setError] = useState("");
  useEffect(() => {
    if (!show) return;
    const controller = new AbortController();
    let url;
    receiptImage(g.id, bill.id, controller.signal)
      .then((blob) => {
        if (controller.signal.aborted) return;
        url = URL.createObjectURL(blob);
        setPhoto(url);
      })
      .catch((e) => {
        if (!controller.signal.aborted) setError(e.message);
      });
    return () => {
      controller.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [show, g.id, bill.id]);
  const editing = bill.status === "choosing" && bill.people.includes(uid);
  const missing = bill.items.filter(
    (i) => totalClaimed(bill, i.id) < (i.units || 1),
  );
  function submitChoice(event) {
    event.preventDefault();
    if (!editing || task.busy) return;
    task.run(() =>
      cmd("trip.choose", {
        bill: bill.id,
        revision: bill.revision || 1,
        items: choice,
        counts: Object.fromEntries(
          Object.entries(counts).filter(([id]) => choice.includes(id)),
        ),
      }),
    );
  }
  return (
    <>
      <Heading
        title={bill.title}
        sub={
          g.members[bill.payer].name +
          " · " +
          tr("Đã ứng") +
          " " +
          funds(bill.total) +
          " · " +
          time(bill.created)
        }
      >
        <Button secondary to={base}>
          {tr("Về chuyến đi")}
        </Button>
      </Heading>
      <div className="trip-columns">
        <Panel title={tr("Món trên hóa đơn")}>
          <p>{tr(billState[bill.status])}</p>
          {bill.updated && bill.status === "choosing" && (
            <Notice>
              {tr(
                "Hóa đơn đã được cập nhật. Hãy kiểm tra lại trước khi chọn món.",
              )}
            </Notice>
          )}
          {editing && (
            <p>
              {tr(
                "Chọn món bạn dùng và số suất của mình. Với món dùng chung, tiền được chia đều cho những người chọn.",
              )}
            </p>
          )}
          {editing && (
            <ChoiceDraft
              bill={bill}
              apply={({ choices, counts }) => {
                setChoice(choices);
                setCounts(counts);
              }}
            />
          )}
          <form onSubmit={submitChoice}>
            {bill.items.map((i) => (
              <div className="trip-line" key={i.id}>
                <label>
                  {editing && !i.units && (
                    <input
                      type="checkbox"
                      checked={choice.includes(i.id)}
                      onChange={(e) =>
                        setChoice(
                          e.target.checked
                            ? [...choice, i.id]
                            : choice.filter((x) => x !== i.id),
                        )
                      }
                    />
                  )}
                  {i.name}
                  {i.units && bill.status !== "cancelled" && (
                    <small>
                      {tr("Đã chọn")} {totalClaimed(bill, i.id)}/{i.units}{" "}
                      {tr("suất")}
                    </small>
                  )}
                  <small>
                    {bill.people
                      .filter((id) => bill.choices[id]?.includes(i.id))
                      .map(
                        (id) =>
                          g.members[id].name +
                          (i.units ? " × " + claimedUnits(bill, id, i.id) : ""),
                      )
                      .join(", ") ||
                      (bill.status !== "cancelled" && tr("Chưa có người chọn"))}
                  </small>
                </label>
                {editing && i.units && (
                  <input
                    className="claim-units"
                    aria-label={tr("Suất của tôi") + " · " + i.name}
                    type="number"
                    min="0"
                    max={i.units - totalClaimed(bill, i.id, uid)}
                    value={counts[i.id] ?? (choice.includes(i.id) ? 1 : 0)}
                    onChange={(e) => {
                      const n = Number(e.target.value);
                      setCounts({ ...counts, [i.id]: n });
                      setChoice((prev) => [
                        ...prev.filter((id) => id !== i.id),
                        ...(n > 0 ? [i.id] : []),
                      ]);
                    }}
                  />
                )}
                <strong>{funds(i.amount)}</strong>
              </div>
            ))}
            {!!bill.adjustment && (
              <Details
                rows={[[tr("Điều chỉnh chung"), funds(bill.adjustment)]]}
              />
            )}
            {editing && (
              <Button type="submit" disabled={task.busy}>
                {tr(
                  Object.hasOwn(bill.choices, uid)
                    ? "Cập nhật món của tôi"
                    : "Xác nhận món của tôi",
                )}
              </Button>
            )}
          </form>
          {bill.status === "choosing" &&
            bill.people.every((id) => Object.hasOwn(bill.choices, id)) &&
            missing.length > 0 && (
              <Notice>
                {tr("Còn món hoặc suất chưa có người nhận")} ·{" "}
                {missing.map((i) => i.name).join(", ")}
              </Notice>
            )}
          <Feedback task={task} />
        </Panel>
        <Panel title={tr("Phần của từng người")}>
          {bill.status === "cancelled" ? (
            <p>
              {tr("Hóa đơn đã hủy. Không ai phải trả tiền cho hóa đơn này.")}
            </p>
          ) : (
            <Details
              rows={bill.people.map((id) => [
                g.members[id].name,
                bill.status === "posted"
                  ? funds(bill.shares[id] || 0)
                  : tr(
                      Object.hasOwn(bill.choices, id)
                        ? "Đã chọn"
                        : "Chờ chọn món",
                    ),
              ])}
            />
          )}
          {bill.status === "posted" && (
            <>
              <Button to={base + "/debts"}>{tr("Xem công nợ")}</Button>
              <ReceiptProof groupId={g.id} billId={bill.id} />
            </>
          )}
          <BillReminder bill={bill} missing={missing} />
          {bill.status === "choosing" &&
            [bill.author, bill.payer].includes(uid) && (
              <Button secondary to={base + "/bills/" + bill.id + "/edit"}>
                {tr("Sửa hóa đơn")}
              </Button>
            )}
          {bill.photo && (
            <div>
              <Button
                secondary
                onClick={() => {
                  setPhoto("");
                  setError("");
                  setShow(!show);
                }}
              >
                {tr(show ? "Đóng ảnh" : "Xem ảnh gốc")}
              </Button>
              {show &&
                (photo ? (
                  <img
                    className="receipt-photo"
                    src={photo}
                    alt={tr("Ảnh hóa đơn")}
                  />
                ) : (
                  <p role="status">{error || tr("Đang tải dữ liệu…")}</p>
                ))}
            </div>
          )}
          {bill.status === "choosing" &&
            [bill.author, bill.payer].includes(uid) && (
              <details>
                <summary>{tr("Hủy hóa đơn")}</summary>
                <p>{tr("Hóa đơn bị hủy sẽ không tính vào công nợ.")}</p>
                <Button
                  danger
                  disabled={task.busy}
                  onClick={() =>
                    task.run(() =>
                      cmd("trip.cancel", {
                        bill: bill.id,
                        revision: bill.revision || 1,
                      }),
                    )
                  }
                >
                  {tr("Xác nhận hủy")}
                </Button>
              </details>
            )}
        </Panel>
      </div>
    </>
  );
}
