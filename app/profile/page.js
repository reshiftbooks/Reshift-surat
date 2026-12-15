"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { SURAT_AREAS, inr, round5, CANCEL_WINDOW_MS, DELIVERY_NOTE } from "@/lib/constants";
import { useApp } from "@/lib/AppContext";
import { PanelSkeleton } from "@/components/Skeletons";
import {
  ProfileIcon,
  PinIcon,
  EditIcon,
  PlusIcon,
  LogoutIcon,
  CloseIcon,
  SellIcon,
  CartIcon,
  DownloadIcon,
  ChatIcon,
  SunIcon,
  MoonIcon,
  WalletIcon,
} from "@/components/Icons";

const EMPTY_ADDR = { house: "", apartment: "", street: "", area: "Varachha", pincode: "" };
const PINCODE_RE = /^[1-9][0-9]{5}$/;
const SUPPORT_WA = "919426570682";

const FAQS = [
  {
    q: "Delivery timeline in Surat?",
    a: "Free doorstep delivery across Surat within 5–7 working days. We confirm your slot on WhatsApp beforehand.",
  },
  {
    q: "Available payment modes?",
    a: "Pay via Cash or UPI at delivery, or redeem your ReShift Wallet balance at checkout.",
  },
  {
    q: "How does Resell / Buyback work?",
    a: "Once delivered, open My Orders and tap Resell on any book to earn wallet credit on pickup.",
  },
  {
    q: "Order cancellation policy?",
    a: "Cancel anytime within the free cancellation window from My Orders — wallet credits refund instantly.",
  },
];

export function calcBuybackCredit(sellingPrice, condition = "Good") {
  const sp = Number(sellingPrice || 0);
  if (!sp) return 0;
  const pct = condition === "Mint" ? 0.20 : condition === "Good" ? 0.17 : 0.15;
  return Math.max(15, round5(sp * pct));
}

function AccordionHeader({ icon, title, subtitle, badge, open, onToggle }) {
  return (
    <button
      type="button"
      onClick={onToggle}
      style={{
        width: "100%",
        background: "none",
        border: "none",
        padding: 0,
        display: "flex",
        alignItems: "center",
        gap: 12,
        textAlign: "left",
        cursor: "pointer",
        color: "var(--ink)",
      }}
    >
      <div
        style={{
          width: 38,
          height: 38,
          borderRadius: 10,
          background: "var(--bg)",
          border: "1px solid var(--line)",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          flexShrink: 0,
          color: "var(--emerald-deep)",
        }}
      >
        {icon}
      </div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
          <strong style={{ fontSize: 14.5 }}>{title}</strong>
          {badge}
        </div>
        {subtitle && (
          <div className="meta-line" style={{ marginTop: 2 }}>
            {subtitle}
          </div>
        )}
      </div>
      <span
        style={{
          fontSize: 12,
          fontWeight: 700,
          color: "var(--ink-soft)",
          padding: "4px 8px",
          borderRadius: 8,
          background: "var(--bg)",
        }}
      >
        {open ? "▲" : "▼"}
      </span>
    </button>
  );
}

