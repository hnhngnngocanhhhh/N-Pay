import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "./client";
import { tr } from "./locale";
import { Button, Feedback, Field, Form, Panel, useApp, useTask } from "./ui";

export const displayCode = (code) => code.match(/.{1,3}/g)?.join(" ") || "";
export function normalizeFundCode(value) {
  const code = typeof value === "string" ? value.replace(/[ -]/g, "") : "";
  return /^\d{9}$/.test(code) ? code : "";
}

export function JoinFund({ initialCode = "", trip = false }) {
  const { refresh } = useApp();
  const nav = useNavigate(),
    task = useTask();
  const seed = normalizeFundCode(initialCode);
  const [input, setInput] = useState(() => displayCode(seed)),
    [preview, setPreview] = useState(null);
  const [loadingCode, setLoadingCode] = useState(Boolean(seed));
  const code = normalizeFundCode(input);
  const setError = task.setError;
  useEffect(() => {
    if (!seed) return;
    let current = true;
    api("/fund-codes/preview", { code: seed })
      .then((result) => {
        if (current) setPreview(result);
      })
      .catch((error) => {
        if (current) setError(error.message);
      })
      .finally(() => {
        if (current) setLoadingCode(false);
      });
    return () => {
      current = false;
    };
  }, [seed, setError]);
  return (
    <Panel title={tr(trip ? "Tham gia chuyến đi" : "Tham gia quỹ")}>
      {loadingCode ? (
        <p role="status">{tr("Đang kiểm tra mã…")}</p>
      ) : preview ? (
        <div>
          <p className="fund-code-caption">
            {tr(
              preview.mode === "trip"
                ? "Chuyến đi ứng với mã "
                : "Quỹ ứng với mã ",
            )}
            {displayCode(code)}
          </p>
          <h3 className="fund-match">{preview.name}</h3>
          <p>
            {preview.mode === "trip"
              ? tr("Chia chi phí theo món")
              : preview.currency === "VND"
                ? tr("Quỹ VNĐ")
                : tr("Quỹ Solana Devnet")}
          </p>
          <p className="fund-code-caption">
            {preview.joined
              ? tr("Bạn đã là thành viên.")
              : tr(
                  preview.mode === "trip"
                    ? "Tham gia để chụp bill và chọn món."
                    : "Bạn sẽ tham gia với số dư ban đầu bằng 0.",
                )}
          </p>
          <Feedback task={task} />
          <div className="actions">
            <button
              className="text-button"
              disabled={task.busy}
              onClick={() => {
                setPreview(null);
                task.setError("");
              }}
            >
              {tr("Nhập mã khác")}
            </button>
            <Button
              disabled={task.busy}
              onClick={() =>
                task.run(async () => {
                  const result = await api("/fund-codes/join", {
                    code,
                    group: preview.group,
                  });
                  await refresh().catch(() => {});
                  nav("/g/" + result.group);
                })
              }
            >
              {preview.joined
                ? tr(preview.mode === "trip" ? "Mở chuyến đi" : "Mở quỹ")
                : tr("Xác nhận tham gia")}
            </Button>
          </div>
        </div>
      ) : (
        <Form
          task={task}
          cta={tr("Kiểm tra mã")}
          submit={async () => {
            if (!code) throw Error(tr("Mã tham gia gồm 9 chữ số."));
            setPreview(await api("/fund-codes/preview", { code }));
          }}
        >
          <Field
            label={tr(trip ? "Mã chuyến đi" : "Mã quỹ")}
            hint={tr("Nhập 9 chữ số do điều phối viên chia sẻ.")}
          >
            <input
              className="room-input"
              type="text"
              inputMode="numeric"
              autoComplete="off"
              required
              value={input}
              placeholder="000 000 000"
              maxLength={16}
              onChange={(e) => {
                setInput(e.target.value);
                task.setError("");
              }}
            />
          </Field>
        </Form>
      )}
    </Panel>
  );
}

export function ManageFundCode() {
  const { g } = useApp();
  const [message, setMessage] = useState("");
  const code = g.fundCode;
  if (!code) return null;
  return (
    <Panel title={tr("Mã tham gia quỹ")}>
      <p className="fund-code-caption">
        {tr("Người có mã có thể đăng nhập và tham gia quỹ này.")}
      </p>
      <div className="code-strip">
        <output aria-label={tr("Mã quỹ hiện tại")}>{displayCode(code)}</output>
        <Button
          secondary
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(code);
              setMessage(tr("Đã sao chép mã quỹ."));
            } catch {
              setMessage(tr("Chọn dãy số bên cạnh để sao chép."));
            }
          }}
        >
          {tr("Sao chép mã")}
        </Button>
      </div>
      {message && <p role="status">{message}</p>}
      <RotateCode />
    </Panel>
  );
}

export function RotateCode() {
  const { g, cmd } = useApp();
  const code = g.fundCode;
  const task = useTask();
  const [confirmCode, setConfirmCode] = useState(null);
  const [issued, setIssued] = useState(false);
  return (
    <>
      {confirmCode === code ? (
        <>
          <p>
            {tr("Đổi mã ngay? Người nhận mã cũ sẽ cần mã mới để tham gia.")}
          </p>
          <div className="actions">
            <Button
              secondary
              disabled={task.busy}
              onClick={() => setConfirmCode(null)}
            >
              {tr("Giữ mã hiện tại")}
            </Button>
            <Button
              disabled={task.busy}
              onClick={() =>
                task.run(async () => {
                  await cmd("group.rotate-code", { code });
                  setConfirmCode(null);
                  setIssued(true);
                })
              }
            >
              {tr("Xác nhận đổi mã")}
            </Button>
          </div>
        </>
      ) : (
        <button
          className="text-button"
          onClick={() => {
            setConfirmCode(code);
            setIssued(false);
          }}
        >
          {tr(g.trip ? "Đổi mã chuyến đi" : "Đổi mã quỹ")}
        </button>
      )}
      {issued && (
        <p role="status">
          {tr(g.trip ? "Đã cấp mã chuyến đi mới." : "Đã cấp mã quỹ mới.")}
        </p>
      )}
      <Feedback task={task} />
    </>
  );
}
