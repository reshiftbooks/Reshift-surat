"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { CloseIcon } from "./Icons";

export default function AnnouncementsDrawer({ open, onClose, onUnreadChange }) {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    const { data } = await supabase
      .from("announcements")
      .select("*")
      .eq("active", true)
      .order("created_at", { ascending: false });
    const list = data || [];
    setItems(list);
    setLoading(false);

    if (list.length > 0) {
      const seenId = localStorage.getItem("reshift_last_seen_ann");
      onUnreadChange?.(seenId !== list[0].id);
    } else {
      onUnreadChange?.(false);
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (open && items.length > 0) {
      localStorage.setItem("reshift_last_seen_ann", items[0].id);
      onUnreadChange?.(false);
    }
  }, [open, items, onUnreadChange]);

  if (!open) return null;

  return (
    <div
      className="overlay open"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Offers and updates"
      style={{ display: "flex", justifyContent: "flex-end", alignItems: "stretch", padding: 0 }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: "100%",
          maxWidth: 400,
          height: "100%",
          background: "var(--surface, #ffffff)",
          color: "var(--ink, #111827)",
          boxShadow: "-8px 0 32px rgba(0, 0, 0, 0.18)",
          display: "flex",
          flexDirection: "column",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "16px 18px",
            borderBottom: "1px solid var(--line, #e5e7eb)",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <span style={{ fontSize: 18 }}>🔔</span>
            <strong style={{ fontSize: 16 }}>Offers &amp; Updates</strong>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close updates"
            style={{
              width: 34,
              height: 34,
              borderRadius: "50%",
              border: "1px solid var(--line, #e5e7eb)",
              background: "var(--bg, #f9fafb)",
              color: "var(--ink, #111827)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              cursor: "pointer",
            }}
          >
            <CloseIcon size={16} />
          </button>
        </div>

        <div style={{ flex: 1, overflowY: "auto", padding: "14px 18px" }}>
          {loading ? (
            <p className="muted">Loading updates…</p>
          ) : items.length === 0 ? (
            <div className="empty" style={{ padding: "44px 16px" }}>
              <div style={{ fontSize: 28, marginBottom: 8 }}>✨</div>
              <div className="empty-title">No new announcements</div>
              <p>Festive offers, discount codes, and Surat delivery updates appear here.</p>
            </div>
          ) : (
            items.map((a) => (
              <div
                key={a.id}
                style={{
                  padding: "14px",
                  borderRadius: 12,
                  border: "1px solid var(--line, #e5e7eb)",
                  background: "var(--bg, #f9fafb)",
                  marginBottom: 12,
                }}
              >
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, marginBottom: 6 }}>
                  <span className="chip emerald" style={{ fontSize: 10.5 }}>{a.tag || "Update"}</span>
                  <span className="muted" style={{ fontSize: 11 }}>
                    {new Date(a.created_at).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}
                  </span>
                </div>
                <div style={{ fontWeight: 700, fontSize: 14.5, marginBottom: 4 }}>{a.title}</div>
                <div style={{ fontSize: 13, lineHeight: 1.45, color: "var(--ink-soft)" }}>{a.message}</div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
