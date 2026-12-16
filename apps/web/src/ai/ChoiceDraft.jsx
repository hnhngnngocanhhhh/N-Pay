import { useState } from "react";
import { askAI } from "../client";
import { tr } from "../locale";
import { Button, Notice, useApp, useTask } from "../ui";
import { PromptInput } from "./PromptInput";
import { totalClaimed } from "../../../../shared/trip-items.mjs";

export function ChoiceDraft({ bill, apply }) {
  const { g, uid, home } = useApp();
  const task = useTask();
  const [text, setText] = useState("");
  const [open, setOpen] = useState(false);
  const [result, setResult] = useState(null);
  if (!home.aiEnabled) return null;
  const selected = bill.items.filter((item) =>
    result?.choices.includes(item.id),
  );
  const stale = selected.some(
    (item) =>
      item.units &&
      result.counts[item.id] + totalClaimed(bill, item.id, uid) > item.units,
  );
  return (
    <details
      className="ai-choices"
      onToggle={(event) => {
        setOpen(event.currentTarget.open);
        if (!event.currentTarget.open) setResult(null);
      }}
    >
      <summary>{tr("Chọn món bằng lời với Groq")}</summary>
      <p className="ai-caption">
        {tr("Groq đối chiếu mô tả bạn gửi với tên món và số suất còn lại.")}
      </p>
      {open && (
        <PromptInput
          label={tr("Món bạn đã dùng")}
          placeholder={tr("Mình ăn một phần cơm và uống hai ly trà")}
          limit={500}
          value={text}
          onChange={(value) => {
            setText(value);
            setResult(null);
          }}
          busy={task.busy}
          action={tr("Tìm món")}
          onSend={(note) =>
            task.run(async () => {
              setResult(null);
              setResult(
                await askAI(g.id, "choices", {
                  bill: bill.id,
                  revision: bill.revision || 1,
                  text: note,
                }),
              );
            })
          }
        />
      )}
      <Notice type="error">{task.error}</Notice>
      {result && (
        <>
          <p>
            {selected
              .map(
                (item) =>
                  item.name +
                  (item.units ? " × " + result.counts[item.id] : ""),
              )
              .join(" · ")}
          </p>
          {stale ? (
            <Notice>
              {tr(
                "Số suất còn lại đã thay đổi. Kiểm tra lại số suất bạn chọn.",
              )}
            </Notice>
          ) : (
            <Button
              type="button"
              secondary
              onClick={(event) => {
                apply(result);
                event.currentTarget.closest("details").open = false;
              }}
            >
              {tr("Thay lựa chọn hiện tại")}
            </Button>
          )}
        </>
      )}
    </details>
  );
}
