import { useState } from "react";
import { tr } from "../locale";
import { Button, Field, useApp } from "../ui";
import { totalClaimed } from "../../../../shared/trip-items.mjs";

export function BillReminder({ bill, missing }) {
  const { g, uid, base } = useApp();
  const [result, setResult] = useState(null);
  if (bill.status !== "choosing" || (uid !== bill.author && uid !== bill.payer))
    return null;
  const waiting = bill.people.filter((id) => !Object.hasOwn(bill.choices, id));
  const lines = [g.name + " · " + bill.title];
  if (waiting.length) {
    lines.push(
      tr("Người chưa chọn món") +
        ": " +
        waiting.map((id) => g.members[id].name).join(", ") +
        ".",
    );
  } else {
    if (!missing.length) return null;
    const remaining = missing.map((item) =>
      item.units
        ? item.name + " × " + (item.units - totalClaimed(bill, item.id))
        : item.name,
    );
    lines.push(tr("Phần còn thiếu") + ": " + remaining.join(", ") + ".");
  }
  lines.push(
    tr("Mở hóa đơn để xác nhận phần của bạn."),
    new URL(base + "/bills/" + bill.id, window.location.origin).href,
  );
  const message = lines.join("\n");
  async function copy() {
    try {
      await navigator.clipboard.writeText(message);
      setResult({ message, copied: true });
    } catch {
      setResult({ message, copied: false });
    }
  }
  return (
    <details>
      <summary>{tr("Nhắc chọn món")}</summary>
      <Field label={tr("Nội dung gửi nhóm")}>
        <textarea
          readOnly
          rows={5}
          value={message}
          onFocus={(event) => event.target.select()}
        />
      </Field>
      <Button secondary onClick={copy}>
        {tr("Sao chép lời nhắc")}
      </Button>
      {result?.message === message && (
        <p role="status">
          {tr(
            result.copied
              ? "Đã sao chép lời nhắc."
              : "Chọn nội dung ở trên và sao chép để gửi cho nhóm.",
          )}
        </p>
      )}
    </details>
  );
}
