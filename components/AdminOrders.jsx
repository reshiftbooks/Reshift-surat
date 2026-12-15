"use client";

import { useState } from "react";
import { supabase } from "@/lib/supabase";
import { inr } from "@/lib/constants";
import { useApp } from "@/lib/AppContext";
import { ChatIcon, CheckIcon } from "./Icons";

const STEPS = ["Order Placed", "Confirmed", "Out for Delivery", "Delivered"];

function computeOrderTotal(order) {
  const items = Array.isArray(order.items) ? order.items : [];
  const itemsSum = items.reduce((acc, it) => acc + Number(it.selling_price || 0), 0);
  const rawPayable = Number(order.payable || 0);
  const rawSubtotal = Number(order.subtotal || 0);
  if (rawPayable > 0) return rawPayable;
  if (itemsSum > 0) {
    const discount = Number(order.coupon_discount || 0) + Number(order.wallet_applied || 0);
    return Math.max(0, itemsSum - discount);
  }
  return rawSubtotal;
}

function buildStageMessage(order, stage) {
  const name = order.address?.full_name || order.customer_name || "Reader";
  const code = order.order_code || "";
  const items = Array.isArray(order.items) ? order.items : [];
  const bookList = items.map((i) => `${i.title} (${i.book_code || "Book"})`).join(", ") || "your books";

  if (stage === "Confirmed") {
    return `Hello ${name}, your ReShift order ${code} for ${bookList} is *Confirmed*. We'll update you once it's out for delivery in Surat.`;
  }
  if (stage === "Out for Delivery") {
    return `Hello ${name}, your ReShift order ${code} (${bookList}) is *Out for Delivery* today in Surat. Please keep your phone handy.`;
  }
  if (stage === "Delivered") {
    return `Hello ${name}, your ReShift order ${code} (${bookList}) has been *Delivered*. Enjoy reading! You can also resell anytime from My Orders.`;
  }
  return `Hello ${name}, thanks for your ReShift order ${code} (${bookList}). We're processing your request.`;
}

