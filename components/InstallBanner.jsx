"use client";

import { useEffect, useState } from "react";
import { CloseIcon, DownloadIcon } from "./Icons";

const COUNT_KEY = "reshift_install_shown_count";
const NEVER_KEY = "reshift_install_never";
const SESSION_KEY = "reshift_install_session_closed";

export default function InstallBanner() {
  const [deferred, setDeferred] = useState(null);
  const [visible, setVisible] = useState(false);
  const [isStandalone, setIsStandalone] = useState(false);

  useEffect(() => {
    const standalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      window.navigator.standalone === true;
    setIsStandalone(standalone);
    if (standalone) return;

    const never = localStorage.getItem(NEVER_KEY) === "1";
    const sessionClosed = sessionStorage.getItem(SESSION_KEY) === "1";
    const shownCount = Number(localStorage.getItem(COUNT_KEY) || 0);

    const openOnce = (e = null) => {
      if (e) {
        e.preventDefault();
        setDeferred(e);
        window.__reshiftInstallPrompt = e;
      }
      if (never || sessionClosed || shownCount >= 2) return;
      localStorage.setItem(COUNT_KEY, String(shownCount + 1));
      setVisible(true);
    };

    const isMobile = window.matchMedia("(max-width: 820px)").matches;
    if (isMobile) openOnce();

    window.addEventListener("beforeinstallprompt", openOnce);
    return () => window.removeEventListener("beforeinstallprompt", openOnce);
  }, []);

  if (!visible || isStandalone) return null;

  const closeForNow = () => {
    setVisible(false);
    sessionStorage.setItem(SESSION_KEY, "1");
  };

  const dontShowAgain = () => {
    setVisible(false);
    localStorage.setItem(NEVER_KEY, "1");
  };

  const install = async () => {
    const promptEvent = deferred || window.__reshiftInstallPrompt;
    if (promptEvent) {
      promptEvent.prompt();
      const choice = await promptEvent.userChoice;
      if (choice.outcome === "accepted") dontShowAgain();
      setDeferred(null);
    } else {
      alert(
        "To install ReShift: tap your browser menu (⋮ or Share) and choose \"Add to Home Screen\"."
      );
      closeForNow();
    }
  };

  return (
    <div className="install-banner fade-in" role="region" aria-label="Install ReShift app">
      <span className="install-ic"><DownloadIcon size={18} /></span>
      <div className="install-txt">
        <strong>Install ReShift</strong>
        <span>
          Add to home screen ·{" "}
          <button
            type="button"
            onClick={dontShowAgain}
            style={{
              background: "none",
              border: "none",
              padding: 0,
              color: "inherit",
              textDecoration: "underline",
              cursor: "pointer",
              fontSize: "inherit",
            }}
          >
            Don&apos;t show again
          </button>
        </span>
      </div>
      <button className="btn btn-emerald btn-sm" onClick={install}>
        Install App
      </button>
      <button className="install-x" onClick={closeForNow} aria-label="Close for now">
        <CloseIcon size={15} />
      </button>
    </div>
  );
}
