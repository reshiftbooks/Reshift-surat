"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { inr } from "@/lib/constants";
import { useApp } from "@/lib/AppContext";
import { CheckIcon, ChatIcon, PhoneIcon } from "./Icons";

const ORDER_STATUSES = [
  "Order Placed",
  "Confirmed",
  "Out for Delivery",
  "Delivered",
  "Cancelled",
];

function buildWaLink(mobile, text) {
  const clean = (mobile || "").replace(/\D/g, "").slice(-10);
  if (clean.length !== 10) return null;
  return `https://api.whatsapp.com/send?phone=91${clean}&text=${encodeURIComponent(text)}`;
}

export default function AdminOrders() {
  const { pushToast } = useApp();
  const [orders, setOrders] = useState(null);
  const [profiles, setProfiles] = useState({});
  const [filter, setFilter] = useState("All");
  const [busyId, setBusyId] = useState(null);

  const load = async () => {
    const { data } = await supabase
      .from("orders")
      .select("*")
      .order("created_at", { ascending: false });
    setOrders(data || []);

    if (data?.length) {
      const uids = [...new Set(data.map((o) => o.user_id).filter(Boolean))];
      const { data: profs } = await supabase
        .from("profiles")
        .select("id, full_name, mobile, email, user_code")
        .in("id", uids);
      const map = {};
      (profs || []).forEach((p) => (map[p.id] = p));
      setProfiles(map);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const updateOrderStatus = async (order, nextStatus) => {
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
        const { data: bonusCredited } = await supabase.rpc("credit_referral_on_delivery", {
          p_order_id: order.id,
        });
        if (bonusCredited) {
          pushToast("Delivered! Referral bonus (₹30 referrer + ₹20 buyer) auto-credited!", "success");
        } else {
          pushToast(`Order marked ${nextStatus}`, "success");
        }
      } else {
        pushToast(`Order marked ${nextStatus}`, "success");
      }

      await load();
    } finally {
      setBusyId(null);
    }
  };

  const shown = (orders || []).filter((o) => filter === "All" || o.status === filter);

  return (
    <div className="panel mt-14">
      <h3 className="panel-title">Customer Orders Manager</h3>
      <div className="pill-row" style={{ paddingTop: 0 }}>
        {["All", ...ORDER_STATUSES].map((st) => {
          const n = st === "All" ? (orders || []).length : (orders || []).filter((o) => o.status === st).length;
          return (
            <button
              key={st}
              className={`pill ${filter === st ? "active" : ""}`}
              onClick={() => setFilter(st)}
            >
              {st}{n ? ` (${n})` : ""}
            </button>
          );
        })}
      </div>

      {orders === null ? (
        <div className="empty"><p>Loading orders…</p></div>
      ) : shown.length === 0 ? (
        <div className="empty">
          <div className="empty-icon"><CheckIcon size={24} /></div>
          <div className="empty-title">No orders in this tab</div>
        </div>
      ) : (
        shown.map((o) => {
          const buyer = profiles[o.user_id] || {};
          const items = Array.isArray(o.items) ? o.items : [];
          const itemsSummary = items.map((it) => `• ${it.title} (${inr(it.selling_price)})`).join("\n");
          const shortId = o.order_code || o.id?.slice(0, 8)?.toUpperCase();

          const confirmWa = buildWaLink(
            buyer.mobile || o.delivery_mobile,
            `Hi ${buyer.full_name || "Reader"}!\n\n` +
              `Your ReShift order *#${shortId}* is *Confirmed*.\n` +
              `${itemsSummary ? `${itemsSummary}\n\n` : ""}` +
              `Payable Total: *${inr(o.total_amount)}*\n` +
              `Estimated Delivery: *5–7 working days* in Surat.\n\n` +
              `Thank you for reading sustainably with *ReShift*!`
          );

          const ofdWa = buildWaLink(
            buyer.mobile || o.delivery_mobile,
            `Hi ${buyer.full_name || "Reader"}! Your ReShift order *#${shortId}* (${inr(o.total_amount)}) is *Out for Delivery TODAY* in Surat. Please keep the amount ready if COD. — *ReShift Team*`
          );

          return (
            <div className="req-card" key={o.id}>
              <div className="listing-head">
                <div>
                  <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                    <strong style={{ fontSize: 14.5 }}>Order #{shortId}</strong>
                    <span className="user-code-badge">{buyer.user_code || "Customer"}</span>
                  </div>
                  <div className="inv-author">
                    {buyer.full_name || "Reader"} · {buyer.mobile ? `+91 ${buyer.mobile}` : buyer.email || ""}
                  </div>
                </div>
                <span className={`sr-badge ${o.status === "Delivered" ? "credited" : o.status === "Cancelled" ? "rejected" : "approved"}`}>
                  {o.status}
                </span>
              </div>

              {items.length > 0 && (
                <div style={{ marginTop: 8, fontSize: 13 }}>
                  {items.map((it, idx) => (
                    <div key={idx}>
                      • <strong>{it.title}</strong> ({it.book_code || ""}) — {inr(it.selling_price)}
                    </div>
                  ))}
                </div>
              )}

              <div className="listing-amounts" style={{ marginTop: 8 }}>
                <span>Total: <strong>{inr(o.total_amount)}</strong></span>
                {Number(o.wallet_used) > 0 && <span>Wallet Used: <strong>{inr(o.wallet_used)}</strong></span>}
                <span>Payment: <strong>{o.payment_method || "COD / UPI"}</strong></span>
              </div>

              {o.delivery_address && (
                <div className="req-notes" style={{ marginTop: 6 }}>
                  Address: {typeof o.delivery_address === "string" ? o.delivery_address : `${o.delivery_address.house || ""}, ${o.delivery_address.area || "Surat"}`}
                </div>
              )}

              <div className="action-btn-row" style={{ flexWrap: "wrap" }}>
                {ORDER_STATUSES.map((st) => (
                  <button
                    key={st}
                    type="button"
                    className={`btn btn-sm ${o.status === st ? "btn-emerald" : "btn-ghost"}`}
                    disabled={busyId === o.id || o.status === st}
                    onClick={() => updateOrderStatus(o, st)}
                  >
                    {st}
                  </button>
                ))}
                {confirmWa && (
                  <a className="btn btn-ghost btn-sm" href={confirmWa} target="_blank" rel="noopener noreferrer">
                    <ChatIcon size={14} /> Send Confirmation
                  </a>
                )}
                {ofdWa && (
                  <a className="btn btn-ghost btn-sm" href={ofdWa} target="_blank" rel="noopener noreferrer">
                    <ChatIcon size={14} /> Out for Delivery Msg
                  </a>
                )}
                {(buyer.mobile || o.delivery_mobile) && (
                  <a className="mini-btn" href={`tel:+91${buyer.mobile || o.delivery_mobile}`} title="Call Buyer">
                    <PhoneIcon size={15} />
                  </a>
                )}
              </div>
            </div>
          );
        })
      )}
    </div>
  );
}