export default function AdminOrdersManager({ orders = [], onRefresh }) {
  const { pushToast } = useApp();
  const [filter, setFilter] = useState("All");
  const [busyId, setBusyId] = useState(null);
  const [sentLog, setSentLog] = useState({});

  const filtered =
    filter === "All" ? orders : orders.filter((o) => o.status === filter);

  const updateStatus = async (order, nextStatus) => {
    if (!order?.id || busyId) return;
    if (!["Order Placed", "Confirmed", "Out for Delivery", "Delivered", "Cancelled"].includes(nextStatus)) {
      pushToast("Invalid status value", "error");
      return;
    }

    setBusyId(order.id);
    try {
      const { error } = await supabase
        .from("orders")
        .update({ status: nextStatus })
        .eq("id", order.id);

      if (error) {
        pushToast(error.message, "error");
        return;
      }

      if (nextStatus === "Delivered") {
        await supabase.rpc("credit_referral_on_delivery", { p_order_id: order.id });
        const items = Array.isArray(order.items) ? order.items : [];
        for (const it of items) {
          if (it.book_id) {
            await supabase.from("books").update({ status: "Sold" }).eq("id", it.book_id);
          }
        }
      }

      if (nextStatus === "Cancelled") {
        const items = Array.isArray(order.items) ? order.items : [];
        for (const it of items) {
          if (it.book_id) {
            await supabase.from("books").update({ status: "Available" }).eq("id", it.book_id);
          }
        }
      }

      pushToast(`Order ${order.order_code} marked as ${nextStatus}`, "success");
      if (onRefresh) await onRefresh();
    } finally {
      setBusyId(null);
    }
  };

  const openWhatsAppForCurrentStage = (order) => {
    const stage = order.status || "Order Placed";
    const phoneRaw = String(order.address?.mobile || order.mobile || "").replace(/\D/g, "");
    const phone = phoneRaw.length === 10 ? `91${phoneRaw}` : phoneRaw;
    const msg = encodeURIComponent(buildStageMessage(order, stage));
    const url = phone
      ? `https://wa.me/${phone}?text=${msg}`
      : `https://wa.me/?text=${msg}`;

    window.open(url, "_blank", "noopener,noreferrer");

    const key = `${order.id}_${stage}`;
    setSentLog((prev) => ({ ...prev, [key]: true }));
  };

  return (
    <div className="panel">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap", marginBottom: 12 }}>
        <div>
          <strong style={{ fontSize: 15 }}>Customer Orders Manager</strong>
          <div className="meta-line">Step-by-step status &amp; stage-matched WhatsApp updates</div>
        </div>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          {["All", "Order Placed", "Confirmed", "Out for Delivery", "Delivered", "Cancelled"].map((tab) => (
            <button
              key={tab}
              type="button"
              className={`chip ${filter === tab ? "emerald" : ""}`}
              style={{ cursor: "pointer" }}
              onClick={() => setFilter(tab)}
            >
              {tab}
            </button>
          ))}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="empty" style={{ padding: "16px 0" }}>
          <p>No orders in {filter}.</p>
        </div>
      ) : (
        filtered.map((o) => {
          const items = Array.isArray(o.items) ? o.items : [];
          const totalAmount = computeOrderTotal(o);
          const currentIdx = STEPS.indexOf(o.status);
          const stageKey = `${o.id}_${o.status}`;
          const alreadySentForStage = Boolean(sentLog[stageKey]);

          return (
            <div className="req-card" key={o.id} style={{ marginBottom: 12 }}>
              <div className="listing-head">
                <div>
                  <strong style={{ fontSize: 14.5 }}>
                    Order #{o.order_code} · {o.address?.full_name || "Customer"}
                  </strong>
                  <div className="inv-author">
                    {o.address?.mobile ? `+91 ${o.address.mobile}` : ""} ·{" "}
                    {o.address?.area ? `${o.address.area}, Surat` : "Surat"}
                  </div>
                </div>
                <span className="sr-badge pending">{o.status}</span>
              </div>

              {/* Step trail */}
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 8, marginBottom: 8 }}>
                {STEPS.map((st, idx) => {
                  const done = o.status !== "Cancelled" && currentIdx >= idx;
                  return (
                    <span
                      key={st}
                      style={{
                        fontSize: 11,
                        padding: "3px 8px",
                        borderRadius: 999,
                        border: "1px solid var(--line)",
                        background: done ? "var(--emerald-soft)" : "var(--bg)",
                        color: done ? "var(--emerald-deep)" : "var(--ink-soft)",
                        fontWeight: done ? 700 : 500,
                      }}
                    >
                      {done ? "✓ " : ""}
                      {st}
                    </span>
                  );
                })}
              </div>

              <div style={{ fontSize: 13, marginBottom: 6 }}>
                {items.map((it, i) => (
                  <div key={i}>
                    • {it.title} ({it.book_code || "Book"}) — <strong>{inr(it.selling_price)}</strong>
                  </div>
                ))}
              </div>

              <div style={{ fontSize: 13, marginBottom: 10 }}>
                Total: <strong>{inr(totalAmount)}</strong> · Payment: COD / UPI
              </div>

              <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                {["Order Placed", "Confirmed", "Out for Delivery", "Delivered", "Cancelled"].map((st) => (
                  <button
                    key={st}
                    type="button"
                    disabled={busyId === o.id}
                    className={`btn btn-sm ${o.status === st ? "btn-emerald" : "btn-ghost"}`}
                    onClick={() => updateStatus(o, st)}
                  >
                    {st}
                  </button>
                ))}

                {/* Single WhatsApp Icon Button matching current stage */}
                <button
                  type="button"
                  title={`Send ${o.status} WhatsApp message`}
                  aria-label={`Send ${o.status} WhatsApp message`}
                  className="btn btn-sm btn-ghost"
                  style={{ display: "inline-flex", alignItems: "center", gap: 6 }}
                  onClick={() => openWhatsAppForCurrentStage(o)}
                >
                  <ChatIcon size={15} />
                  <span style={{ fontSize: 11.5 }}>
                    {alreadySentForStage ? (
                      <>
                        <CheckIcon size={12} /> {o.status} Msg Opened
                      </>
                    ) : (
                      `${o.status} Msg`
                    )}
                  </span>
                </button>
              </div>
            </div>
          );
        })
      )}
    </div>
  );
}
