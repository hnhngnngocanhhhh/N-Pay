import { useState } from "react";
import { displayCode, RotateCode } from "../fund-code";
import { tr } from "../locale";
import { Button, Field, Form, Notice, useApp, useTask } from "../ui";

export function TripTools() {
  const { g, uid, cmd } = useApp();
  const task = useTask();
  const [copiedLink, setCopiedLink] = useState(null);
  const [editing, setEditing] = useState(false);
  const [original, setOriginal] = useState(g.name);
  const [note, setNote] = useState("");
  const link = new URL("/join?code=" + g.fundCode, window.location.origin).href;
  const copied = copiedLink === link;
  return (
    <div className="trip-tools">
      {g.fundCode && !g.trip.closed && (
        <>
          <div className="trip-code">
            {tr("Mã chuyến đi")} <strong>{displayCode(g.fundCode)}</strong>
          </div>
          <Field
            label={tr("Liên kết tham gia")}
            hint={tr(
              "Gửi liên kết cho bạn bè. Người nhận đăng nhập rồi xác nhận tham gia.",
            )}
          >
            <input
              type="text"
              readOnly
              value={link}
              onFocus={(e) => e.target.select()}
            />
          </Field>
          <Button
            secondary
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(link);
                setCopiedLink(link);
                setNote("");
              } catch {
                setCopiedLink(null);
                setNote(tr("Chọn liên kết bên trên để sao chép."));
              }
            }}
          >
            {tr(copied ? "Đã sao chép liên kết" : "Sao chép liên kết")}
          </Button>
          {copied && (
            <p role="status" className="muted">
              {tr("Liên kết đã sẵn sàng để gửi cho bạn bè.")}
            </p>
          )}
          {g.owner === uid && <RotateCode />}
        </>
      )}
      {g.owner === uid &&
        (editing ? (
          <Form
            task={task}
            cta={tr("Lưu tên chuyến đi")}
            submit={async ({ name }) => {
              await cmd("trip.rename", { name, previous: original });
              setEditing(false);
              setNote(tr("Đã lưu tên chuyến đi."));
            }}
          >
            <Field label={tr("Tên chuyến đi")}>
              <input
                name="name"
                maxLength={90}
                defaultValue={original}
                required
              />
            </Field>
            <button
              type="button"
              className="text-button"
              onClick={() => setEditing(false)}
            >
              {tr("Hủy chỉnh sửa")}
            </button>
          </Form>
        ) : (
          <button
            type="button"
            className="text-button"
            onClick={() => {
              setOriginal(g.name);
              setEditing(true);
              setNote("");
              task.setError("");
            }}
          >
            {tr("Đổi tên chuyến đi")}
          </button>
        ))}
      {note && <Notice>{note}</Notice>}
    </div>
  );
}
