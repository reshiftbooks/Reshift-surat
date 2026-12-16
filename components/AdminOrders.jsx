"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { SURAT_AREAS, inr, round5 } from "@/lib/constants";
import { useApp } from "@/lib/AppContext";
import { CheckIcon, ChatIcon, PhoneIcon, PinIcon, CartIcon } from "./Icons";

const STATUS_FLOW = ["Order Placed", "Out for Delivery", "Delivered"];

const STATUS_CLS = {
  "Order Placed": "pending",
  "Out for Delivery": "counter",
  "Delivered": "credited",
  "Cancelled": "rejected",
};

const REMINDER_STORAGE_KEY = "reshift_buyback_reminded_v1";
const REMINDER_DAYS = 15;

function calcBuybackCredit(sellingPrice, condition = "Good") {
  const sp = Number(sellingPrice || 0);
  if (!sp) return 0;
  const pct = condition === "Mint" ? 0.20 : condition === "Good" ? 0.17 : 0.15;
  return Math.max(15, round5(sp * pct));
}

function buildWaLink(mobile, text) {
  const clean = (mobile || "").replace(/\D/g, "").slice(-10);
  if (clean.length !== 10) return null;
  return `https://api.whatsapp.com/send?phone=91${clean}&text=${encodeURIComponent(text)}`;
}

