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

export function BankNames() {
  return (
    <datalist id="bank-names">
      {banks.map((bank) => (
        <option key={bank.bin} value={bankLabel(bank)} />
      ))}
    </datalist>
  );
}

function depositCode(order) {
  const { recipient, bankMemo } = order.terms;
  if (!bankMemo || !/^\d{6,19}$/.test(recipient?.account)) return null;
  const name = recipient.bank.trim().toLowerCase();
  const matches = banks.filter((bank) =>
    [bankLabel(bank), bank.bin, bank.code, bank.name, bank.shortName].some(
      (s) => s.toLowerCase() === name,
    ),
  );
  if (matches.length !== 1) return null;
  return QRPay.initVietQR({
    bankBin: matches[0].bin,
    bankNumber: recipient.account,
    amount: String(order.amount),
    purpose: bankMemo,
  }).build();
}

export function DepositQR({ order }) {
  const content = depositCode(order);
  const [image, setImage] = useState(null);
  useEffect(() => {
    let current = true;
    setImage(null);
    if (content)
      import("qrcode")
        .then(({ default: qr }) =>
          qr.toDataURL(content, { width: 216, margin: 4 }),
        )
        .then((url) => {
          if (current) setImage({ content, url });
        })
        .catch(() => {});
    return () => {
      current = false;
    };
  }, [content]);
  if (!image || image.content !== content) return null;
  return (
    <figure className="deposit-qr">
      <img
        src={image.url}
        width="216"
        height="216"
        alt={tr("VietQR của lệnh nạp này")}
      />
      <figcaption>
        {tr(
          "Quét bằng ứng dụng ngân hàng. Kiểm tra tên người nhận và số tiền trước khi chuyển.",
        )}
      </figcaption>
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
