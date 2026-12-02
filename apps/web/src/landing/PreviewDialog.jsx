import { useEffect, useId, useRef } from "react";
import { tr } from "../locale";
import styles from "./Landing.module.css";

export function PreviewDialog({ title, onDismiss, children, wide = false }) {
  const ref = useRef(null);
  const titleId = useId();
  useEffect(() => {
    const dialog = ref.current;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      className={[styles.dialog, wide && styles.wide].filter(Boolean).join(" ")}
      onCancel={onDismiss}
      onClick={(event) => {
        if (event.target === event.currentTarget) onDismiss();
      }}
    >
      <div>
        <div className={styles.dialogHead}>
          <h2 id={titleId}>{title}</h2>
          <button type="button" onClick={onDismiss} className="btn secondary">
            {tr("Đóng")}
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}