export default function AdminOrders() {
  const { pushToast } = useApp();
  const [orders, setOrders] = useState(null);
  const [buyers, setBuyers] = useState({});
  const [areaFilter, setAreaFilter] = useState("All");
  const [statusFilter, setStatusFilter] = useState("All");
  const [period, setPeriod] = useState("all");
  const [busyId, setBusyId] = useState(null);
  const [remindedMap, setRemindedMap] = useState({});

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(REMINDER_STORAGE_KEY) || "{}");
      setRemindedMap(saved);
    } catch {
      setRemindedMap({});
    }
  }, []);

  const markUserReminded = (userId) => {
    const next = { ...remindedMap, [userId]: Date.now() };
    setRemindedMap(next);
    try {
      localStorage.setItem(REMINDER_STORAGE_KEY, JSON.stringify(next));
    } catch {}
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

  // Group eligible 15+ day old Delivered orders per reader so 5 orders = 1 single combined message
  const nowMs = Date.now();
  const dueByUser = {};
  (orders || []).forEach((o) => {
    if (o.status !== "Delivered") return;
    const ageDays = (nowMs - new Date(o.updated_at || o.created_at).getTime()) / (1000 * 60 * 60 * 24);
    if (ageDays < REMINDER_DAYS) return;
    const lastSent = remindedMap[o.user_id] || 0;
    if (nowMs - lastSent < 30 * 24 * 60 * 60 * 1000) return; // Never re-send within 30 days

    if (!dueByUser[o.user_id]) dueByUser[o.user_id] = [];
    const items = Array.isArray(o.items) ? o.items : [];
    items.forEach((it) => {
      dueByUser[o.user_id].push({
        title: it.title,
        credit: calcBuybackCredit(it.selling_price, it.condition_grade || "Good"),
      });
    });
  });

  const buildOutForDeliveryWaUrl = (order, buyer) => {
    const items = Array.isArray(order.items) ? order.items : [];
    const bookNames = items.map((it) => `• ${it.title}`).join("\n");
    const payLine =
      Number(order.payable || 0) > 0
        ? `Payable: *${inr(order.payable)}* (Cash / UPI on delivery)`
        : `Payable: *₹0* (Paid via ReShift Wallet)`;

    const msg =
      `Hi ${buyer?.full_name || "there"}!\n\n` +
      `Your ReShift order *${order.order_code}* is *Out for Delivery today*:\n` +
      `${bookNames}\n\n` +
      `${payLine}\n` +
      `Address: ${order.address?.house || ""}, ${order.address?.area || ""}, Surat\n\n` +
      `Please keep the amount ready. Reply if unavailable.\n` +
      `— *ReShift Team*`;

    return buildWaLink(buyer?.mobile, msg);
  };

  const buildCombinedBuybackReminderUrl = (userId) => {
    const buyer = buyers[userId];
    const booksList = dueByUser[userId] || [];
    if (!buyer?.mobile || booksList.length === 0) return null;

    const totalCredit = booksList.reduce((s, b) => s + b.credit, 0);
    const lines =
      booksList.length === 1
        ? `• *${booksList[0].title}* (Est. *${inr(booksList[0].credit)}* wallet credit)`
        : booksList.map((b) => `• *${b.title}* (${inr(b.credit)})`).join("\n");

    const msg =
      `Hi ${buyer.full_name || "there"}!\n\n` +
      `Hope you enjoyed reading:\n` +
      `${lines}\n\n` +
      `Finished reading? Pass it on to the next reader and get *${inr(totalCredit)} instant ReShift Wallet credit* towards your next book:\n` +
      `→ https://reshift-surat.vercel.app/sell\n\n` +
      `— *ReShift Team*`;

    return buildWaLink(buyer.mobile, msg);
  };

  const sendBuybackReminder = (userId) => {
    const url = buildCombinedBuybackReminderUrl(userId);
    if (!url) return;
    markUserReminded(userId);
    pushToast("Combined buyback reminder opened", "success");
    window.open(url, "_blank", "noopener,noreferrer");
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

    if (status === "Out for Delivery") {
      const waUrl = buildOutForDeliveryWaUrl(order, buyers[order.user_id]);
      if (waUrl) {
        window.open(waUrl, "_blank", "noopener,noreferrer");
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

  const dueUserIds = Object.keys(dueByUser);

  const areasInUse = [...new Set((orders || []).map((o) => o.area))].sort();
  const areaOptions = ["All", ...SURAT_AREAS.filter((a) => areasInUse.includes(a))];
  const statusOptions = ["All", "Order Placed", "Out for Delivery", "Delivered", "Buyback Due (15d+)", "Cancelled"];

  const shown = (orders || []).filter((o) => {
    const areaMatch = areaFilter === "All" || o.area === areaFilter;
    if (!areaMatch) return false;
    if (statusFilter === "Buyback Due (15d+)") {
      return Boolean(dueByUser[o.user_id]) && o.status === "Delivered";
    }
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
            <div className="muted" style={{ fontSize: 11 }}>Buyback Due</div>
            <strong style={{ fontSize: 16 }}>{dueUserIds.length} reader{dueUserIds.length === 1 ? "" : "s"}</strong>
          </div>
        </div>
      )}

      {/* Status Filter */}
      <div className="pill-row" style={{ paddingTop: 12, paddingBottom: 4 }}>
        {statusOptions.map((st) => {
          const n =
            st === "All"
              ? (orders || []).length
              : st === "Buyback Due (15d+)"
                ? dueUserIds.length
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
          const outWaUrl = buildOutForDeliveryWaUrl(o, buyer);
          const defaultWaUrl = buildWaLink(
            buyer?.mobile,
            `Hi ${buyer?.full_name || "there"}! Your ReShift order ${o.order_code} (${items.length} book${items.length > 1 ? "s" : ""}, ${inr(o.payable)}) is confirmed for doorstep delivery in ${o.address?.area || "Surat"}. — ReShift Team`
          );

          const userDueBooks = dueByUser[o.user_id] || [];
          const isReminded = Boolean(remindedMap[o.user_id]);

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
                    {(o.status === "Out for Delivery" ? outWaUrl : defaultWaUrl) && (
                      <a
                        className="mini-btn"
                        href={o.status === "Out for Delivery" ? outWaUrl : defaultWaUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label="WhatsApp buyer"
                        title="Send WhatsApp Update"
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

              {/* 15-Day Combined Buyback Reminder Strip (1 message per reader for all their books) */}
              {o.status === "Delivered" && (userDueBooks.length > 0 || isReminded) && (
                <div
                  className="notice mt-8"
                  style={{
                    justifyContent: "space-between",
                    background: isReminded ? "var(--bg)" : "var(--emerald-soft)",
                    borderColor: isReminded ? "var(--line)" : "var(--emerald)",
                  }}
                >
                  <span style={{ fontSize: 12 }}>
                    {isReminded
                      ? "✓ Buyback reminder sent (30-day cooldown active)"
                      : `★ ${userDueBooks.length} book${userDueBooks.length > 1 ? "s" : ""} due for 15d+ buyback reminder`}
                  </span>
                  {!isReminded && buyer?.mobile && (
                    <button
                      type="button"
                      className="btn btn-emerald btn-sm"
                      onClick={() => sendBuybackReminder(o.user_id)}
                    >
                      <ChatIcon size={13} /> Send 1 Combined Reminder
                    </button>
                  )}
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
