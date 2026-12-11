import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { funds } from "../client";
import { tr } from "../locale";
import { Button, Field, Form, Feedback, useApp, useTask } from "../ui";
import { TransferQR, transferBankName } from "../bank";

export function SepayStart({ debt, receiving = false }) {
  const nav = useNavigate();
  const { cmd } = useApp(),
    task = useTask(),
    [cash, setCash] = useState(false);
  return (
    <details>
      <summary>
        {tr(
          receiving
            ? "Tạo mã QR nhận hoàn tiền"
            : "Trả qua SePay hoặc tiền mặt",
        )}
      </summary>
      <Form
        task={task}
        cta={tr(cash ? "Ghi đã trả tiền mặt" : "Tạo QR cho lần trả này")}
        submit={async (v) => {
          const { payment } = await cmd(
            cash ? "trip.payment" : "trip.sepay-request",
            {
              to: debt.to,
              ...(receiving && { from: debt.from }),
              amount: Number(v.amount),
              ...(cash ? { channel: "cash" } : {}),
            },
          );
          nav({ search: "?payment=" + payment }, { replace: true });
        }}
      >
        {!receiving && (
          <Field label={tr("Cách trả")}>
            <select
              aria-label={tr("Cách trả")}
              value={cash ? "cash" : "sepay"}
              onChange={(e) => setCash(e.target.value === "cash")}
            >
              <option value="sepay">SePay · VietQR</option>
              <option value="cash">{tr("Tiền mặt")}</option>
            </select>
          </Field>
        )}
        <Field label={tr("Số tiền lần này (₫)")}>
          <input
            name="amount"
            type="number"
            min="1"
            max={Math.min(2147483647, debt.amount)}
            required
            defaultValue={Math.min(2147483647, debt.amount)}
          />
        </Field>
      </Form>
    </details>
  );
}

const statuses = {
  awaiting_transfer: "Chờ tiền vào qua SePay",
  funded: "Đã nhận đủ theo mã",
  bank_cancelled: "Đã đóng mã chuyển khoản",
  confirmed: "Đã ghi vào công nợ",
  bank_review: "Khoản chuyển cần đối chiếu",
  dismissed: "Đã đối chiếu riêng",
};

export function SepayDetails({ payment: p }) {
  const { g, uid, cmd } = useApp(),
    task = useTask();
  const due =
    g.ledger.debts.find((d) => d.from === p.from && d.to === p.to)?.amount || 0;
  const remainder = p.amount - (p.credited || 0);
  const qrAmount =
    p.purpose === "advance" ? remainder : Math.min(due, remainder);
  const manual = p.method === "advance_manual";
  return (
    <div>
      <small>
        {tr(
          manual
            ? {
                awaiting_transfer: "Chờ chuyển khoản",
                pending: "Chờ người thu xác nhận",
                rejected: "Người thu chưa nhận tiền",
              }[p.status] || statuses[p.status]
            : statuses[p.status],
        )}{" "}
        ·{" "}
        {p.providerId
          ? "SePay #" + p.providerId
          : p.method === "sepay_request"
            ? tr("Yêu cầu SePay")
            : manual
              ? "VietQR"
              : "SePay"}
      </small>
      {p.bankReference && (
        <p>
          {tr("Mã tham chiếu ngân hàng")} · {p.bankReference}
        </p>
      )}
      {p.method === "sepay_request" && (
        <p>
          {tr("Đã nhận theo mã")} · {funds(p.credited)} / {funds(p.amount)}
        </p>
      )}
      {p.status === "awaiting_transfer" && [p.from, p.to].includes(uid) && (
        <>
          {p.transferTo && qrAmount > 0 && (
            <div>
              <p>
                {transferBankName(p.transferTo.bin)} · {p.transferTo.account}
                <br />
                {tr("Số tiền")} · {funds(qrAmount)}
                <br />
                {tr("Nội dung chuyển khoản")} · <strong>{p.code}</strong>
              </p>
              <TransferQR
                recipient={{
                  bank: p.transferTo.bin,
                  account: p.transferTo.account,
                }}
                amount={qrAmount}
                memo={p.code}
                alt={tr(
                  manual ? "VietQR góp trước" : "VietQR tự đối soát SePay",
                )}
                downloadable
              />
              <p>
                {tr(
                  manual
                    ? "Người thu kiểm tra sao kê rồi xác nhận số tiền."
                    : "Giữ nguyên nội dung chuyển khoản. Công nợ sẽ cập nhật khi SePay báo tiền vào.",
                )}
              </p>
            </div>
          )}
          {manual && uid === p.from && (
            <Button
              disabled={task.busy}
              onClick={() =>
                task.run(() => cmd("trip.advance-report", { payment: p.id }))
              }
            >
              {tr("Tôi đã chuyển đúng số tiền")}
            </Button>
          )}
          <details>
            <summary>{tr("Đóng mã chuyển khoản")}</summary>
            <p>
              {tr(
                "Các khoản đã ghi vẫn được giữ. Tiền đến sau khi đóng mã cần người nhận đối chiếu.",
              )}
            </p>
            <Button
              secondary
              disabled={task.busy}
              onClick={() =>
                task.run(() => cmd("trip.sepay-cancel", { payment: p.id }))
              }
            >
              {tr("Xác nhận đóng mã")}
            </Button>
          </details>
        </>
      )}
      {p.status === "bank_review" && p.to === uid && (
        <details>
          <summary>{tr("Đối chiếu khoản chuyển")}</summary>
          <p>
            {tr(
              "Khoản đến sau khi đóng mã hoặc vượt số còn phải trả. Kiểm tra sao kê và lịch sử trước khi ghi. Số tiền trả dư sẽ thành khoản phải hoàn lại.",
            )}
          </p>
          <div className="actions">
            <Button
              disabled={task.busy}
              onClick={() =>
                task.run(() =>
                  cmd("trip.sepay-review", {
                    payment: p.id,
                    decision: "apply",
                  }),
                )
              }
            >
              {tr("Ghi đủ số tiền vào công nợ")}
            </Button>
            <Button
              secondary
              disabled={task.busy}
              onClick={() =>
                task.run(() =>
                  cmd("trip.sepay-review", {
                    payment: p.id,
                    decision: "dismiss",
                  }),
                )
              }
            >
              {tr("Đã xử lý riêng")}
            </Button>
          </div>
        </details>
      )}
      <Feedback task={task} />
    </div>
  );
}
