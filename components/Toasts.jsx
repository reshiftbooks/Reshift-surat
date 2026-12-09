"use client";

import { useApp } from "@/lib/AppContext";
import { CheckIcon, AlertIcon } from "./Icons";

export default function Toasts() {
  const { toasts } = useApp();
  if (!toasts.length) return null;
  return (
    <div className="toast-stack" role="status" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className={`toast toast-${t.type}`}>
          <span className="toast-icon">
            {t.type === "success" ? <CheckIcon size={15} /> : <AlertIcon size={15} />}
          </span>
          {t.message}
        </div>
      ))}
    </div>
  );
}
