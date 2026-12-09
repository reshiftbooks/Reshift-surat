"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { SURAT_AREAS, inr } from "@/lib/constants";
import { useApp } from "@/lib/AppContext";
import { CheckIcon, ChatIcon, PhoneIcon, PinIcon, CartIcon } from "./Icons";

const STATUS_FLOW = ["Order Placed", "Out for Delivery", "Delivered"];

const STATUS_CLS = {
  "Order Placed": "pending",
  "Out for Delivery": "counter",
  "Delivered": "credited",
  "Cancelled": "rejected",
};

export default function AdminOrders() {
  const { pushToast } = useApp();
  const [orders, setOrders] = useState(null);
  const [buyers, setBuyers] = useState({});
  const [filter, setFilter] = useState("All");
  const [busyId, setBusyId] = useState(null);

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
  };

  const areasInUse = [...new Set((orders || []).map((o) => o.area))].sort();
  const filterOptions = ["All", ...SURAT_AREAS.filter((a) => areasInUse.includes(a))];

  const shown = (orders || []).filter((o) => filter === "All" || o.area === filter);
  const batchCount = shown.filter((o) => o.status !== "Delivered" && o.status !== "Cancelled").length;
  const batchBooks = shown.reduce(
    (s, o) => s + (o.status !== "Delivered" && o.status !== "Cancelled" ? (Array.isArray(o.items) ? o.items.length : 0) : 0),
    0
  );

  return (
    <div className="panel mt-14">
      <h3 className="panel-title">Orders · Delivery Dispatch</h3>

      <div className="pill-row" style={{ paddingTop: 0 }}>
        {filterOptions.map((f) => {
          const n = f === "All" ? (orders || []).length : (orders || []).filter((o) => o.area === f).length;
          return (
            <button key={f} className={`pill ${filter === f ? "active" : ""}`} onClick={() => setFilter(f)}>
              {f}{n ? ` (${n})` : ""}
            </button>
          );
        })}
      </div>

      {orders !== null && shown.length > 0 && (
        <div className="autocat-strip" style={{ marginTop: 10 }}>
          <CartIcon size={14} />
          <span>
            This route: <strong>{batchCount} open orders · {batchBooks} books</strong> — delivery in 5–7 working days
          </span>
        </div>
      )}

      {orders === null ? (
        <div className="empty"><p>Loading orders…</p></div>
      ) : shown.length === 0 ? (
        <div className="empty">
          <div className="empty-icon"><CartIcon size={24} /></div>
          <div className="empty-title">No orders here</div>
          <p>Customer orders will appear after the first checkout.</p>
        </div>
      ) : (
        shown.map((o) => {
          const buyer = buyers[o.user_id];
          const waNumber = buyer?.mobile ? `91${buyer.mobile.replace(/\D/g, "").slice(-10)}` : null;
          const items = Array.isArray(o.items) ? o.items : [];
          const waText = encodeURIComponent(
            `Hi ${buyer?.full_name || "there"}! Your ReShift order ${o.order_code} (${items.length} book${items.length > 1 ? "s" : ""}, ${inr(o.payable)} by Cash/UPI) will be delivered in 5–7 working days — we will confirm your delivery slot at ${o.address?.house || ""}, ${o.address?.area || ""}, Surat. Please keep the amount ready. — ReShift Team`
          );
          return (
            <div key={o.id} className="req-card">
              <div className="listing-head">
                <div style={{ minWidth: 0 }}>
                  <div className="inv-title">Order {o.order_code}</div>
                  <div className="meta-line">
                    {new Date(o.created_at).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}
                  </div>
                </div>
                <span className={`sr-badge ${STATUS_CLS[o.status] || "pending"}`}>{o.status}</span>
              </div>

              {/* buyer + whatsapp */}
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
                    {waNumber && (
                      <a
                        className="mini-btn"
                        href={`https://wa.me/${waNumber}?text=${waText}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label="WhatsApp buyer confirmation"
                        title="1-Click WhatsApp Confirmation"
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

              {/* items */}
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

              {/* status toggles */}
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
