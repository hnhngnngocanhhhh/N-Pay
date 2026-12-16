import { useEffect, useRef, useState } from "react";
import { askAI } from "../client";
import { tr } from "../locale";
import { Button, Notice, useApp, useTask } from "../ui";
import "./ai.css";

export function PromptInput({
  label,
  placeholder,
  action,
  limit,
  busy,
  onSend,
  onChange,
  value,
}) {
  const { g } = useApp();
  const voice = useTask();
  const [recording, setRecording] = useState(false);
  const [clip, setClip] = useState(null);
  const recorder = useRef(null);
  const mounted = useRef(false);
  const format =
    window.MediaRecorder?.isTypeSupported &&
    navigator.mediaDevices?.getUserMedia &&
    ["audio/webm", "audio/mp4", "audio/ogg"].find((type) =>
      MediaRecorder.isTypeSupported(type),
    );
  const locked = busy || voice.busy || recording || !!clip;

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      recorder.current?.stop();
    };
  }, []);
  useEffect(
    () => () => {
      if (clip) URL.revokeObjectURL(clip.url);
    },
    [clip],
  );

  async function start() {
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!mounted.current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      const capture = new MediaRecorder(stream, {
        mimeType: format,
        audioBitsPerSecond: 64000,
      });
      const chunks = [];
      capture.ondataavailable = (event) => chunks.push(event.data);
      capture.start();
      const stop = () => {
        if (capture.state !== "inactive") capture.stop();
        stream.getTracks().forEach((track) => track.stop());
      };
      const timer = setTimeout(stop, 60000);
      recorder.current = { stop };
      setRecording(true);
      capture.onstop = () => {
        clearTimeout(timer);
        stream.getTracks().forEach((track) => track.stop());
        recorder.current = null;
        if (!mounted.current) return;
        setRecording(false);
        const blob = new Blob(chunks, { type: format });
        if (!blob.size || blob.size > 2 * 1024 * 1024) {
          voice.setError(tr("Bản ghi âm không hợp lệ."));
          return;
        }
        setClip({ blob, url: URL.createObjectURL(blob) });
      };
    } catch {
      stream?.getTracks().forEach((track) => track.stop());
      throw Error(tr("Hãy cho phép dùng micrô hoặc nhập nội dung."));
    }
  }

  async function transcribe() {
    const result = await askAI(g.id, "voice", clip.blob);
    const next = [value.trim(), result.text].filter(Boolean).join(" ");
    if (next.length > limit)
      throw Error(tr("Nội dung quá dài. Hãy ghi âm ngắn hơn."));
    onChange(next);
    setClip(null);
  }
  function send() {
    if (!locked && value.trim()) onSend(value.trim());
  }
  return (
    <div className="ai-input">
      <textarea
        rows={2}
        aria-label={label}
        maxLength={limit}
        value={value}
        placeholder={placeholder}
        disabled={locked}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            send();
          }
        }}
      />
      {clip && <audio controls src={clip.url} aria-label={tr("Nghe lại")} />}
      <div className="ai-actions">
        {clip ? (
          <>
            <Button
              type="button"
              secondary
              disabled={voice.busy}
              onClick={() => {
                setClip(null);
                voice.setError("");
              }}
            >
              {tr("Bỏ bản ghi")}
            </Button>
            <Button
              type="button"
              disabled={voice.busy}
              onClick={() => voice.run(transcribe)}
            >
              {tr(voice.busy ? "Đang chép lời…" : "Gửi Groq chép lời")}
            </Button>
          </>
        ) : recording ? (
          <>
            <span role="status">{tr("Đang ghi âm · tối đa 60 giây")}</span>
            <Button
              type="button"
              danger
              onClick={() => recorder.current.stop()}
            >
              {tr("Dừng ghi")}
            </Button>
          </>
        ) : (
          <>
            {format && (
              <button
                type="button"
                className="text-button ai-record"
                disabled={locked}
                onClick={() => voice.run(start)}
              >
                {tr(voice.busy ? "Đang mở micrô…" : "Ghi âm")}
              </button>
            )}
            <Button
              type="button"
              disabled={locked || !value.trim()}
              onClick={send}
            >
              {busy ? tr("Đang xử lý…") : action}
            </Button>
          </>
        )}
      </div>
      <Notice type="error">{voice.error}</Notice>
    </div>
  );
}