function OrderDetailModal({ order, busy, onClose, onResell, onCancel }) {
  if (!order) return null;

  const cls =
    order.status === "Delivered"
      ? "credited"
      : order.status === "Out for Delivery"
        ? "counter"
        : order.status === "Cancelled"
          ? "rejected"
          : "pending";

  const items = Array.isArray(order.items) ? order.items : [];
  const age = Date.now() - new Date(order.created_at).getTime();
  const cancelLeft = CANCEL_WINDOW_MS - age;
  const cancellable = order.status === "Order Placed" && cancelLeft > 0;
  const minsLeft = Math.max(0, Math.ceil(cancelLeft / 60000));
  const couponDiscount = Number(order.coupon_discount || 0);

  return (
    <div
      className="overlay open"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={`Order ${order.order_code}`}
    >
      <div className="sheet" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-handle" />
        <button className="sheet-close" onClick={onClose} aria-label="Close order details">
          <CloseIcon size={17} />
        </button>

        <div className="auth-body">
          <div className="eyebrow">Order {order.order_code}</div>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, marginTop: 4 }}>
            <span className="muted" style={{ fontSize: 12.5 }}>
              {new Date(order.created_at).toLocaleDateString("en-IN", {
                day: "numeric",
                month: "short",
                year: "numeric",
              })}
            </span>
            <span className={`sr-badge ${cls}`}>{order.status}</span>
          </div>

          <div style={{ marginTop: 14 }}>
            {items.map((it, i) => {
              const credit = calcBuybackCredit(it.selling_price, it.condition_grade || "Good");
              return (
                <div className="order-item" key={i}>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div className="order-item-title">{it.title}</div>
                    <div className="meta-line">
                      {it.author} · {it.language || "English"} · {it.book_code}
                    </div>
                  </div>
                  <strong style={{ fontSize: 13 }}>{inr(it.selling_price)}</strong>
                  {order.status === "Delivered" && (
                    <button
                      type="button"
                      className="btn btn-emerald btn-sm resell-btn"
                      onClick={() => onResell(it)}
                    >
                      <SellIcon size={13} /> Resell · {inr(credit)}
                    </button>
                  )}
                </div>
              );
            })}
          </div>

          <div className="cart-summary" style={{ marginTop: 12 }}>
            <div className="cart-line">
              <span>Subtotal</span>
              <span>{inr(order.subtotal)}</span>
            </div>
            {couponDiscount > 0 && (
              <div className="cart-line">
                <span>Coupon</span>
                <span className="em">− {inr(couponDiscount)}</span>
              </div>
            )}
            {order.wallet_applied > 0 && (
              <div className="cart-line">
                <span>Wallet Applied</span>
                <span className="em">− {inr(order.wallet_applied)}</span>
              </div>
            )}
            <div className="cart-line grand">
              <span>Net Payable</span>
              <span>{inr(order.payable)}</span>
            </div>
          </div>

          <div className="listing-addr" style={{ marginTop: 12 }}>
            <PinIcon size={13} />
            <span>
              {order.address?.house}
              {order.address?.area ? `, ${order.address.area}` : ""} · Surat · {DELIVERY_NOTE}
            </span>
          </div>

          {cancellable && (
            <div className="cancel-row" style={{ marginTop: 12 }}>
              <div className="muted" style={{ fontSize: 11.5 }}>
                Free cancellation — {Math.floor(minsLeft / 60)}h {minsLeft % 60}m left
              </div>
              <button
                type="button"
                className="btn btn-danger-ghost btn-sm"
                disabled={busy}
                onClick={() => onCancel(order)}
              >
                Cancel Order
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default function ProfilePage() {
  const { session, profile, isAdmin, theme, toggleTheme, requireAuth, pushToast, fetchProfile, signOut } = useApp();
  const router = useRouter();
  const [addresses, setAddresses] = useState(null);
  const [editing, setEditing] = useState(null);
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const [orders, setOrders] = useState(null);
  const [myListings, setMyListings] = useState([]);
  const [walletTxns, setWalletTxns] = useState([]);
  const [selectedOrder, setSelectedOrder] = useState(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [referrals, setReferrals] = useState([]);
  const [activeSection, setActiveSection] = useState(null);
  const [openFaq, setOpenFaq] = useState(null);

  // Delist / price revision modal state
  const [delistTarget, setDelistTarget] = useState(null);
  const [delistReason, setDelistReason] = useState("Want a higher payout price");
  const [wantedPrice, setWantedPrice] = useState("");

  const toggleSection = (key) =>
    setActiveSection((prev) => (prev === key ? null : key));

  useEffect(() => {
    const standalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      window.navigator.standalone === true;
    setIsInstalled(standalone);

    const params = new URLSearchParams(window.location.search);
    const refParam = (params.get("ref") || "").trim().toUpperCase();
    if (refParam) {
      localStorage.setItem("reshift_ref", refParam);
    }
  }, []);

  const loadUserData = async (uid) => {
    const [addrRes, ordRes, refRes, listRes, txnRes] = await Promise.all([
      supabase.from("addresses").select("*").eq("user_id", uid).order("created_at", { ascending: false }),
      supabase.from("orders").select("*").eq("user_id", uid).order("created_at", { ascending: false }),
      supabase.from("referrals").select("*").eq("referrer_id", uid).order("created_at", { ascending: false }),
      supabase.from("sell_requests").select("*").eq("user_id", uid).order("created_at", { ascending: false }),
      supabase.from("wallet_transactions").select("*").eq("user_id", uid).order("created_at", { ascending: false }).limit(25),
    ]);
    setAddresses(addrRes.data || []);
    setOrders(ordRes.data || []);
    setReferrals(refRes.data || []);
    setMyListings(listRes.data || []);
    setWalletTxns(txnRes.data || []);
  };

  useEffect(() => {
    if (!session?.user?.id) {
      setAddresses(null);
      setOrders(null);
      setReferrals([]);
      setMyListings([]);
      setWalletTxns([]);
      return;
    }
    loadUserData(session.user.id);
  }, [session?.user?.id]);

  const handleInstallApp = async () => {
    const promptEvent = window.__reshiftInstallPrompt;
    if (promptEvent) {
      promptEvent.prompt();
      const choice = await promptEvent.userChoice;
      if (choice.outcome === "accepted") {
        setIsInstalled(true);
        localStorage.setItem("reshift_install_never", "1");
        pushToast("ReShift App installed!", "success");
      }
      window.__reshiftInstallPrompt = null;
    } else {
      alert(
        "To add ReShift to your Home Screen:\n\n1. Open browser menu (⋮ on Android or Share on iPhone)\n2. Tap \"Add to Home Screen\" or \"Install App\""
      );
    }
  };

  const resellBook = (item) => {
    setSelectedOrder(null);
    const credit = calcBuybackCredit(item.selling_price, item.condition_grade || "Good");
    const qs = new URLSearchParams({
      title: item.title || "",
      author: item.author || "",
      language: item.language || "English",
      buyback: "1",
      book_code: item.book_code || "",
      prev_cond: item.condition_grade || "Good",
      credit: String(credit),
    });
    if (item.printed_mrp) qs.set("mrp", String(Math.round(item.printed_mrp)));
    router.push(`/sell?${qs.toString()}`);
  };

  const cancelOrder = async (o) => {
    setBusy(true);
    const { data, error } = await supabase.rpc("cancel_order", { p_order_id: o.id });
    setBusy(false);
    if (error) {
      pushToast(error.message, "error");
      return;
    }
    pushToast(`Order ${data} cancelled — wallet refunded`, "success");
    setSelectedOrder(null);
    await loadUserData(session.user.id);
    await fetchProfile(session.user.id);
  };

  const submitDelistRequest = async (e) => {
    e.preventDefault();
    if (!delistTarget || busy) return;
    setBusy(true);
    const reqPriceNum =
      delistReason === "Want a higher payout price" && Number(wantedPrice) > 0
        ? Number(wantedPrice)
        : null;

    const { error } = await supabase
      .from("sell_requests")
      .update({
        status: "Delist Requested",
        delist_reason: delistReason,
        requested_price: reqPriceNum,
        delist_status: "Pending Admin Review",
      })
      .eq("id", delistTarget.id)
      .eq("user_id", session.user.id);

    setBusy(false);
    if (error) {
      pushToast(error.message, "error");
      return;
    }
    pushToast("Request sent to ReShift team!", "success");
    setDelistTarget(null);
    setWantedPrice("");
    await loadUserData(session.user.id);
  };

  const acceptFinalAdminOffer = async (listing) => {
    if (!listing || busy) return;
    setBusy(true);
    const nextPayout = Number(listing.admin_final_price || listing.payout);
    const { error } = await supabase
      .from("sell_requests")
      .update({
        status: "Approved - Ready for Pickup",
        payout: nextPayout,
        delist_status: "Accepted Final Price",
        admin_note: null,
      })
      .eq("id", listing.id)
      .eq("user_id", session.user.id);

    setBusy(false);
    if (error) {
      pushToast(error.message, "error");
      return;
    }
    pushToast(`Kept live at ${inr(nextPayout)}!`, "success");
    await loadUserData(session.user.id);
  };

  const confirmFinalDelist = async (listing) => {
    if (!listing || busy) return;
    setBusy(true);
    if (listing.published_book_id) {
      await supabase.from("books").update({ status: "Archived" }).eq("id", listing.published_book_id);
    }
    const { error } = await supabase
      .from("sell_requests")
      .update({
        status: "Rejected",
        delist_status: "Delisted",
        offer_reason: `Unlisted by seller (${listing.delist_reason || "Seller choice"})`,
      })
      .eq("id", listing.id)
      .eq("user_id", session.user.id);

    setBusy(false);
    if (error) {
      pushToast(error.message, "error");
      return;
    }
    pushToast("Book removed from catalog", "success");
    await loadUserData(session.user.id);
  };

  if (!session) {
    return (
      <main className="page">
        <div className="eyebrow">Profile</div>
        <h1 className="page-title">Reader Account</h1>
        <p className="page-sub">Sign in to manage your orders, saved addresses, and wallet.</p>
        <div className="panel center">
          <div className="empty" style={{ padding: "18px 0" }}>
            <div className="empty-icon"><ProfileIcon size={26} /></div>
            <div className="empty-title">Sign in to continue</div>
            <button
              className="btn btn-primary mt-14"
              onClick={() => requireAuth("signup", { type: "navigate", path: "/profile" })}
            >
              Sign In / Sign Up
            </button>
          </div>
        </div>
      </main>
    );
  }

  const initial = (profile?.full_name || "R").trim().charAt(0).toUpperCase();
  const refCode =
    profile?.referral_code ||
    `REF${(profile?.user_code || "101").replace(/\D/g, "")}`;
  const shareUrl = `https://reshift-surat.vercel.app/?ref=${refCode}`;
  const refEarned = referrals.reduce(
    (sum, r) =>
      sum +
      (r.signup_credited ? Number(r.signup_bonus || 15) : 0) +
      (r.order_credited ? Number(r.order_bonus || 35) : 0),
    0
  );

  const shareReferral = () => {
    const text =
      `Hey! Buy & sell pre-loved books in Surat at up to 60% off on ReShift.\n\n` +
      `Use my referral code *${refCode}* on signup and get *₹25 instant wallet bonus*:\n${shareUrl}`;
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, "_blank", "noopener,noreferrer");
  };

  const copyRefCode = () => {
    navigator.clipboard?.writeText(refCode);
    pushToast(`Copied ${refCode}`, "success");
  };

  const supportMsg = encodeURIComponent(
    `Hello ReShift Support,\nName: ${profile?.full_name || "Reader"}\nAccount ID: ${profile?.user_code || "USR-—"}\nHow can we help: `
  );

  const set = (k) => (e) => setEditing((a) => ({ ...a, [k]: e.target.value }));

  const validate = () => {
    const errs = {};
    if (!editing.house.trim()) errs.house = "House / Flat / Shop No. is required";
    if (!editing.area) errs.area = "Select an area";
    if (!PINCODE_RE.test(editing.pincode.trim()))
      errs.pincode = "Enter a valid 6-digit pincode";
    setErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const saveAddress = async (e) => {
    e.preventDefault();
    if (!validate() || busy) return;
    setBusy(true);
    const payload = {
      user_id: session.user.id,
      house: editing.house.trim(),
      apartment: editing.apartment.trim() || null,
      street: editing.street.trim() || null,
      area: editing.area,
      pincode: editing.pincode.trim(),
    };
    const { error } = editing.id
      ? await supabase.from("addresses").update(payload).eq("id", editing.id).eq("user_id", session.user.id)
      : await supabase.from("addresses").insert(payload);
    setBusy(false);
    if (error) {
      pushToast(error.message, "error");
      return;
    }
    await loadUserData(session.user.id);
    setEditing(null);
    pushToast(editing.id ? "Address updated" : "Address saved", "success");
  };

  const deleteAddress = async (addr) => {
    const { error } = await supabase
      .from("addresses")
      .delete()
      .eq("id", addr.id)
      .eq("user_id", session.user.id);
    if (error) {
      pushToast(error.message, "error");
      return;
    }
    setAddresses((a) => a.filter((x) => x.id !== addr.id));
    pushToast("Address removed", "success");
  };

  const addrLine = (a) => (
    <>
      <strong>{a.house}</strong>
      {a.apartment ? `, ${a.apartment}` : ""}
      {a.street ? `, ${a.street}` : ""}
      <br />
      {a.area}, Surat, Gujarat — {a.pincode}
    </>
  );

  return (
    <main className="page">
      <div className="eyebrow">Account</div>
      <h1 className="page-title">Profile</h1>

      <div className="panel fade-in">
        <div className="profile-head">
          <div
            className="avatar"
            style={{
              background: "var(--emerald-soft)",
              color: "var(--emerald)",
              border: "1.5px solid var(--emerald)",
            }}
          >
            {initial}
          </div>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontWeight: 700, fontSize: 16.5 }}>{profile?.full_name || "Reader"}</div>
            <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 5, flexWrap: "wrap" }}>
              <span className="user-code-badge">{profile?.user_code || "USR-…"}</span>
              <span className="meta-line" style={{ marginTop: 0 }}>
                {profile?.mobile ? `+91 ${profile.mobile}` : profile?.email}
              </span>
            </div>
          </div>
        </div>
      </div>

      {isAdmin && (
        <div
          className="panel"
          style={{
            padding: "13px 16px",
            borderColor: "var(--emerald)",
            background: "var(--emerald-soft)",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
            <div>
              <strong style={{ fontSize: 14, display: "block" }}>Admin Dashboard</strong>
              <span className="muted" style={{ fontSize: 11.5 }}>
                Manage books, sell requests, orders &amp; offers
              </span>
            </div>
            <button
              type="button"
              className="btn btn-emerald btn-sm"
              onClick={() => router.push("/admin")}
            >
              Open Admin
            </button>
          </div>
        </div>
      )}

      {/* 1. My Orders */}
      <div className="panel">
        <AccordionHeader
          icon={<CartIcon size={18} />}
          title="My Orders"
          subtitle={
            orders === null
              ? "Loading…"
              : orders.length === 0
                ? "No orders placed yet"
                : `${orders.length} order${orders.length > 1 ? "s" : ""} · Tap any order for details`
          }
          badge={orders?.length ? <span className="chip">{orders.length}</span> : null}
          open={activeSection === "orders"}
          onToggle={() => toggleSection("orders")}
        />

        {activeSection === "orders" && (
          <div className="fade-in" style={{ marginTop: 14, paddingTop: 14, borderTop: "1px solid var(--line)" }}>
            {orders === null ? (
              <PanelSkeleton lines={2} />
            ) : orders.length === 0 ? (
              <div className="empty" style={{ padding: "12px 0" }}>
                <div className="empty-title">No orders yet</div>
                <p>Free doorstep delivery across Surat in 5–7 working days.</p>
              </div>
            ) : (
              <div className="listing-rows">
                {orders.map((o) => {
                  const cls =
                    o.status === "Delivered"
                      ? "credited"
                      : o.status === "Out for Delivery"
                        ? "counter"
                        : o.status === "Cancelled"
                          ? "rejected"
                          : "pending";
                  const items = Array.isArray(o.items) ? o.items : [];
                  const firstTitle = items[0]?.title || `Order ${o.order_code}`;
                  const extraCount = items.length > 1 ? ` +${items.length - 1} more` : "";
                  return (
                    <button
                      type="button"
                      key={o.id}
                      className="listing-row"
                      onClick={() => setSelectedOrder(o)}
                    >
                      <span className="listing-thumb listing-thumb-initial">
                        {firstTitle.charAt(0).toUpperCase()}
                      </span>
                      <span className="listing-main">
                        <span className="listing-row-title">
                          {firstTitle}{extraCount}
                        </span>
                        <span className="listing-row-meta">
                          {o.order_code} ·{" "}
                          {new Date(o.created_at).toLocaleDateString("en-IN", {
                            day: "numeric",
                            month: "short",
                          })}
                        </span>
                      </span>
                      <span className="listing-right">
                        <span className="listing-payout">{inr(o.payable)}</span>
                        <span className={`sr-badge ${cls}`}>{o.status}</span>
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>

      {/* 2. My Listings (Sell Requests + Delist / Price Revision) */}
      <div className="panel">
        <AccordionHeader
          icon={<SellIcon size={18} />}
          title="My Book Listings"
          subtitle={
            myListings.length === 0
              ? "No books submitted for selling yet"
              : `${myListings.length} listing${myListings.length > 1 ? "s" : ""} · Manage or request delist`
          }
          badge={myListings.length ? <span className="chip">{myListings.length}</span> : null}
          open={activeSection === "listings"}
          onToggle={() => toggleSection("listings")}
        />

        {activeSection === "listings" && (
          <div className="fade-in" style={{ marginTop: 14, paddingTop: 14, borderTop: "1px solid var(--line)" }}>
            {myListings.length === 0 ? (
              <div className="empty" style={{ padding: "12px 0" }}>
                <p>You haven&apos;t listed any books yet.</p>
                <button type="button" className="btn btn-emerald btn-sm mt-8" onClick={() => router.push("/sell")}>
                  Sell a Book
                </button>
              </div>
            ) : (
              myListings.map((item) => {
                const isLive =
                  item.status === "Approved - Ready for Pickup" ||
                  item.status === "Approved - Wallet Credited";
                const hasAdminCounter =
                  item.status === "Delist Requested" &&
                  (item.delist_status === "Final Offer Sent" || item.delist_status === "Price Declined");

                return (
                  <div className="req-card" key={item.id} style={{ marginBottom: 10 }}>
                    <div className="listing-head">
                      <div>
                        <strong style={{ fontSize: 14 }}>{item.title}</strong>
                        <div className="inv-author">
                          {item.author} · {item.condition_grade} · Payout: <strong>{inr(item.payout)}</strong>
                        </div>
                      </div>
                      <span className="sr-badge pending">{item.status}</span>
                    </div>

                    {isLive && (
                      <div className="meta-line" style={{ marginTop: 6 }}>
                        Live on catalog — we will schedule pickup as soon as a buyer orders and inform you first.
                      </div>
                    )}

                    {item.admin_note && (
                      <div className="offer-box mt-8" style={{ fontSize: 12.5 }}>
                        <strong>ReShift Update:</strong> {item.admin_note}
                        {Number(item.admin_final_price) > 0 && (
                          <> · Final Offer: <strong>{inr(item.admin_final_price)}</strong></>
                        )}
                      </div>
                    )}

                    {hasAdminCounter ? (
                      <div className="action-btn-row">
                        {Number(item.admin_final_price) > 0 && (
                          <button
                            type="button"
                            className="btn btn-emerald btn-sm"
                            disabled={busy}
                            onClick={() => acceptFinalAdminOffer(item)}
                          >
                            Accept {inr(item.admin_final_price)} &amp; Keep Live
                          </button>
                        )}
                        <button
                          type="button"
                          className="btn btn-danger-ghost btn-sm"
                          disabled={busy}
                          onClick={() => confirmFinalDelist(item)}
                        >
                          Confirm Final Delist
                        </button>
                      </div>
                    ) : (
                      isLive && (
                        <div style={{ marginTop: 8 }}>
                          <button
                            type="button"
                            className="manual-link"
                            onClick={() => {
                              setDelistTarget(item);
                              setDelistReason("Want a higher payout price");
                              setWantedPrice("");
                            }}
                          >
                            Request Delist / Price Revision →
                          </button>
                        </div>
                      )
                    )}
                  </div>
                );
              })
            )}
          </div>
        )}
      </div>

      {/* 3. Wallet History */}
      <div className="panel">
        <AccordionHeader
          icon={<WalletIcon size={18} />}
          title="Wallet Balance & History"
          subtitle={`Current Balance: ${inr(profile?.wallet_balance || 0)} · ${walletTxns.length} recent entries`}
          badge={<span className="chip emerald" style={{ fontSize: 10.5 }}>{inr(profile?.wallet_balance || 0)}</span>}
          open={activeSection === "wallet_hist"}
          onToggle={() => toggleSection("wallet_hist")}
        />

        {activeSection === "wallet_hist" && (
          <div className="fade-in" style={{ marginTop: 14, paddingTop: 14, borderTop: "1px solid var(--line)" }}>
            {walletTxns.length === 0 ? (
              <p className="meta-line">No wallet transactions logged yet.</p>
            ) : (
              walletTxns.map((t) => (
                <div
                  key={t.id}
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    padding: "8px 0",
                    borderBottom: "1px solid var(--line-soft)",
                    gap: 10,
                  }}
                >
                  <div>
                    <div style={{ fontSize: 13, fontWeight: 600 }}>{t.reason}</div>
                    <div className="meta-line">
                      {new Date(t.created_at).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}
                    </div>
                  </div>
                  <strong style={{ color: t.type === "credit" ? "var(--emerald-deep)" : "#dc2626" }}>
                    {t.type === "credit" ? "+" : "−"} {inr(t.amount)}
                  </strong>
                </div>
              ))
            )}
          </div>
        )}
      </div>

      {/* 4. Refer & Earn */}
      <div className="panel">
        <AccordionHeader
          icon={<span style={{ fontSize: 16, fontWeight: 800 }}>₹</span>}
          title="Refer & Earn"
          subtitle={
            referrals.length > 0
              ? `${referrals.length} invited · ${inr(refEarned)} earned`
              : "Invite friends & earn wallet rewards"
          }
          badge={<span className="chip emerald" style={{ fontSize: 10.5 }}>Invite Friends</span>}
          open={activeSection === "refer"}
          onToggle={() => toggleSection("refer")}
        />

        {activeSection === "refer" && (
          <div className="fade-in" style={{ marginTop: 14, paddingTop: 14, borderTop: "1px solid var(--line)" }}>
            <p className="meta-line" style={{ marginBottom: 12 }}>
              Share your code with friends — bonuses credit automatically once their first order is delivered.
            </p>
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 10,
                padding: "10px 12px",
                borderRadius: 10,
                background: "var(--emerald-soft)",
                border: "1px dashed var(--emerald)",
                flexWrap: "wrap",
              }}
            >
              <div>
                <div className="muted" style={{ fontSize: 11 }}>Your Code</div>
                <strong style={{ fontSize: 15, letterSpacing: 0.5 }}>{refCode}</strong>
              </div>
              <div style={{ display: "flex", gap: 8 }}>
                <button type="button" className="btn btn-ghost btn-sm" onClick={copyRefCode}>
                  Copy
                </button>
                <button type="button" className="btn btn-emerald btn-sm" onClick={shareReferral}>
                  <ChatIcon size={14} /> Share
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* 5. Saved Addresses */}
      <div className="panel">
        <AccordionHeader
          icon={<PinIcon size={18} />}
          title="Saved Addresses"
          subtitle={
            addresses === null
              ? "Loading…"
              : addresses.length === 0
                ? "Add a Surat address for delivery & pickup"
                : `${addresses[0].house}, ${addresses[0].area}`
          }
          badge={addresses?.length ? <span className="chip">{addresses.length}</span> : null}
          open={activeSection === "address"}
          onToggle={() => toggleSection("address")}
        />

        {activeSection === "address" && (
          <div className="fade-in" style={{ marginTop: 14, paddingTop: 14, borderTop: "1px solid var(--line)" }}>
            {addresses === null ? (
              <PanelSkeleton lines={2} />
            ) : addresses.length === 0 ? (
              <div className="empty" style={{ padding: "12px 0" }}>
                <p>No address saved yet.</p>
                <button
                  className="btn btn-emerald btn-sm mt-8"
                  onClick={() => { setEditing(EMPTY_ADDR); setErrors({}); }}
                >
                  <PlusIcon size={15} /> Add Address
                </button>
              </div>
            ) : (
              <>
                {addresses.map((a) => (
                  <div
                    key={a.id}
                    style={{
                      display: "flex",
                      gap: 12,
                      alignItems: "flex-start",
                      padding: "10px 0",
                      borderBottom: "1px solid var(--line-soft)",
                    }}
                  >
                    <div className="addr-line" style={{ flex: 1 }}>{addrLine(a)}</div>
                    <div style={{ display: "flex", gap: 6 }}>
                      <button
                        className="mini-btn"
                        aria-label="Edit address"
                        onClick={() => { setEditing({ ...a }); setErrors({}); }}
                      >
                        <EditIcon size={15} />
                      </button>
                      <button
                        className="mini-btn"
                        aria-label="Remove address"
                        onClick={() => deleteAddress(a)}
                      >
                        <CloseIcon size={15} />
                      </button>
                    </div>
                  </div>
                ))}
                {!editing && (
                  <button
                    className="btn btn-ghost btn-sm mt-14"
                    onClick={() => { setEditing(EMPTY_ADDR); setErrors({}); }}
                  >
                    <PlusIcon size={15} /> Add New Address
                  </button>
                )}
              </>
            )}

            {editing && (
              <form
                onSubmit={saveAddress}
                noValidate
                className="fade-in"
                style={{ marginTop: 14, borderTop: "1px solid var(--line)", paddingTop: 14 }}
              >
                <div className="field">
                  <label htmlFor="ad-house">House / Flat / Shop No.</label>
                  <input
                    id="ad-house"
                    value={editing.house}
                    onChange={set("house")}
                    placeholder="e.g. B-402, Shop 12"
                    className={errors.house ? "err" : ""}
                  />
                  {errors.house && <div className="err-msg">{errors.house}</div>}
                </div>
                <div className="field">
                  <label htmlFor="ad-apt">Apartment / Society / Building</label>
                  <input
                    id="ad-apt"
                    value={editing.apartment || ""}
                    onChange={set("apartment")}
                    placeholder="e.g. Shivalik Heights"
                  />
                </div>
                <div className="field">
                  <label htmlFor="ad-street">Street / Landmark</label>
                  <input
                    id="ad-street"
                    value={editing.street || ""}
                    onChange={set("street")}
                    placeholder="e.g. Near Ram Setu Chowk"
                  />
                </div>
                <div className="field-row">
                  <div className="field">
                    <label htmlFor="ad-area">Area / Locality</label>
                    <select
                      id="ad-area"
                      value={editing.area}
                      onChange={set("area")}
                      className={errors.area ? "err" : ""}
                    >
                      {SURAT_AREAS.map((a) => <option key={a}>{a}</option>)}
                    </select>
                    {errors.area && <div className="err-msg">{errors.area}</div>}
                  </div>
                  <div className="field">
                    <label htmlFor="ad-pin">Pincode</label>
                    <input
                      id="ad-pin"
                      value={editing.pincode}
                      onChange={set("pincode")}
                      inputMode="numeric"
                      maxLength={6}
                      placeholder="6-digit pincode"
                      className={errors.pincode ? "err" : ""}
                    />
                    {errors.pincode && <div className="err-msg">{errors.pincode}</div>}
                  </div>
                </div>
                <div style={{ display: "flex", gap: 10 }}>
                  <button className="btn btn-emerald" style={{ flex: 1 }} disabled={busy}>
                    {busy ? "Saving…" : editing.id ? "Update" : "Save Address"}
                  </button>
                  <button type="button" className="btn btn-ghost" onClick={() => setEditing(null)}>
                    Cancel
                  </button>
                </div>
              </form>
            )}
          </div>
        )}
      </div>

      {/* 6. Help & Support */}
      <div className="panel">
        <AccordionHeader
          icon={<ChatIcon size={18} />}
          title="Help & Support"
          subtitle="FAQs & direct WhatsApp assistance"
          open={activeSection === "support"}
          onToggle={() => toggleSection("support")}
        />

        {activeSection === "support" && (
          <div className="fade-in" style={{ marginTop: 14, paddingTop: 14, borderTop: "1px solid var(--line)" }}>
            <div style={{ marginBottom: 14 }}>
              {FAQS.map((f, idx) => (
                <div key={idx} style={{ borderBottom: "1px solid var(--line-soft)", padding: "9px 0" }}>
                  <button
                    type="button"
                    onClick={() => setOpenFaq(openFaq === idx ? null : idx)}
                    style={{
                      width: "100%",
                      background: "none",
                      border: "none",
                      padding: 0,
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      textAlign: "left",
                      fontWeight: 650,
                      fontSize: 13.5,
                      color: "var(--ink)",
                      cursor: "pointer",
                    }}
                  >
                    <span>{f.q}</span>
                    <span style={{ fontSize: 15, marginLeft: 8 }}>{openFaq === idx ? "−" : "+"}</span>
                  </button>
                  {openFaq === idx && (
                    <p className="meta-line" style={{ marginTop: 6, lineHeight: 1.45 }}>
                      {f.a}
                    </p>
                  )}
                </div>
              ))}
            </div>

            <a
              href={`https://wa.me/${SUPPORT_WA}?text=${supportMsg}`}
              target="_blank"
              rel="noopener noreferrer"
              className="btn btn-emerald btn-block"
            >
              <ChatIcon size={16} /> Connect on WhatsApp
            </a>
            <div className="hint" style={{ textAlign: "center", marginTop: 6 }}>
              Dedicated reader support · Typically replies within a few hours
            </div>
          </div>
        )}
      </div>

      {/* 7. Appearance */}
      <div className="panel" style={{ padding: "12px 16px" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            {theme === "dark" ? <SunIcon size={17} /> : <MoonIcon size={17} />}
            <span style={{ fontSize: 13.5, fontWeight: 600 }}>
              Appearance ({theme === "dark" ? "Dark Mode" : "Light Mode"})
            </span>
          </div>
          <button type="button" className="btn btn-ghost btn-sm" onClick={toggleTheme}>
            {theme === "dark" ? "Switch to Light" : "Switch to Dark"}
          </button>
        </div>
      </div>

      {!isInstalled && (
        <div className="panel" style={{ padding: "12px 16px" }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <DownloadIcon size={17} />
              <span style={{ fontSize: 13.5, fontWeight: 600 }}>Install ReShift App</span>
            </div>
            <button type="button" className="btn btn-ghost btn-sm" onClick={handleInstallApp}>
              Install
            </button>
          </div>
        </div>
      )}

      <button className="btn btn-danger-ghost btn-block mt-14" onClick={signOut}>
        <LogoutIcon size={17} /> Sign Out
      </button>

      <OrderDetailModal
        order={selectedOrder}
        busy={busy}
        onClose={() => setSelectedOrder(null)}
        onResell={resellBook}
        onCancel={cancelOrder}
      />

      {delistTarget && (
        <div className="overlay open" onClick={() => setDelistTarget(null)} role="dialog" aria-modal="true">
          <div className="sheet" onClick={(e) => e.stopPropagation()}>
            <div className="sheet-handle" />
            <button className="sheet-close" onClick={() => setDelistTarget(null)} aria-label="Close">
              <CloseIcon size={17} />
            </button>
            <div className="auth-body">
              <div className="eyebrow">Listing Request</div>
              <h2 className="auth-title" style={{ marginBottom: 8 }}>{delistTarget.title}</h2>
              <p className="meta-line" style={{ marginBottom: 12 }}>
                Current payout: <strong>{inr(delistTarget.payout)}</strong>. Choose why you want to delist or revise price:
              </p>
              <form onSubmit={submitDelistRequest}>
                <div className="field">
                  <label htmlFor="dl-reason">Reason</label>
                  <select id="dl-reason" value={delistReason} onChange={(e) => setDelistReason(e.target.value)}>
                    <option value="Want a higher payout price">Want a higher payout price</option>
                    <option value="Sold elsewhere / Kept for self">Sold elsewhere / Kept for self</option>
                    <option value="Changed my mind">Changed my mind</option>
                  </select>
                </div>
                {delistReason === "Want a higher payout price" && (
                  <div className="field">
                    <label htmlFor="dl-price">Your Expected Payout Price (₹)</label>
                    <input
                      id="dl-price"
                      value={wantedPrice}
                      onChange={(e) => setWantedPrice(e.target.value.replace(/\D/g, ""))}
                      inputMode="numeric"
                      placeholder="e.g. 120"
                    />
                  </div>
                )}
                <button type="submit" className="btn btn-emerald btn-block" disabled={busy}>
                  {busy ? "Sending…" : "Submit Request"}
                </button>
              </form>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
