"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { useApp } from "@/lib/AppContext";
import {
  buildBooksApprovedMessage,
  buildOrderConfirmedMessage,
  formatOrderCode,
  parseSrNote,
} from "@/lib/notifications";
import { CloseIcon } from "./Icons";

const LAST_SEEN_BELL_KEY = "reshift_last_seen_bell_at";
const LAST_SEEN_ANN_KEY = "reshift_last_seen_ann";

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

export default function AnnouncementsDrawer({ open, onClose, onUnreadChange }) {
  const router = useRouter();
  const { user, profile } = useApp();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const onUnreadChangeRef = useRef(onUnreadChange);

  useEffect(() => {
    onUnreadChangeRef.current = onUnreadChange;
  }, [onUnreadChange]);

  const load = useCallback(async () => {
    try {
      const now = Date.now();
      const [annRes, ordRes, srRes] = await Promise.all([
        supabase
          .from("announcements")
          .select("*")
          .eq("active", true)
          .order("starts_at", { ascending: false }),
        user?.id
          ? supabase
              .from("orders")
              .select("id, order_code, items, payable, status, created_at")
              .eq("user_id", user.id)
              .neq("status", "Cancelled")
              .order("created_at", { ascending: false })
              .limit(20)
          : Promise.resolve({ data: [] }),
        user?.id
          ? supabase
              .from("sell_requests")
              .select("id, title, payout, status, admin_note, created_at")
              .eq("user_id", user.id)
              .order("created_at", { ascending: false })
          : Promise.resolve({ data: [] }),
      ]);

      const annList = (annRes.data || [])
        .filter((a) => {
          const startTs = a.starts_at ? new Date(a.starts_at).getTime() : 0;
          const endTs = a.ends_at ? new Date(a.ends_at).getTime() : Infinity;
          const startOk = !a.starts_at || (!Number.isNaN(startTs) && startTs <= now + 5000);
          const endOk = !a.ends_at || (!Number.isNaN(endTs) && endTs > now);
          return startOk && endOk;
        })
        .map((a) => ({
          id: `ann-${a.id}`,
          rawId: a.id,
          kind: "announcement",
          tag: a.tag || "Update",
          title: a.title,
          message: a.message,
          timestamp: a.starts_at || a.created_at,
          endsAt: a.ends_at,
        }));

      const orderItems = (ordRes.data || []).map((o) => ({
        id: `ord-${o.id}`,
        kind: "order_confirmed",
        tag: "Order Confirmed",
        title: `Order Confirmed · ${formatOrderCode(o.order_code)}`,
        message: buildOrderConfirmedMessage(o, profile?.full_name),
        timestamp: o.created_at,
        href: "/profile",
        cta: "View Order",
      }));

      // Group approved & notified sell_requests by their approved_batch ID
      const batches = {};
      (srRes.data || []).forEach((r) => {
        const { meta } = parseSrNote(r.admin_note);
        if (!meta.approved_batch) return;
        if (!batches[meta.approved_batch]) {
          batches[meta.approved_batch] = {
            batchId: meta.approved_batch,
            approvedAt: meta.approved_at || r.created_at,
            books: [],
          };
        }
        batches[meta.approved_batch].books.push(r);
      });

      const approvalItems = Object.values(batches).map((batch) => ({
        id: `batch-${batch.batchId}`,
        kind: "books_approved",
        tag: "Books Approved",
        title: `Books Approved · ${batch.books.length} book${batch.books.length > 1 ? "s" : ""}`,
        message: buildBooksApprovedMessage(batch.books, profile?.full_name),
        timestamp: batch.approvedAt,
        href: "/sell",
        cta: "View My Listings",
      }));

      const combined = [...annList, ...orderItems, ...approvalItems].sort(
        (a, b) => new Date(b.timestamp || 0).getTime() - new Date(a.timestamp || 0).getTime()
      );

      setItems(combined);
      setLoading(false);

      if (combined.length > 0) {
        let lastSeenMs = 0;
        let seenAnnId = null;
        try {
          lastSeenMs = Number(localStorage.getItem(LAST_SEEN_BELL_KEY) || 0);
          seenAnnId = localStorage.getItem(LAST_SEEN_ANN_KEY);
        } catch {}

        let unread = 0;
        if (lastSeenMs > 0) {
          unread = combined.filter(
            (item) => new Date(item.timestamp || 0).getTime() > lastSeenMs
          ).length;
        } else {
          const seenIdx = seenAnnId ? annList.findIndex((a) => a.rawId === seenAnnId) : -1;
          const unreadAnn = seenIdx === -1 ? annList.length : seenIdx;
          const recentPersonalCutoff = now - 24 * 60 * 60 * 1000;
          const unreadPersonal = [...orderItems, ...approvalItems].filter(
            (item) => new Date(item.timestamp || 0).getTime() >= recentPersonalCutoff
          ).length;
          unread = unreadAnn + unreadPersonal;
        }
        onUnreadChangeRef.current?.(unread > 0, unread);
      } else {
        onUnreadChangeRef.current?.(false, 0);
      }
      return combined;
    } catch {
      setLoading(false);
      return [];
    }
  }, [user?.id, profile?.full_name]);

  useEffect(() => {
    load();
    const onUpdate = () => load();
    const onVisible = () => {
      if (document.visibilityState === "visible") {
        load();
      }
    };
    window.addEventListener("reshift:announcements-updated", onUpdate);
    window.addEventListener("reshift:notifications-updated", onUpdate);
    document.addEventListener("visibilitychange", onVisible);

    const annChannel = supabase
      .channel("announcements-drawer-sync")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "announcements" },
        () => load()
      )
      .subscribe();

    let userChannel = null;
    if (user?.id) {
      userChannel = supabase
        .channel(`user-bell-sync-${user.id}`)
        .on(
          "postgres_changes",
          { event: "*", schema: "public", table: "orders", filter: `user_id=eq.${user.id}` },
          () => load()
        )
        .on(
          "postgres_changes",
          { event: "*", schema: "public", table: "sell_requests", filter: `user_id=eq.${user.id}` },
          () => load()
        )
        .subscribe();
    }

    return () => {
      window.removeEventListener("reshift:announcements-updated", onUpdate);
      window.removeEventListener("reshift:notifications-updated", onUpdate);
      document.removeEventListener("visibilitychange", onVisible);
      supabase.removeChannel(annChannel);
      if (userChannel) supabase.removeChannel(userChannel);
    };
  }, [load, user?.id]);

  useEffect(() => {
    if (open) {
      load().then((combined) => {
        try {
          const newestTs = combined[0]?.timestamp
            ? Math.max(Date.now(), new Date(combined[0].timestamp).getTime())
            : Date.now();
          localStorage.setItem(LAST_SEEN_BELL_KEY, String(newestTs));
          const latestAnn = combined.find((x) => x.kind === "announcement");
          if (latestAnn?.rawId) {
            localStorage.setItem(LAST_SEEN_ANN_KEY, latestAnn.rawId);
          }
        } catch {}
        onUnreadChangeRef.current?.(false, 0);
      });
    }
  }, [open, load]);

  if (!open) return null;

  return (
    <div
      className="overlay open"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Notifications, offers and updates"
      style={{ display: "flex", justifyContent: "flex-end", alignItems: "stretch", padding: 0 }}
    >
      <div
        className="drawer"
        onClick={(e) => e.stopPropagation()}
        style={{
          width: "100%",
          maxWidth: 400,
          height: "100%",
          background: "var(--card, #ffffff)",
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
            <strong style={{ fontSize: 16 }}>Notifications &amp; Offers</strong>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close notifications"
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
              <div className="empty-title">No new notifications</div>
              <p>Order updates, approved book alerts, and festive offers appear here.</p>
            </div>
          ) : (
            items.map((item) => (
              <div
                key={item.id}
                style={{
                  padding: "14px",
                  borderRadius: 12,
                  border: "1px solid var(--line, #e5e7eb)",
                  background: "var(--bg, #f9fafb)",
                  marginBottom: 12,
                }}
              >
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, marginBottom: 6, flexWrap: "wrap" }}>
                  <span className="chip emerald" style={{ fontSize: 10.5 }}>{item.tag}</span>
                  <span className="muted" style={{ fontSize: 11 }}>
                    {fmtDateTime(item.timestamp)}
                  </span>
                </div>
                <div style={{ fontWeight: 700, fontSize: 14.5, marginBottom: 6 }}>{item.title}</div>
                <div
                  style={{
                    fontSize: 13,
                    lineHeight: 1.5,
                    color: "var(--ink-soft)",
                    whiteSpace: "pre-line",
                  }}
                >
                  {item.message}
                </div>
                {item.endsAt && (
                  <div
                    style={{
                      marginTop: 8,
                      fontSize: 11,
                      fontWeight: 600,
                      color: "var(--emerald-deep, #065f46)",
                    }}
                  >
                    ⏳ Valid till {fmtDateTime(item.endsAt)}
                  </div>
                )}
                {item.href && (
                  <div style={{ marginTop: 10 }}>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => {
                        onClose();
                        router.push(item.href);
                      }}
                    >
                      {item.cta} →
                    </button>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
