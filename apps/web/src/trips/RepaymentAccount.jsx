import { useState } from "react";
import { BankOptions, transferBankName, TransferQR } from "../bank";
import { Field, Form, Button, useApp, useTask } from "../ui";
import { tr } from "../locale";
import { funds } from "../client";

export function RepaymentAccount({ advance = false }) {
  const { g, uid, cmd } = useApp(),
    task = useTask();
  const current = g.trip.payouts?.[uid];
  const [editing, setEditing] = useState(false);
  const [showAccountQR, setShowAccountQR] = useState(false);
  return (
    <details className="trip-account">
      <summary>
        {tr(
          advance
            ? "Tài khoản nhận góp trước"
            : "Tài khoản nhận hoàn tiền của tôi",
        )}
      </summary>
      <p>
        {tr("Người chuyển tiền nhìn thấy tài khoản nhận khi mở mã QR của họ.")}
      </p>
      {current && !editing && (
        <p>
          {transferBankName(current.bin)} · {current.account}
          <br />
          {current.holder}
          <br />
          <small>
            {tr(
              current.sepay
                ? "SePay đang tự đối soát"
                : "Người nhận xác nhận thủ công",
            )}
          </small>
        </p>
      )}
      {current && !editing && (
        <details
          open={showAccountQR}
          onToggle={(e) => setShowAccountQR(e.currentTarget.open)}
        >
          <summary>{tr("Mã QR tài khoản của tôi")}</summary>
          {showAccountQR && (
            <TransferQR
              recipient={{ bank: current.bin, account: current.account }}
              accountOnly
              downloadable
              alt={tr("VietQR tài khoản nhận")}
            />
          )}
          <p>
            {tr(
              "Để ghi nhận cho từng người, hãy dùng mã của khoản góp hoặc khoản hoàn tương ứng.",
            )}
          </p>
        </details>
      )}
      {current && !current.sepay && !editing && (
        <details>
          <summary>{tr("Cách bật SePay")}</summary>
          <p>
            {tr(
              "Liên kết tài khoản nhận với SePay, rồi cung cấp mã người dùng bên dưới cho người vận hành N-Pay để thiết lập webhook.",
            )}
          </p>
          <p>
            {tr("Mã người dùng")} · <code>{uid}</code>
          </p>
          <a
            href="https://developer.sepay.vn/vi/sepay-webhooks/tao-webhook"
            target="_blank"
            rel="noreferrer"
          >
            {tr("Hướng dẫn webhook của SePay")}
          </a>
        </details>
      )}
      {current && !editing ? (
        <Button secondary onClick={() => setEditing(true)}>
          {tr("Sửa tài khoản nhận")}
        </Button>
      ) : (
        <Form
          key={current?.account}
          task={task}
          cta={tr("Lưu tài khoản nhận")}
          submit={async (v) => {
            await cmd("trip.payout", {
              bin: v.bin,
              account: v.account.trim(),
              holder: v.holder.trim(),
            });
            setShowAccountQR(true);
            setEditing(false);
          }}
        >
          <Field label={tr("Ngân hàng nhận")}>
            <select
              aria-label={tr("Ngân hàng nhận")}
              name="bin"
              defaultValue={current?.bin || ""}
              required
            >
              <option value="">{tr("Chọn ngân hàng")}</option>
              <BankOptions />
            </select>
          </Field>
          <Field label={tr("Số tài khoản nhận")}>
            <input
              name="account"
              inputMode="numeric"
              pattern="[0-9]{6,19}"
              maxLength={19}
              required
              defaultValue={current?.account}
            />
          </Field>
          <Field label={tr("Tên chủ tài khoản")}>
            <input
              name="holder"
              maxLength={70}
              required
              defaultValue={current?.holder}
            />
          </Field>
          {current && (
            <Button
              type="button"
              secondary
              disabled={task.busy}
              onClick={() =>
                task.run(async () => {
                  await cmd("trip.payout", { remove: true });
                  setEditing(false);
                })
              }
            >
              {tr("Gỡ tài khoản khỏi chuyến đi")}
            </Button>
          )}
        </Form>
      )}
    </details>
  );
}

export function RepaymentQR({ debt, amount }) {
  const { g } = useApp(),
    recipient = g.trip.payouts?.[debt.to];
  if (!recipient) return null;
  const memo =
    "NPAY " +
    g.id.slice(0, 8).toUpperCase() +
    " " +
    debt.from.slice(0, 8).toUpperCase();
  return (
    <div className="trip-transfer">
      <p>
        {transferBankName(recipient.bin)} · {recipient.account}
        <br />
        {recipient.holder}
      </p>
      {Number.isSafeInteger(amount) && amount > 0 && amount <= debt.amount && (
        <>
          <p>
            {tr("Số tiền")} · {funds(amount)}
            <br />
            {tr("Nội dung chuyển khoản")} · <code>{memo}</code>
          </p>
          <TransferQR
            recipient={{ bank: recipient.bin, account: recipient.account }}
            amount={amount}
            memo={memo}
            alt={tr("VietQR hoàn tiền cho thành viên")}
            downloadable
          />
        </>
      )}
    </div>
  );
}
