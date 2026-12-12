"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { useApp } from "@/lib/AppContext";
import { PlusIcon, CloseIcon, CheckIcon } from "./Icons";

const TAGS = ["Festive Offer", "Promo Code", "Delivery Update", "New Stock"];

export default function AdminAnnouncements() {
  const { pushToast } = useApp();
  const [list, setList] = useState(null);
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [message, setMessage] = useState("");
  const [tag, setTag] = useState("Festive Offer");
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

  const create = async (e) => {
    e.preventDefault();
    if (!title.trim() || !message.trim() || busy) return;
    setBusy(true);
    const { error } = await supabase.from("announcements").insert({
      title: title.trim(),
      message: message.trim(),
      tag,
      active: true,
    });
    setBusy(false);
    if (error) {
      pushToast(error.message, "error");
      return;
    }
    pushToast("Announcement published to all users 🔔", "success");
    setTitle("");
    setMessage("");
    setOpen(false);
    load();
  };

  const toggle = async (item) => {
    const { error } = await supabase
      .from("announcements")
      .update({ active: !item.active })
      .eq("id", item.id);
    if (!error) {
      setList((prev) => prev.map((x) => (x.id === item.id ? { ...x, active: !item.active } : x)));
      pushToast(item.active ? "Hidden from users" : "Live for users", "success");
    }
  };

  const remove = async (item) => {
    const { error } = await supabase.from("announcements").delete().eq("id", item.id);
    if (!error) {
      setList((prev) => prev.filter((x) => x.id !== item.id));
      pushToast("Announcement deleted", "success");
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
              placeholder="e.g. Navratri Reading Fest — Flat ₹50 Off!"
              required
            />
          </div>
          <div className="field">
            <label htmlFor="ann-msg">Message</label>
            <textarea
              id="ann-msg"
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="e.g. Use code NAVRATRI50 on orders above ₹399. Free delivery across Surat!"
              required
            />
          </div>
          <button className="btn btn-emerald btn-block" disabled={busy}>
            {busy ? "Publishing…" : "Publish Announcement"}
          </button>
        </form>
      )}

      {list === null ? (
        <p className="muted">Loading…</p>
      ) : list.length === 0 ? (
        <div className="empty">
          <div className="empty-title">No announcements yet</div>
          <p>Post festive offers or delivery updates here — users will see a red dot on their Bell icon.</p>
        </div>
      ) : (
        list.map((a) => (
          <div key={a.id} className="coupon-item" style={{ flexWrap: "wrap", gap: 10 }}>
            <div style={{ flex: 1, minWidth: 200 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 4 }}>
                <span className="chip emerald" style={{ fontSize: 10.5 }}>{a.tag}</span>
                <strong style={{ fontSize: 14 }}>{a.title}</strong>
              </div>
              <div className="meta-line">{a.message}</div>
            </div>
            <div className="coupon-actions">
              <button
                type="button"
                className={`chip-btn ${a.active ? "active done" : ""}`}
                onClick={() => toggle(a)}
              >
                {a.active ? <><CheckIcon size={12} /> Live</> : "Hidden"}
              </button>
              <button type="button" className="mini-btn" onClick={() => remove(a)} aria-label="Delete">
                <CloseIcon size={15} />
              </button>
            </div>
          </div>
        ))
      )}
    </div>
  );
}
