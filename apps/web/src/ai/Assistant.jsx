import { useRef, useState } from "react";
import { Link } from "react-router-dom";
import { askAI, funds } from "../client";
import { tr } from "../locale";
import { Button, Heading, Notice, Panel, useApp, useTask } from "../ui";
import { PromptInput } from "./PromptInput";
import { Spending } from "./Spending";

function Conversation() {
  const { home, g, base } = useApp();
  const task = useTask();
  const [question, setQuestion] = useState("");
  const [turns, setTurns] = useState([]);
  const log = useRef(null);
  const examples = (
    g.trip
      ? [
          "Tóm tắt chi tiêu của nhóm",
          "Tôi còn nợ ai?",
          "Ngân sách của tôi còn bao nhiêu?",
          "Hóa đơn nào còn chờ tôi?",
        ]
      : [
          "Tôi còn dùng được bao nhiêu?",
          "Khoản nào đang giữ tiền của tôi?",
          "Tôi có khoản vay nào chưa trả?",
        ]
  ).map(tr);

  function ask(text) {
    task.run(async () => {
      const history = turns
        .filter((turn) => turn.revision === g.revision)
        .slice(-3)
        .map((turn) => turn.question);
      setQuestion(text);
      const result = await askAI(g.id, "ask", { text, history });
      setTurns((current) => [
        ...current.slice(-11),
        { ...result, question: text },
      ]);
      setQuestion("");
      requestAnimationFrame(() => {
        if (log.current) log.current.scrollTop = log.current.scrollHeight;
      });
    });
  }

  return (
    <Panel
      title={tr("Hỏi về sổ chi tiêu")}
      tools={
        turns.length > 0 && (
          <button
            className="text-button"
            disabled={task.busy}
            onClick={() => setTurns([])}
          >
            {tr("Xóa trò chuyện")}
          </button>
        )
      }
    >
      {turns.length > 0 && (
        <div
          className="ai-log"
          ref={log}
          role="log"
          aria-label={tr("Trò chuyện với Groq")}
        >
          {turns.map((turn, index) => (
            <article key={index}>
              <div className="ai-question">{turn.question}</div>
              <p>{turn.answer}</p>
              {turn.revision !== g.revision ? (
                <small>{tr("Sổ đã thay đổi. Hãy hỏi lại để cập nhật.")}</small>
              ) : (
                turn.sources.length > 0 && (
                  <div className="ai-sources">
                    {turn.sources.map((row, i) => (
                      <Link key={i} to={base + row.path}>
                        <span>{row.title}</span>
                        <strong>
                          {row.unit === "VND" ? funds(row.value) : row.value} →
                        </strong>
                      </Link>
                    ))}
                  </div>
                )
              )}
            </article>
          ))}
        </div>
      )}
      {home.aiEnabled ? (
        <>
          <div className="ai-prompts">
            {examples.map((text) => (
              <button
                key={text}
                type="button"
                disabled={task.busy}
                onClick={() => setQuestion(text)}
              >
                {text}
              </button>
            ))}
          </div>
          <PromptInput
            label={tr("Câu hỏi của bạn")}
            placeholder={tr("Nhập câu hỏi về số liệu trong sổ…")}
            value={question}
            onChange={setQuestion}
            onSend={ask}
            busy={task.busy}
            limit={800}
            action={tr("Hỏi Groq")}
          />
          <Notice type="error">{task.error}</Notice>
          <p className="ai-caption">
            {tr(
              "Groq nhận câu hỏi, tên hiển thị và số liệu liên quan trong nhóm. Mở từng nguồn để kiểm tra câu trả lời.",
            )}
          </p>
        </>
      ) : (
        <Notice>
          <div>
            <strong>{tr("Máy chủ chưa cấu hình Groq.")}</strong>
            <p>
              {tr(
                "Đặt GROQ_API_KEY trong apps/api/.env, chạy npm run migrate rồi khởi động lại API.",
              )}
            </p>
          </div>
        </Notice>
      )}
    </Panel>
  );
}

export default function Assistant() {
  const { g, base } = useApp();
  return (
    <>
      <Heading title={tr("Trợ lý AI")} sub={g.name}>
        <div className="ai-actions">
          <Button secondary to={base}>
            {tr("Quay lại")}
          </Button>
          {g.trip && !g.trip.closed && (
            <Button to={base + "/bills/new"}>{tr("Thêm hóa đơn")}</Button>
          )}
        </div>
      </Heading>
      <div className={g.trip ? "trip-columns" : "narrow"}>
        <Conversation />
        {g.trip && <Spending />}
      </div>
    </>
  );
}
