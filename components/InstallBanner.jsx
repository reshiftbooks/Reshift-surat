"use client";

import { useEffect, useState } from "react";
import { DownloadIcon, CloseIcon } from "./Icons";

const NEVER_KEY = "reshift_install_never";
const COUNT_KEY = "reshift_install_count";

export default function InstallBanner() {
  const [visible, setVisible] = useState(false);
  const [deferred, setDeferred] = useState(null);

  useEffect(() => {
    if (typeof window === "undefined") return;

    const standalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      window.navigator.standalone === true;
    if (standalone) return;

    if (localStorage.getItem(NEVER_KEY) === "1") return;
    const shownCount = Number(localStorage.getItem(COUNT_KEY) || 0);
    if (shownCount >= 2) {
      localStorage.setItem(NEVER_KEY, "1");
      return;
    }

    const onBeforeInstall = (e) => {
      e.preventDefault();
      window.__reshiftInstallPrompt = e;
      setDeferred(e);
      if (localStorage.getItem(NEVER_KEY) !== "1") {
        localStorage.setItem(COUNT_KEY, String(shownCount + 1));
        setVisible(true);
      }
    };

    window.addEventListener("beforeinstallprompt", onBeforeInstall);
    return () => window.removeEventListener("beforeinstallprompt", onBeforeInstall);
  }, []);

  const closeOnce = () => {
    setVisible(false);
    const count = Number(localStorage.getItem(COUNT_KEY) || 0);
    if (count >= 2) localStorage.setItem(NEVER_KEY, "1");
  };

  const neverShowAgain = () => {
    localStorage.setItem(NEVER_KEY, "1");
    setVisible(false);
  };

  const installNow = async () => {
    const promptEvent = deferred || window.__reshiftInstallPrompt;
    if (!promptEvent) {
      neverShowAgain();
      return;
    }
    promptEvent.prompt();
    const res = await promptEvent.userChoice;
    if (res?.outcome === "accepted") {
      localStorage.setItem(NEVER_KEY, "1");
    }
    window.__reshiftInstallPrompt = null;
    setVisible(false);
  };

  if (!visible) return null;

  return (
    <div
      style={{
        position: "fixed",
        bottom: 74,
        left: "50%",
        transform: "translateX(-50%)",
        width: "calc(100% - 28px)",
        maxWidth: 440,
        background: "var(--surface, #ffffff)",
        border: "1px solid var(--line, #e5e7eb)",
        borderRadius: 14,
        padding: "12px 14px",
        boxShadow: "0 12px 32px rgba(0, 0, 0, 0.16)",
        zIndex: 90,
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
        <div
          style={{
            width: 38,
            height: 38,
            borderRadius: 10,
            background: "var(--emerald)",
            color: "#fff",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            flexShrink: 0,
          }}
        >
          <DownloadIcon size={18} />
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <strong style={{ fontSize: 13.5, display: "block" }}>Add ReShift to Home Screen</strong>
          <span className="muted" style={{ fontSize: 11.5 }}>
            1-tap access · Instant order &amp; wallet updates
          </span>
        </div>
        <button type="button" className="btn btn-emerald btn-sm" onClick={installNow}>
          Install
        </button>
        <button
          type="button"
          onClick={closeOnce}
          aria-label="Close"
          style={{
            background: "none",
            border: "none",
            color: "var(--ink-soft)",
            padding: 4,
            cursor: "pointer",
          }}
        >
          <CloseIcon size={16} />
        </button>
      </div>
      <div style={{ marginTop: 6, textAlign: "right" }}>
        <button
          type="button"
          onClick={neverShowAgain}
          style={{
            background: "none",
            border: "none",
            padding: 0,
            fontSize: 11,
            color: "var(--ink-soft)",
            textDecoration: "underline",
            cursor: "pointer",
          }}
        >
          Don&apos;t show again
        </button>
      </div>
    </div>
  );
}
