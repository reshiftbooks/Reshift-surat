"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { SURAT_AREAS, inr } from "@/lib/constants";
import {
  buildWaLink,
  buildOrderConfirmedMessage,
  buildOutForDeliveryMessage,
  buildOrderDeliveredMessage,
  readOrderSentMap,
  markOrderStageSent,
} from "@/lib/notifications";
import { useApp } from "@/lib/AppContext";
import { CheckIcon, ChatIcon, PhoneIcon, PinIcon, CartIcon } from "./Icons";

const STATUS_FLOW = ["Order Placed", "Out for Delivery", "Delivered"];

const STATUS_CLS = {
  "Order Placed": "pending",
  "Out for Delivery": "counter",
  "Delivered": "credited",
  "Cancelled": "rejected",
};

const STAGE_META = {
  "Order Placed": { key: "confirmed", label: "Order Confirmed" },
  "Out for Delivery": { key: "out_for_delivery", label: "Out for Delivery" },
  "Delivered": { key: "delivered", label: "Delivered" },
};

export default function AdminOrders() {
  const { pushToast } = useApp();
  const [orders, setOrders] = useState(null);
  const [buyers, setBuyers] = useState({});
  const [areaFilter, setAreaFilter] = useState("All");
  const [statusFilter, setStatusFilter] = useState("All");
  const [period, setPeriod] = useState("all");
  const [busyId, setBusyId] = useState(null);
  const [sentMap, setSentMap] = useState({});

  useEffect(() => {
    setSentMap(readOrderSentMap());
  }, []);

  const markSent = (orderId, stageKey) => {
    const next = markOrderStageSent(orderId, stageKey);
    setSentMap(next);
  };

  const load = async () => {
    const { data: ords } = await supabase
      .from("orders")
      .select("*")
      .order("created_at", { ascending: false });
    setOrders(ords || []);

    if (ords?.length) {
      const ids = [...new Set(ords.map((o) => o.user_id))];
      const { data: profs } = await supabase
        .from("profiles")
        .select("id, user_code, full_name, mobile, email")
        .in("id", ids);
      const map = {};
      (profs || []).forEach((p) => (map[p.id] = p));
      setBuyers(map);
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const getStagePayload = (order, buyer, statusOverride = null) => {
    const st = statusOverride || order.status;
    const buyerName = buyer?.full_name || "there";
    if (st === "Out for Delivery") {
      return {
        stageKey: "out_for_delivery",
        label: "Out for Delivery",
        url: buildWaLink(buyer?.mobile, buildOutForDeliveryMessage(order, buyerName)),
      };
    }
    if (st === "Delivered") {
      return {
        stageKey: "delivered",
        label: "Delivered",
        url: buildWaLink(buyer?.mobile, buildOrderDeliveredMessage(order, buyerName)),
      };
    }
    return {
      stageKey: "confirmed",
      label: "Order Confirmed",
      url: buildWaLink(buyer?.mobile, buildOrderConfirmedMessage(order, buyerName)),
    };
  };

  const setStatus = async (order, status) => {
    setBusyId(order.id);
    const { error } = await supabase.from("orders").update({ status }).eq("id", order.id);
    setBusyId(null);
    if (error) {
      pushToast(error.message, "error");
      return;
    }
    setOrders((os) => os.map((o) => (o.id === order.id ? { ...o, status } : o)));
    pushToast(`${order.order_code} → ${status}`, "success");

    if (status === "Out for Delivery" && !sentMap[order.id]?.out_for_delivery) {
      const payload = getStagePayload(order, buyers[order.user_id], "Out for Delivery");
      if (payload.url) {
        markSent(order.id, payload.stageKey);
        window.open(payload.url, "_blank", "noopener,noreferrer");
      }
    }
  };

  const now = new Date();
  const periodOrders = (orders || []).filter((o) => {
    if (o.status === "Cancelled") return false;
    const d = new Date(o.created_at);
    if (period === "today") {
      return (
        d.getDate() === now.getDate() &&
        d.getMonth() === now.getMonth() &&
        d.getFullYear() === now.getFullYear()
      );
    }
    if (period === "month") {
      return d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear();
    }
    return true;
  });

  const deliveredOrders = periodOrders.filter((o) => o.status === "Delivered");
  const totalBooksSold = deliveredOrders.reduce(
    (sum, o) => sum + (Array.isArray(o.items) ? o.items.length : 0),
    0
  );
  const totalCashCollected = deliveredOrders.reduce((sum, o) => sum + Number(o.payable || 0), 0);
  const totalWalletUsed = deliveredOrders.reduce((sum, o) => sum + Number(o.wallet_applied || 0), 0);

  const areasInUse = [...new Set((orders || []).map((o) => o.area))].sort();
  const areaOptions = ["All", ...SURAT_AREAS.filter((a) => areasInUse.includes(a))];
  const statusOptions = ["All", "Order Placed", "Out for Delivery", "Delivered", "Cancelled"];

  const shown = (orders || []).filter((o) => {
    const areaMatch = areaFilter === "All" || o.area === areaFilter;
    if (!areaMatch) return false;
    return statusFilter === "All" || o.status === statusFilter;
  });

  const batchCount = shown.filter((o) => o.status !== "Delivered" && o.status !== "Cancelled").length;
  const batchBooks = shown.reduce(
    (s, o) => s + (o.status !== "Delivered" && o.status !== "Cancelled" ? (Array.isArray(o.items) ? o.items.length : 0) : 0),
    0
  );

  return (
    <div className="panel mt-14">
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
        <h3 className="panel-title" style={{ margin: 0 }}>Orders &amp; Sales History</h3>
        <div style={{ display: "flex", gap: 6 }}>
          {[
            { id: "today", label: "Today" },
            { id: "month", label: "This Month" },
            { id: "all", label: "All Time" },
          ].map((p) => (
            <button
              key={p.id}
              type="button"
              className={`chip-btn ${period === p.id ? "active" : ""}`}
              onClick={() => setPeriod(p.id)}
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>

      {/* Sales Summary Strip */}
      {orders !== null && (
        <div
          className="notice mt-14"
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(115px, 1fr))",
            gap: 10,
            padding: "12px 14px",
          }}
        >
          <div>
            <div className="muted" style={{ fontSize: 11 }}>Delivered</div>
            <strong style={{ fontSize: 16 }}>{deliveredOrders.length}</strong>
          </div>
          <div>
            <div className="muted" style={{ fontSize: 11 }}>Books Sold</div>
            <strong style={{ fontSize: 16 }}>{totalBooksSold}</strong>
          </div>
          <div>
            <div className="muted" style={{ fontSize: 11 }}>Cash / UPI</div>
            <strong style={{ fontSize: 16, color: "var(--emerald-deep)" }}>{inr(totalCashCollected)}</strong>
          </div>
          <div>
            <div className="muted" style={{ fontSize: 11 }}>Wallet Redeemed</div>
            <strong style={{ fontSize: 16 }}>{inr(totalWalletUsed)}</strong>
          </div>
        </div>
      )}

      {/* Status Filter */}
      <div className="pill-row" style={{ paddingTop: 12, paddingBottom: 4 }}>
        {statusOptions.map((st) => {
          const n =
            st === "All"
              ? (orders || []).length
              : (orders || []).filter((o) => o.status === st).length;
          return (
            <button
              key={st}
              className={`pill ${statusFilter === st ? "active" : ""}`}
              onClick={() => setStatusFilter(st)}
            >
              {st}{n ? ` (${n})` : ""}
            </button>
          );
        })}
      </div>

      {/* Area Filter */}
      {areaOptions.length > 1 && (
        <div className="pill-row" style={{ paddingTop: 4 }}>
          {areaOptions.map((f) => {
            const n = f === "All" ? (orders || []).length : (orders || []).filter((o) => o.area === f).length;
            return (
              <button
                key={f}
                className={`pill ${areaFilter === f ? "active" : ""}`}
                onClick={() => setAreaFilter(f)}
              >
                {f}{n ? ` (${n})` : ""}
              </button>
            );
          })}
        </div>
      )}

      {orders !== null && shown.length > 0 && (
        <div className="autocat-strip" style={{ marginTop: 10 }}>
          <CartIcon size={14} />
          <span>
            Active route: <strong>{batchCount} open orders · {batchBooks} books</strong>
          </span>
        </div>
      )}

      {orders === null ? (
        <div className="empty"><p>Loading orders…</p></div>
      ) : shown.length === 0 ? (
        <div className="empty">
          <div className="empty-icon"><CartIcon size={24} /></div>
          <div className="empty-title">No orders here</div>
          <p>No orders match the selected filter.</p>
        </div>
      ) : (
        shown.map((o) => {
          const buyer = buyers[o.user_id];
          const items = Array.isArray(o.items) ? o.items : [];
          const orderSent = sentMap[o.id] || {};
          const stagePayload = getStagePayload(o, buyer);
          const isCurrentStageSent = Boolean(orderSent[stagePayload.stageKey]);

          return (
            <div key={o.id} className="req-card">
              <div className="listing-head">
                <div style={{ minWidth: 0 }}>
                  <div className="inv-title">Order {o.order_code}</div>
                  <div className="meta-line">
                    {new Date(o.created_at).toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" })}
                  </div>
                </div>
                <span className={`sr-badge ${STATUS_CLS[o.status] || "pending"}`}>{o.status}</span>
              </div>

              <div className="seller-box">
                <div className="seller-row">
                  <div className="avatar" style={{ width: 40, height: 40, fontSize: 16 }}>
                    {(buyer?.full_name || "U").charAt(0).toUpperCase()}
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                      <strong style={{ fontSize: 14 }}>{buyer?.full_name || "Unknown buyer"}</strong>
                      <span className="user-code-badge">{buyer?.user_code || "USR-…"}</span>
                    </div>
                    <div className="meta-line" style={{ marginTop: 2 }}>
                      {buyer?.mobile ? `+91 ${buyer.mobile}` : buyer?.email || "No contact on file"}
                    </div>
                  </div>
                  <div style={{ display: "flex", gap: 6 }}>
                    {stagePayload.url && o.status !== "Cancelled" && (
                      <a
                        className="mini-btn"
                        href={stagePayload.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={`WhatsApp ${stagePayload.label}`}
                        title={`WhatsApp: ${stagePayload.label}${isCurrentStageSent ? " (Sent)" : ""}`}
                        onClick={() => markSent(o.id, stagePayload.stageKey)}
                      >
                        <ChatIcon size={15} />
                      </a>
                    )}
                    {buyer?.mobile && (
                      <a className="mini-btn" href={`tel:+91${buyer.mobile}`} aria-label="Call buyer" title="Call">
                        <PhoneIcon size={15} />
                      </a>
                    )}
                  </div>
                </div>
                {o.address && (
                  <div className="listing-addr">
                    <PinIcon size={13} />
                    <span>
                      {o.address.house}
                      {o.address.apartment ? `, ${o.address.apartment}` : ""}
                      {o.address.street ? `, ${o.address.street}` : ""} · {o.address.area}, Surat — {o.address.pincode}
                    </span>
                  </div>
                )}
              </div>

              {items.map((it, i) => (
                <div className="order-item" key={i}>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div className="order-item-title">{it.title}</div>
                    <div className="meta-line">{it.author} · {it.language || "English"} · {it.book_code}</div>
                  </div>
                  <strong style={{ fontSize: 13 }}>{inr(it.selling_price)}</strong>
                </div>
              ))}

              <div className="listing-amounts">
                <span>Items: <strong>{inr(o.subtotal)}</strong></span>
                {(Number(o.coupon_discount) || 0) > 0 && <span>Coupon: <strong className="em">− {inr(o.coupon_discount)}</strong></span>}
                {o.wallet_applied > 0 && <span>Wallet: <strong className="em">− {inr(o.wallet_applied)}</strong></span>}
                <span>Collect: <strong style={{ color: "var(--emerald-deep)" }}>{inr(o.payable)}</strong> Cash/UPI</span>
              </div>

              {o.status !== "Cancelled" && stagePayload.url && (
                <div
                  className="offer-box mt-8"
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 8,
                    flexWrap: "wrap",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap", fontSize: 12 }}>
                    <strong>WhatsApp:</strong>
                    {STATUS_FLOW.map((stName) => {
                      const meta = STAGE_META[stName];
                      const wasSent = Boolean(orderSent[meta.key]);
                      if (!wasSent && o.status !== stName) return null;
                      return (
                        <span
                          key={meta.key}
                          className={`chip ${wasSent ? "emerald" : ""}`}
                          style={{ fontSize: 11, padding: "2px 8px" }}
                        >
                          {wasSent ? `✓ ${meta.label} Sent` : `${meta.label} Ready`}
                        </span>
                      );
                    })}
                  </div>
                  <a
                    href={stagePayload.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={`btn btn-sm ${isCurrentStageSent ? "btn-ghost" : "btn-emerald"}`}
                    onClick={() => markSent(o.id, stagePayload.stageKey)}
                  >
                    <ChatIcon size={14} />
                    {isCurrentStageSent
                      ? `✓ Sent (${stagePayload.label}) · Resend`
                      : `Send ${stagePayload.label}`}
                  </a>
                </div>
              )}

              <div className="action-btn-row">
                {STATUS_FLOW.map((s) => {
                  const currentIdx = STATUS_FLOW.indexOf(o.status);
                  const thisIdx = STATUS_FLOW.indexOf(s);
                  const done = currentIdx > thisIdx || o.status === "Delivered";
                  return (
                    <button
                      key={s}
                      className={`chip-btn ${o.status === s ? "active" : ""} ${done ? "done" : ""}`}
                      disabled={busyId === o.id || o.status === "Cancelled"}
                      onClick={() => o.status !== s && setStatus(o, s)}
                      style={done && o.status !== s ? { borderColor: "var(--emerald-line)", color: "var(--emerald-deep)" } : undefined}
                    >
                      {done && o.status !== s ? <CheckIcon size={13} /> : null} {s}
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })
      )}
    </div>
  );
}
