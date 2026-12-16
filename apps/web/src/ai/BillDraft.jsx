import { useState } from "react";
import { askAI, funds } from "../client";
import { tr } from "../locale";
import { Button, Notice, Panel, useApp, useTask } from "../ui";
import { receiptPhoto } from "../trips/receipt";
import { PromptInput } from "./PromptInput";

export function BillDraft({ photo, apply }) {
  const { g, home } = useApp();
  const task = useTask();
  const [note, setNote] = useState("");
  const [draft, setDraft] = useState(null);
  if (!home.aiEnabled) return null;

  async function readImage(file) {
    setDraft(null);
    const image = file ? await receiptPhoto(file) : photo;
    const result = await askAI(g.id, "receipt", { photo: image.split(",")[1] });
    setDraft({ image, result });
  }
  async function parseText(text) {
    setDraft(null);
    const result = await askAI(g.id, "draft", { text });
    setDraft({ result });
  }
  const data = draft?.result;
  const calculated =
    data && data.items.reduce((n, item) => n + item.amount, data.adjustment);
  return (
    <Panel title={tr("Nhập nhanh với Groq")}>
      <p className="ai-caption">
        {tr(
          "Groq xử lý ảnh, lời ghi âm hoặc mô tả bạn gửi. Hãy che thông tin riêng trên ảnh.",
        )}
      </p>
      {!draft && (
        <>
          <PromptInput
            limit={2000}
            label={tr("Mô tả hóa đơn")}
            placeholder={tr("Hai tô phở 45k mỗi tô, trà đá 5k, giảm 10k")}
            action={tr("Tạo bản nháp")}
            busy={task.busy}
            onSend={(text) => task.run(() => parseText(text))}
            value={note}
            onChange={setNote}
          />
          <div className="ai-actions">
            <label className="btn secondary ai-file">
              {tr("Đọc ảnh bằng Groq")}
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                disabled={task.busy}
                onChange={(e) => {
                  const file = e.target.files[0];
                  e.target.value = "";
                  if (file) task.run(() => readImage(file));
                }}
              />
            </label>
            {photo && (
              <button
                type="button"
                className="text-button"
                disabled={task.busy}
                onClick={() => task.run(() => readImage())}
              >
                {tr("Đọc lại ảnh bên dưới")}
              </button>
            )}
          </div>
        </>
      )}
      {task.busy && (
        <small role="status">{tr("Groq đang tách món và giá…")}</small>
      )}
      <Notice type="error">{task.error}</Notice>
      {data && (
        <div className="ai-preview">
          {draft.image && (
            <img
              src={draft.image}
              alt={tr("Ảnh bản nháp")}
              className="receipt-photo"
            />
          )}
          <strong>{data.title || tr("Bản nháp")}</strong>
          {data.items.map((item, i) => (
            <div className="trip-line" key={i}>
              <span>
                {item.name}
                {item.units && " × " + item.units}
              </span>
              <strong>{funds(item.amount)}</strong>
            </div>
          ))}
          {data.adjustment !== 0 && (
            <div className="trip-line">
              {tr("Điều chỉnh chung")}
              <strong>{funds(data.adjustment)}</strong>
            </div>
          )}
          <div className="trip-line">
            {tr(
              data.estimated ? "Tổng tính từ các món" : "Tổng trên hóa đơn (₫)",
            )}
            <strong>{data.total == null ? "—" : funds(data.total)}</strong>
          </div>
          {calculated !== data.total && (
            <Notice>
              {tr(
                data.total == null
                  ? "Chưa đọc được tổng. Hãy nhập khi kiểm tra hóa đơn."
                  : "Tổng chưa khớp. Hãy kiểm tra các món và điều chỉnh.",
              )}
            </Notice>
          )}
          <small>
            {tr(
              draft.image
                ? "Áp dụng sẽ thay ảnh, các món, điều chỉnh và tổng tiền."
                : "Áp dụng sẽ thay các món, điều chỉnh và tổng tiền.",
            )}
          </small>
          <div className="ai-actions">
            <Button type="button" secondary onClick={() => setDraft(null)}>
              {tr("Bỏ bản nháp")}
            </Button>
            <Button
              type="button"
              onClick={() => {
                apply(draft.image ?? photo, data);
                setDraft(null);
              }}
            >
              {tr("Áp dụng vào hóa đơn")}
            </Button>
          </div>
        </div>
      )}
    </Panel>
  );
}
