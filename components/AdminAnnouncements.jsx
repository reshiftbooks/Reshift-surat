"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { useApp } from "@/lib/AppContext";
import { PlusIcon, CloseIcon } from "./Icons";

const TAGS = ["Festive Offer", "Promo Code", "Delivery Update", "New Stock"];

function fmtDateTime(iso) {
  if (!iso) return "";
  return new Date(iso).toLocaleString("en-IN", {
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });
}

function getScheduleState(item) {
  if (!item.active) return { label: "○ HIDDEN", bg: "rgba(148, 163, 184, 0.16)", color: "#94a3b8" };
  const now = Date.now();
  if (item.starts_at && new Date(item.starts_at).getTime() > now) {
    return { label: "🕒 SCHEDULED", bg: "#fef3c7", color: "#b45309" };
  }
  if (item.ends_at && new Date(item.ends_at).getTime() <= now) {
    return { label: "⌛ EXPIRED", bg: "#fee2e2", color: "#b91c1c" };
  }
  return { label: "● LIVE NOW", bg: "#dcfce7", color: "#15803d" };
}

export default function AdminAnnouncements() {
  const { pushToast } = useApp();
  const [list, setList] = useState(null);
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [message, setMessage] = useState("");
  const [tag, setTag] = useState("Festive Offer");
  const [showBanner, setShowBanner] = useState(true);
  const [startsAt, setStartsAt] = useState("");
  const [endsAt, setEndsAt] = useState("");
  const [busy, setBusy] = useState(false);

  const load = async () => {
    const { data } = await supabase
      .from("announcements")
      .select("*")
      .order("created_at", { ascending: false });
    setList(data || []);
  };

  useEffect(() => {
    load();
  }, []);

  const notifyAnnouncementsChanged = () => {
    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("reshift:announcements-updated"));
    }
  };

  const create = async (e) => {
    e.preventDefault();
    if (!title.trim() || !message.trim() || busy) return;
    if (startsAt && endsAt && new Date(endsAt) <= new Date(startsAt)) {
      pushToast("End date/time must be after Start date/time", "error");
      return;
    }
    setBusy(true);
    const { error } = await supabase.from("announcements").insert({
      title: title.trim(),
      message: message.trim(),
      tag,
      show_banner: showBanner,
      starts_at: startsAt ? new Date(startsAt).toISOString() : new Date().toISOString(),
      ends_at: endsAt ? new Date(endsAt).toISOString() : null,
      active: true,
    });
    setBusy(false);
    if (error) {
      pushToast(error.message, "error");
      return;
    }
    pushToast(
      startsAt ? "Announcement scheduled!" : "Published! Now LIVE for users 🔔",
      "success"
    );
    setTitle("");
    setMessage("");
    setStartsAt("");
    setEndsAt("");
    setOpen(false);
    await load();
    notifyAnnouncementsChanged();
  };

  const toggleActive = async (item) => {
    const next = !item.active;
    const isFuture = item.starts_at && new Date(item.starts_at).getTime() > Date.now();
    const patch = next && !isFuture
      ? { active: next, starts_at: new Date().toISOString() }
      : { active: next };

    const { error } = await supabase
      .from("announcements")
      .update(patch)
      .eq("id", item.id);
    if (!error) {
      setList((prev) => prev.map((x) => (x.id === item.id ? { ...x, ...patch } : x)));
      pushToast(next ? "Announcement enabled" : "Hidden from users", "success");
      notifyAnnouncementsChanged();
    }
  };

  const toggleBanner = async (item) => {
    const next = !item.show_banner;
    const isFuture = item.starts_at && new Date(item.starts_at).getTime() > Date.now();
    const patch = next && !isFuture
      ? { show_banner: next, starts_at: new Date().toISOString() }
      : { show_banner: next };

    const { error } = await supabase
      .from("announcements")
      .update(patch)
      .eq("id", item.id);
    if (!error) {
      setList((prev) => prev.map((x) => (x.id === item.id ? { ...x, ...patch } : x)));
      pushToast(next ? "Top Banner turned ON" : "Top Banner turned OFF", "success");
      notifyAnnouncementsChanged();
    }
  };

  const remove = async (item) => {
    const { error } = await supabase.from("announcements").delete().eq("id", item.id);
    if (!error) {
      setList((prev) => prev.filter((x) => x.id !== item.id));
      pushToast("Announcement deleted", "success");
      notifyAnnouncementsChanged();
    }
  };

  return (
    <div className="panel mt-20">
      <h3 className="panel-title">
        🔔 Announcements &amp; Festive Offers
        <button
          type="button"
          className="btn btn-emerald btn-sm"
          style={{ marginLeft: "auto" }}
          onClick={() => setOpen((v) => !v)}
        >
          <PlusIcon size={15} /> {open ? "Close" : "New Announcement"}
        </button>
      </h3>

      {open && (
        <form onSubmit={create} className="fade-in" style={{ borderTop: "1px solid var(--line)", paddingTop: 14, marginBottom: 14 }}>
          <div className="field">
            <label>Badge Tag</label>
            <div className="reason-chips">
              {TAGS.map((t) => (
                <button
                  type="button"
                  key={t}
                  className={`chip-btn ${tag === t ? "active" : ""}`}
                  onClick={() => setTag(t)}
                >
                  {t}
                </button>
              ))}
            </div>
          </div>

          <div className="field">
            <label htmlFor="ann-title">Headline</label>
            <input
              id="ann-title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Weekend Reading Offer — Flat ₹50 Off!"
              required
            />
          </div>

          <div className="field">
            <label htmlFor="ann-msg">Message</label>
            <textarea
              id="ann-msg"
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="e.g. Use coupon code READ50 at checkout on orders above ₹349."
              required
            />
          </div>

          <div className="field-row">
            <div className="field">
              <label htmlFor="ann-start">Start Date &amp; Time (Optional)</label>
              <input
                id="ann-start"
                type="datetime-local"
                value={startsAt}
                onChange={(e) => setStartsAt(e.target.value)}
              />
              <div className="hint">Leave empty to go live immediately</div>
            </div>
            <div className="field">
              <label htmlFor="ann-end">Auto-Expire Date &amp; Time (Optional)</label>
              <input
                id="ann-end"
                type="datetime-local"
                value={endsAt}
                onChange={(e) => setEndsAt(e.target.value)}
              />
              <div className="hint">Leave empty to stay live until you hide it</div>
            </div>
          </div>

          <label className="check-row" style={{ marginBottom: 12 }}>
            <input
              type="checkbox"
              checked={showBanner}
              onChange={(e) => setShowBanner(e.target.checked)}
            />
            <span>Also show as slim Top Banner (shows max 2 times per user)</span>
          </label>

          <button className="btn btn-emerald btn-block" disabled={busy}>
            {busy ? "Saving…" : startsAt ? "Schedule Announcement" : "Publish Now"}
          </button>
        </form>
      )}

      {list === null ? (
        <p className="muted">Loading…</p>
      ) : list.length === 0 ? (
        <div className="empty">
          <div className="empty-title">No announcements yet</div>
          <p>Post festive offers or updates here — schedule start/end times or publish instantly.</p>
        </div>
      ) : (
        list.map((a) => {
          const st = getScheduleState(a);
          return (
            <div key={a.id} className="coupon-item" style={{ flexWrap: "wrap", gap: 10 }}>
              <div style={{ flex: 1, minWidth: 220 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap", marginBottom: 4 }}>
                  <span
                    style={{
                      fontSize: 10.5,
                      fontWeight: 700,
                      padding: "2px 8px",
                      borderRadius: 999,
                      background: st.bg,
                      color: st.color,
                    }}
                  >
                    {st.label}
                  </span>
                  <span className="chip emerald" style={{ fontSize: 10.5 }}>{a.tag}</span>
                  {a.show_banner && (
                    <span className="chip" style={{ fontSize: 10.5 }}>Top Banner ON</span>
                  )}
                  <strong style={{ fontSize: 14 }}>{a.title}</strong>
                </div>
                <div className="meta-line">{a.message}</div>
                <div className="hint" style={{ marginTop: 4 }}>
                  Starts: {fmtDateTime(a.starts_at || a.created_at)}
                  {a.ends_at ? ` · Ends: ${fmtDateTime(a.ends_at)}` : " · No expiry"}
                </div>
              </div>

              <div className="coupon-actions" style={{ flexWrap: "wrap" }}>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => toggleBanner(a)}
                  title="Toggle Top Banner strip"
                >
                  {a.show_banner ? "Banner: ON" : "Banner: OFF"}
                </button>
                <button
                  type="button"
                  className={a.active ? "btn btn-ghost btn-sm" : "btn btn-emerald btn-sm"}
                  onClick={() => toggleActive(a)}
                >
                  {a.active ? "Hide" : "Make Live"}
                </button>
                <button type="button" className="mini-btn" onClick={() => remove(a)} aria-label="Delete">
                  <CloseIcon size={15} />
                </button>
              </div>
            </div>
          );
        })
      )}
    </div>
  );
}
