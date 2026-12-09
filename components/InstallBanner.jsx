"use client";

import { useEffect, useState } from "react";
import { CloseIcon, DownloadIcon } from "./Icons";

const DISMISS_KEY = "reshift_install_dismissed";

export default function InstallBanner() {
  const [deferred, setDeferred] = useState(null); // beforeinstallprompt event
  const [visible, setVisible] = useState(false);
  const [isStandalone, setIsStandalone] = useState(false);

  useEffect(() => {
    const standalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      window.navigator.standalone === true;
    setIsStandalone(standalone);
    if (standalone) return;

    // Show only on mobile-ish devices, and only if not dismissed recently.
    const dismissed = localStorage.getItem(DISMISS_KEY);
    const isMobile = window.matchMedia("(max-width: 820px)").matches;
    if (isMobile && !dismissed) setVisible(true);

    const onPrompt = (e) => {
      e.preventDefault();
      setDeferred(e);
      setVisible(true);
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    return () => window.removeEventListener("beforeinstallprompt", onPrompt);
  }, []);

  if (!visible || isStandalone) return null;

  const dismiss = () => {
    setVisible(false);
    localStorage.setItem(DISMISS_KEY, "1");
  };

  const install = async () => {
    if (deferred) {
      deferred.prompt();
      const choice = await deferred.userChoice;
      if (choice.outcome === "accepted") dismiss();
      setDeferred(null);
    } else {
      // No native prompt (iOS Safari etc.) — guide the user.
      alert(
        "To install ReShift: open your browser menu and choose \"Add to Home Screen\"."
      );
      dismiss();
    }
  };

  return (
    <div className="install-banner fade-in" role="region" aria-label="Install ReShift app">
      <span className="install-ic"><DownloadIcon size={18} /></span>
      <div className="install-txt">
        <strong>Install ReShift</strong>
        <span>Add it to your home screen — faster, works offline.</span>
      </div>
      <button className="btn btn-emerald btn-sm" onClick={install}>
        Install App
      </button>
      <button className="install-x" onClick={dismiss} aria-label="Dismiss install prompt">
        <CloseIcon size={15} />
      </button>
    </div>
  );
}
