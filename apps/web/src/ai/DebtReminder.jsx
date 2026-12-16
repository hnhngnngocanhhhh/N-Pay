import { useState } from "react";
import { askAI } from "../client";
import { tr } from "../locale";
import { Button, Field, Notice, useApp, useTask } from "../ui";

export function DebtReminder({ debt }) {
  const { g, base } = useApp();
  const task = useTask();
  const [tone, setTone] = useState("friendly");
  const [message, setMessage] = useState(null);
  const [copied, setCopied] = useState(null);

  async function compose() {
    setCopied(null);
    const result = await askAI(g.id, "reminder", {
      tone,
      from: debt.from,
      amount: debt.amount,
    });
    setMessage(
      [
        g.name,
        result.message,
        new URL(base + "/debts", window.location.origin).href,
      ].join("\n"),
    );
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(message);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }
  return (
    <details>
      <summary>{tr("Soạn lời nhắc trả tiền")}</summary>
      <p className="ai-caption">
        {tr("Groq chỉ nhận giọng văn và ngôn ngữ. N-Pay điền số tiền từ sổ.")}
      </p>
      <div className="ai-actions">
        <select
          aria-label={tr("Giọng văn")}
          disabled={task.busy}
          value={tone}
          onChange={(e) => setTone(e.target.value)}
        >
          <option value="friendly">{tr("Thân mật")}</option>
          <option value="formal">{tr("Lịch sự")}</option>
          <option value="short">{tr("Ngắn gọn")}</option>
        </select>
        <Button
          type="button"
          secondary
          disabled={task.busy}
          onClick={() => task.run(compose)}
        >
          {tr(task.busy ? "Đang soạn…" : "Soạn với Groq")}
        </Button>
      </div>
      <Notice type="error">{task.error}</Notice>
      {message !== null && (
        <>
          <Field label={tr("Lời nhắc của bạn")}>
            <textarea
              rows={5}
              value={message}
              onChange={(e) => {
                setMessage(e.target.value);
                setCopied(null);
              }}
            />
          </Field>
          <Button
            type="button"
            disabled={!message.trim() || task.busy}
            onClick={copy}
          >
            {tr("Sao chép lời nhắc")}
          </Button>
          {copied != null && (
            <p role="status">
              {tr(
                copied
                  ? "Đã sao chép lời nhắc."
                  : "Chọn nội dung ở trên và sao chép để gửi cho nhóm.",
              )}
            </p>
          )}
        </>
      )}
    </details>
  );
}
