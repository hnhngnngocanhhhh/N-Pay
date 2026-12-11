import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Banks, QRPay, VietQRStatus } from "vietnam-qr-pay";
import { tr } from "./locale";
import { api, funds, time } from "./client";
import { Field, Form, Heading, Panel, Table, useApp, useTask } from "./ui";

const banks = Banks.filter(
  (bank) => bank.vietQRStatus === VietQRStatus.TRANSFER_SUPPORTED,
);
const bankLabel = (bank) => bank.shortName + " (" + bank.bin + ")";
const banksByBin = new Map(banks.map((bank) => [bank.bin, bank]));
export function BankOptions() {
  return Array.from(banksByBin.values(), (bank) => (
    <option key={bank.bin} value={bank.bin}>
      {bankLabel(bank)}
    </option>
  ));
}
export function transferBankName(bin) {
  return banksByBin.get(bin)?.shortName || bin;
}

export function BankNames() {
  return (
    <datalist id="bank-names">
      {banks.map((bank) => (
        <option key={bankLabel(bank)} value={bankLabel(bank)} />
      ))}
    </datalist>
  );
}

function transferCode(recipient, amount, bankMemo) {
  if (!/^\d{6,19}$/.test(recipient?.account)) return null;
  const name = recipient.bank?.trim().toLowerCase();
  if (!name) return null;
  const matches = banks.filter((bank) =>
    [bankLabel(bank), bank.bin, bank.code, bank.name, bank.shortName].some(
      (s) => s.toLowerCase() === name,
    ),
  );
  if (new Set(matches.map((bank) => bank.bin)).size !== 1) return null;
  return QRPay.initVietQR({
    bankBin: matches[0].bin,
    bankNumber: recipient.account,
    ...(amount && { amount: String(amount) }),
    ...(bankMemo && { purpose: bankMemo }),
  }).build();
}

export function DepositQR({ order }) {
  return (
    <TransferQR
      recipient={order.terms.recipient}
      amount={order.amount}
      memo={order.terms.bankMemo}
      alt={tr("VietQR của lệnh nạp này")}
    />
  );
}

export function TransferQR({
  recipient,
  amount,
  memo,
  alt,
  downloadable = false,
  accountOnly = false,
}) {
  const content =
    accountOnly || (Number.isSafeInteger(amount) && amount > 0 && memo)
      ? transferCode(recipient, amount, memo)
      : null;
  const [result, setResult] = useState(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let current = true;
    if (content)
      import("qrcode")
        .then(({ default: qr }) =>
          qr.toDataURL(content, { width: 216, margin: 4 }),
        )
        .then((url) => {
          if (current) setResult({ content, attempt, url });
        })
        .catch(() => {
          if (current) setResult({ content, attempt, url: null });
        });
    return () => {
      current = false;
    };
  }, [content, attempt]);
  if (!content)
    return (
      <p role="status">
        {tr(
          "Thông tin chuyển khoản chưa đủ để tạo VietQR. Hãy kiểm tra lại với người nhận.",
        )}
      </p>
    );
  if (result?.content !== content || result.attempt !== attempt)
    return <p role="status">{tr("Đang tạo VietQR…")}</p>;
  if (!result.url)
    return (
      <div>
        <p role="status">
          {tr(
            "Tạo ảnh VietQR thất bại. Bạn vẫn có thể nhập thông tin chuyển khoản bằng tay.",
          )}
        </p>
        <button type="button" onClick={() => setAttempt((n) => n + 1)}>
          {tr("Tạo lại VietQR")}
        </button>
      </div>
    );
  return (
    <figure className="deposit-qr">
      <img src={result.url} width="216" height="216" alt={alt} />
      <figcaption>
        {tr(
          "Quét bằng ứng dụng ngân hàng. Kiểm tra tên người nhận và số tiền trước khi chuyển.",
        )}
      </figcaption>
      {downloadable && (
        <a href={result.url} download="N-Pay-VietQR.png">
          {tr("Tải ảnh QR")}
        </a>
      )}
    </figure>
  );
}

export function StatementQueue({ orderNames }) {
  const { g, base } = useApp();
  if (!g.canReconcile)
    return (
      <Heading title={tr("Bạn chưa được cấp quyền đối soát cho nhóm này.")} />
    );
  const pending = g.orders.filter(
    (o) => o.status === "pending" && o.terms.currency === "VND",
  );
  return (
    <>
      <Heading title={tr("Đối soát sao kê")} sub={g.name} />
      <Panel title={tr("Lệnh chờ đối chiếu")} body={false}>
        <Table
          headers={[
            tr("Thời điểm"),
            tr("Lệnh"),
            tr("Người lập"),
            tr("Số tiền"),
            tr("Nội dung chuyển khoản"),
          ]}
          rows={pending.map((o) => [
            time(o.created_at),
            <Link to={base + "/orders/" + o.id}>{orderNames[o.kind]}</Link>,
            g.members[o.member].name,
            funds(o.amount, g),
            o.terms.bankMemo || o.id,
          ])}
          empty={tr("Đã đối soát hết các lệnh đang chờ.")}
        />
      </Panel>
    </>
  );
}

export function StatementForm({ order }) {
  const { g, reload } = useApp(),
    task = useTask();
  return (
    <details className="bank-statement">
      <summary>{tr("Đối chiếu với sao kê ngân hàng")}</summary>
      <Form
        task={task}
        cta={tr("Xác nhận giao dịch trên sao kê")}
        submit={async (d) => {
          await api(
            "/groups/" + g.id + "/orders/" + order.id + "/confirm-statement",
            {
              direction: d.direction,
              account: d.account.trim(),
              amount: Number(d.amount),
              memo: d.memo.trim(),
              reference: d.reference.trim(),
              checkedParties: d.checkedParties === "on",
            },
          );
          await reload();
        }}
      >
        <p>
          {tr(
            "Nhập thông tin từ giao dịch đã hạch toán trên sao kê của tài khoản giữ quỹ.",
          )}
        </p>
        <Field label={tr("Chiều giao dịch")}>
          <select name="direction" required defaultValue="">
            <option value="">{tr("Chọn chiều giao dịch")}</option>
            <option value="in">{tr("Tiền vào quỹ")}</option>
            <option value="out">{tr("Tiền ra khỏi quỹ")}</option>
          </select>
        </Field>
        <Field label={tr("Tài khoản quỹ trên sao kê")}>
          <input name="account" maxLength={40} required autoComplete="off" />
        </Field>
        <Field label={tr("Số tiền trên sao kê (VNĐ)")}>
          <input name="amount" type="number" min="1" step="1" required />
        </Field>
        <Field label={tr("Mã N-Pay trong nội dung chuyển khoản")}>
          <input name="memo" maxLength={160} required autoComplete="off" />
        </Field>
        <Field label={tr("Mã giao dịch của ngân hàng")}>
          <input name="reference" maxLength={160} required autoComplete="off" />
        </Field>
        <label className="inline-check">
          <input type="checkbox" name="checkedParties" required />
          {tr("Tôi đã đối chiếu bên gửi và bên nhận với chứng từ gốc.")}
        </label>
      </Form>
    </details>
  );
}
