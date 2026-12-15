"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { useApp } from "@/lib/AppContext";
import { inr, MIN_ORDER_TOTAL, SURAT_AREAS, PINCODE_RE, DELIVERY_NOTE } from "@/lib/constants";
import {
  CartIcon,
  CloseIcon,
  ShieldIcon,
  PinIcon,
  WalletIcon,
  CheckIcon,
} from "./Icons";

const EMPTY_ADDR = { house: "", apartment: "", street: "", area: "Varachha", pincode: "" };

export default function CartDrawer() {
  const {
    cartOpen,
    setCartOpen,
    cart,
    removeFromCart,
    clearCart,
    session,
    walletBalance,
    refreshProfile,
    setAuthModal,
    pushToast,
  } = useApp();
  const router = useRouter();

  const [checkoutView, setCheckoutView] = useState(false);
  const [address, setAddress] = useState(null);
  const [addrForm, setAddrForm] = useState(EMPTY_ADDR);
  const [showAddrForm, setShowAddrForm] = useState(false);
  const [highlightSaveAddress, setHighlightSaveAddress] = useState(false);
  const [useWallet, setUseWallet] = useState(false);
  const [placing, setPlacing] = useState(false);
  const [placed, setPlaced] = useState(null);
  const [couponInput, setCouponInput] = useState("");
  const [coupon, setCoupon] = useState(null);
  const [couponErr, setCouponErr] = useState("");
  const [couponBusy, setCouponBusy] = useState(false);
  const [publicCoupons, setPublicCoupons] = useState([]);
  const [usedCodes, setUsedCodes] = useState([]);

  useEffect(() => {
    document.body.classList.toggle("modal-open", cartOpen);
    return () => document.body.classList.remove("modal-open");
  }, [cartOpen]);

  useEffect(() => {
    if (!cartOpen) return;

    supabase
      .from("coupons")
      .select("code, discount_amount, min_order")
      .eq("active", true)
      .eq("is_public", true)
      .order("min_order", { ascending: true })
      .then(({ data }) => setPublicCoupons(data || []));

    if (session) {
      setCheckoutView(false);
      setPlaced(null);
      setHighlightSaveAddress(false);
      supabase
        .from("addresses")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(1)
        .then(({ data }) => {
          setAddress(data?.[0] || null);
          setShowAddrForm(!data?.[0]);
        });

      Promise.all([
        supabase
          .from("coupon_redemptions")
          .select("coupon_code")
          .eq("user_id", session.user.id),
        supabase
          .from("orders")
          .select("coupon_code, status")
          .eq("user_id", session.user.id)
          .not("coupon_code", "is", null)
          .neq("status", "Cancelled"),
      ]).then(([redRes, ordRes]) => {
        const codes = new Set();
        (redRes.data || []).forEach((r) => r.coupon_code && codes.add(r.coupon_code.toUpperCase()));
        (ordRes.data || []).forEach((o) => o.coupon_code && codes.add(o.coupon_code.toUpperCase()));
        setUsedCodes([...codes]);
      });
    } else {
      setUsedCodes([]);
    }
  }, [cartOpen, session]);

  const safeCart = Array.isArray(cart) ? cart : [];
  const total = Math.round(safeCart.reduce((s, b) => s + Number(b.selling_price), 0));
  const saved = Math.round(
    safeCart.reduce((s, b) => s + (Number(b.printed_mrp) - Number(b.selling_price)), 0)
  );
  const belowMin = total < MIN_ORDER_TOTAL;
  const needMore = Math.max(0, MIN_ORDER_TOTAL - total);

  useEffect(() => {
    if (coupon && total < Number(coupon.min_order)) {
      const code = coupon.code;
      const minOrd = coupon.min_order;
      setCoupon(null);
      setCouponErr(`${code} removed — requires minimum order of ${inr(minOrd)}`);
    }
  }, [total, coupon]);

  if (!cartOpen) return null;

  const isCouponValidNow = coupon && total >= Number(coupon.min_order);
  const couponDiscount = isCouponValidNow
    ? Math.min(Math.round(Number(coupon.discount_amount)), total)
    : 0;
  const afterCoupon = Math.max(0, total - couponDiscount);

  const availWallet = Number(walletBalance || 0);
  const walletApplied =
    session && useWallet && availWallet > 0
      ? Math.min(availWallet, afterCoupon)
      : 0;
  const payable = Math.max(0, afterCoupon - walletApplied);

  const hasDraftAddressTyped = Boolean(
    addrForm.house.trim() || addrForm.apartment.trim() || addrForm.street.trim() || addrForm.pincode.trim()
  );

  const applyCoupon = async (overrideCode = null) => {
    const code = (overrideCode || couponInput).trim().toUpperCase();
    setCouponErr("");
    if (!code) {
      setCouponErr("Enter a coupon code first");
      return;
    }
    if (!session) {
      setAuthModal("login");
      pushToast("Sign in first to apply a coupon code", "info");
      return;
    }
    if (overrideCode) setCouponInput(code);

    if (usedCodes.includes(code)) {
      setCoupon(null);
      setCouponErr(`You have already used "${code}" once`);
      return;
    }

    setCouponBusy(true);
    const [{ data, error }, { data: existingRed }, { data: existingOrd }] = await Promise.all([
      supabase
        .from("coupons")
        .select("code, discount_amount, min_order, active")
        .eq("code", code)
        .maybeSingle(),
      supabase
        .from("coupon_redemptions")
        .select("id")
        .eq("user_id", session.user.id)
        .eq("coupon_code", code)
        .limit(1),
      supabase
        .from("orders")
        .select("id")
        .eq("user_id", session.user.id)
        .eq("coupon_code", code)
        .neq("status", "Cancelled")
        .limit(1),
    ]);
    setCouponBusy(false);

    if (error || !data || !data.active) {
      setCoupon(null);
      setCouponErr(`Coupon "${code}" is not valid`);
      return;
    }
    if ((existingRed && existingRed.length > 0) || (existingOrd && existingOrd.length > 0)) {
      setUsedCodes((prev) => (prev.includes(code) ? prev : [...prev, code]));
      setCoupon(null);
      setCouponErr(`You have already used "${code}" — each coupon can only be used once`);
      return;
    }
    if (total < Number(data.min_order)) {
      setCoupon(null);
      setCouponErr(
        `${code} needs a minimum order of ${inr(data.min_order)} — add ${inr(Math.max(0, Number(data.min_order) - total))} more`
      );
      return;
    }
    setCoupon(data);
    pushToast(`${code} applied — ${inr(data.discount_amount)} off`, "success");
  };

  const removeCoupon = () => {
    setCoupon(null);
    setCouponErr("");
    setCouponInput("");
  };

  const openCheckout = () => {
    if (!session) {
      setAuthModal("login");
      pushToast("Sign in to checkout with your saved address", "info");
      return;
    }
    setHighlightSaveAddress(false);
    setCheckoutView(true);
  };

  const saveInlineAddress = async () => {
    const errs =
      !addrForm.house.trim() || !PINCODE_RE.test(addrForm.pincode.trim());
    if (errs) {
      setHighlightSaveAddress(true);
      pushToast("Enter your house / flat no. and a valid 6-digit pincode, then tap Save Address", "error");
      return null;
    }
    const { data, error } = await supabase
      .from("addresses")
      .insert({
        user_id: session.user.id,
        house: addrForm.house.trim(),
        apartment: addrForm.apartment.trim() || null,
        street: addrForm.street.trim() || null,
        area: addrForm.area,
        pincode: addrForm.pincode.trim(),
      })
      .select("*")
      .single();
    if (error) {
      pushToast(error.message, "error");
      return null;
    }
    setAddress(data);
    setAddrForm(EMPTY_ADDR);
    setShowAddrForm(false);
    setHighlightSaveAddress(false);
    pushToast("Address saved to your profile", "success");
    return data;
  };

  const submitOrderWithAddress = async (targetAddress) => {
    const activeAddr = targetAddress || address;
    if (!activeAddr) {
      setHighlightSaveAddress(true);
      pushToast(
        "Please tap 'Save Address' first so your delivery address is saved for this order.",
        "error"
      );
      return;
    }

    const appliedCode = isCouponValidNow ? coupon.code.toUpperCase() : null;
    if (appliedCode && usedCodes.includes(appliedCode)) {
      setCoupon(null);
      setCouponErr(`You have already used "${appliedCode}" once`);
      pushToast("This coupon has already been used on your account", "error");
      return;
    }

    setPlacing(true);
    const { data, error } = await supabase.rpc("place_order", {
      p_book_ids: safeCart.map((b) => b.id),
      p_address_id: activeAddr.id,
      p_use_wallet: useWallet && availWallet > 0,
      p_coupon_code: appliedCode,
    });
    if (error) {
      setPlacing(false);
      pushToast(error.message, "error");
      return;
    }

    if (appliedCode) {
      await supabase
        .from("coupon_redemptions")
        .upsert(
          {
            user_id: session.user.id,
            coupon_code: appliedCode,
            order_id: data?.id || null,
          },
          { onConflict: "user_id,coupon_code" }
        );
      setUsedCodes((prev) => (prev.includes(appliedCode) ? prev : [...prev, appliedCode]));
    }

    setPlacing(false);
    clearCart();
    setCoupon(null);
    setCouponInput("");
    setUseWallet(false);
    if (typeof refreshProfile === "function") {
      refreshProfile();
    }
    setPlaced(data);
    pushToast(`Order ${data.order_code} placed — delivery in 5–7 working days`, "success");
  };

  const placeOrder = async () => {
    if (!address || showAddrForm) {
      setHighlightSaveAddress(true);
      pushToast(
        "Please tap 'Save Address' first so your delivery address is saved for this order.",
        "error"
      );
      return;
    }
    await submitOrderWithAddress(address);
  };

  const handleSaveAndPlaceOrder = async () => {
    const savedAddr = await saveInlineAddress();
    if (savedAddr?.id) {
      await submitOrderWithAddress(savedAddr);
    }
  };

  const availablePublicCoupons = publicCoupons.filter(
    (pc) => !usedCodes.includes((pc.code || "").toUpperCase())
  );

  return (
    <div className="overlay open" onClick={() => setCartOpen(false)} role="dialog" aria-modal="true" aria-label="Your cart">
      <div className="sheet" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-handle" />
        <button className="sheet-close" onClick={() => setCartOpen(false)} aria-label="Close cart">
          <CloseIcon size={17} />
        </button>

        <div style={{ padding: "16px 18px 0" }}>
          <div className="eyebrow">ReShift Cart</div>
          <h2 className="auth-title" style={{ display: "flex", alignItems: "center", gap: 9 }}>
            <CartIcon size={20} />
            {placed
              ? "Order confirmed"
              : checkoutView
                ? "Checkout"
                : safeCart.length > 0
                  ? `${safeCart.length} book${safeCart.length > 1 ? "s" : ""}`
                  : "Your cart"}
          </h2>
        </div>

        <div style={{ padding: "0 18px 22px" }}>
          {placed ? (
            <div className="empty">
              <div className="empty-icon" style={{ background: "var(--emerald-soft)", color: "var(--emerald-deep)" }}>
                <CheckIcon size={26} />
              </div>
              <div className="empty-title">Order {placed.order_code} placed</div>
              <p>
                {inr(placed.payable)} payable by Cash/UPI on delivery
                {placed.coupon_discount > 0 ? ` · ${inr(placed.coupon_discount)} coupon discount` : ""}
                {placed.wallet_applied > 0 ? ` · ${inr(placed.wallet_applied)} redeemed from your wallet` : ""}.
                {DELIVERY_NOTE} — your books are reserved; see the full order in your Profile.
              </p>
              <button className="btn btn-emerald btn-sm mt-8" onClick={() => { setCartOpen(false); router.push("/profile"); }}>
                View My Orders
              </button>
            </div>
          ) : safeCart.length === 0 ? (
            <div className="empty">
              <div className="empty-icon"><CartIcon size={24} /></div>
              <div className="empty-title">Your cart is empty</div>
              <p>Tap any book to see its savings breakdown and add it here.</p>
            </div>
          ) : (
            <>
              {safeCart.map((b) => (
                <div className="cart-item" key={b.id}>
                  {b.cover_url && <img src={b.cover_url} alt="" />}
                  <div className="cart-item-info">
                    <div className="t">{b.title}</div>
                    <div className="a">{b.author} · {b.language || "English"} · {b.book_code}</div>
                    <div className="p">{inr(b.selling_price)} <span className="muted" style={{ textDecoration: "line-through", fontSize: 11, fontWeight: 500 }}>{inr(b.printed_mrp)}</span></div>
                  </div>
                  <button className="cart-remove" onClick={() => removeFromCart(b.id)} aria-label={`Remove ${b.title}`}>
                    <CloseIcon size={16} />
                  </button>
                </div>
              ))}

              {belowMin ? (
                <div className="min-order-box">
                  <div className="min-order-text">
                    Add <strong>{inr(needMore)}</strong> more to reach the ₹{MIN_ORDER_TOTAL} minimum order
                  </div>
                  <div className="min-order-bar">
                    <span style={{ width: `${Math.min(100, (total / MIN_ORDER_TOTAL) * 100)}%` }} />
                  </div>
                </div>
              ) : (
                <div className="min-order-box unlocked">
                  <CheckIcon size={14} /> Minimum met — {DELIVERY_NOTE}
                </div>
              )}

              <div className="coupon-box">
                {isCouponValidNow ? (
                  <div className="coupon-applied">
                    <CheckIcon size={15} />
                    <span className="coupon-code-tag">{coupon.code}</span>
                    <span className="muted" style={{ fontSize: 12 }}>
                      − {inr(couponDiscount)} applied
                    </span>
                    <button
                      type="button"
                      className="coupon-remove"
                      onClick={removeCoupon}
                      aria-label={`Remove coupon ${coupon.code}`}
                    >
                      <CloseIcon size={14} />
                    </button>
                  </div>
                ) : (
                  <>
                    <div className="coupon-row">
                      <input
                        value={couponInput}
                        onChange={(e) => { setCouponInput(e.target.value.toUpperCase()); setCouponErr(""); }}
                        placeholder="Enter coupon code"
                        aria-label="Coupon code"
                        className={couponErr ? "err" : ""}
                      />
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        disabled={couponBusy || !couponInput.trim()}
                        onClick={() => applyCoupon()}
                      >
                        {couponBusy ? "Checking…" : "Apply"}
                      </button>
                    </div>
                    {couponErr && <div className="err-msg">{couponErr}</div>}
                    {availablePublicCoupons.length > 0 && (
                      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 8 }}>
                        {availablePublicCoupons.map((pc) => (
                          <button
                            key={pc.code}
                            type="button"
                            className="chip-btn"
                            onClick={() => applyCoupon(pc.code)}
                            title={`Tap to apply ${pc.code} (1-time use)`}
                          >
                            <strong>{pc.code}</strong> · {inr(pc.discount_amount)} off on {inr(pc.min_order)}+
                          </button>
                        ))}
                      </div>
                    )}
                  </>
                )}
              </div>

              <div className="cart-summary">
                <div className="cart-line">
                  <span>Total Books</span>
                  <span><strong>{safeCart.length}</strong></span>
                </div>
                <div className="cart-line">
                  <span>Books Subtotal</span>
                  <span>{inr(total)}</span>
                </div>
                <div className="cart-line">
                  <span>You Saved (vs MRP)</span>
                  <span className="em">{inr(saved)}</span>
                </div>
                {couponDiscount > 0 && (
                  <div className="cart-line">
                    <span>Coupon Discount ({coupon.code})</span>
                    <span className="em">− {inr(couponDiscount)}</span>
                  </div>
                )}
                <div className="cart-line">
                  <span>Delivery (Surat)</span>
                  <span className="em">FREE</span>
                </div>

                {session && availWallet > 0 && (
                  <label className="wallet-switch-row">
                    <span style={{ display: "flex", alignItems: "center", gap: 7 }}>
                      <WalletIcon size={15} /> Apply ReShift Wallet ({inr(availWallet)} available)
                    </span>
                    <span className="switch">
                      <input
                        type="checkbox"
                        checked={useWallet}
                        onChange={(e) => setUseWallet(e.target.checked)}
                      />
                      <span className="slider" />
                    </span>
                  </label>
                )}
                {walletApplied > 0 && (
                  <div className="cart-line">
                    <span>Wallet Applied</span>
                    <span className="em">− {inr(walletApplied)}</span>
                  </div>
                )}
                <div className="cart-line grand">
                  <span>Net Payable</span>
                  <span>{inr(payable)}</span>
                </div>
                {checkoutView && (
                  <div className="hint" style={{ marginTop: 8 }}>
                    Payable by Cash/UPI at your door
                  </div>
                )}
              </div>

              {!checkoutView ? (
                <button
                  className="btn btn-emerald btn-block mt-14"
                  disabled={belowMin}
                  onClick={openCheckout}
                >
                  <ShieldIcon size={17} />
                  {belowMin ? `Add ${inr(needMore)} more to checkout` : "Proceed to Checkout"}
                </button>
              ) : (
                <>
                  <div className="field" style={{ marginTop: 14, marginBottom: 0 }}>
                    <label>Deliver To</label>
                    {address && !showAddrForm ? (
                      <div className="addr-card">
                        <PinIcon size={15} />
                        <div className="addr-line" style={{ flex: 1 }}>
                          <strong>{address.house}</strong>
                          {address.apartment ? `, ${address.apartment}` : ""}
                          {address.street ? `, ${address.street}` : ""}
                          <br />
                          {address.area}, Surat, Gujarat — {address.pincode}
                        </div>
                        <button
                          type="button"
                          className="mini-btn"
                          aria-label="Change address"
                          onClick={() => {
                            setShowAddrForm(true);
                            setHighlightSaveAddress(false);
                          }}
                        >
                          <CloseIcon size={14} />
                        </button>
                      </div>
                    ) : (
                      <>
                        <div className="hint" style={{ marginBottom: 8 }}>
                          {highlightSaveAddress
                            ? "Please tap 'Save Address' first so your delivery address is saved for this order."
                            : "Save address so you can select it for delivery."}
                        </div>
                        <div className="field">
                          <label htmlFor="cd-house">House / Flat / Shop No.</label>
                          <input
                            id="cd-house"
                            value={addrForm.house}
                            onChange={(e) => setAddrForm((a) => ({ ...a, house: e.target.value }))}
                            placeholder="e.g. B-402"
                          />
                        </div>
                        <div className="field-row">
                          <div className="field">
                            <label htmlFor="cd-area">Area</label>
                            <select
                              id="cd-area"
                              value={addrForm.area}
                              onChange={(e) => setAddrForm((a) => ({ ...a, area: e.target.value }))}
                            >
                              {SURAT_AREAS.map((a) => <option key={a}>{a}</option>)}
                            </select>
                          </div>
                          <div className="field">
                            <label htmlFor="cd-pin">Pincode</label>
                            <input
                              id="cd-pin"
                              value={addrForm.pincode}
                              onChange={(e) => setAddrForm((a) => ({ ...a, pincode: e.target.value }))}
                              inputMode="numeric"
                              maxLength={6}
                              placeholder="6-digit pincode"
                            />
                          </div>
                        </div>

                        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            onClick={saveInlineAddress}
                            style={
                              highlightSaveAddress
                                ? {
                                    background: "#d97706",
                                    color: "#ffffff",
                                    borderColor: "#d97706",
                                    fontWeight: 700,
                                  }
                                : undefined
                            }
                          >
                            {highlightSaveAddress
                              ? "Save Address (Required before Checkout)"
                              : "Save Address"}
                          </button>

                          {hasDraftAddressTyped && (
                            <button
                              type="button"
                              className="btn btn-emerald btn-sm"
                              onClick={handleSaveAndPlaceOrder}
                            >
                              Save &amp; Place Order
                            </button>
                          )}
                        </div>
                      </>
                    )}
                  </div>

                  <button
                    type="button"
                    className="btn btn-emerald btn-block mt-14"
                    disabled={placing}
                    onClick={placeOrder}
                  >
                    {placing ? "Placing order…" : `Place Order — ${inr(payable)} on delivery`}
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-block mt-8"
                    onClick={() => setCheckoutView(false)}
                  >
                    Back to Cart
                  </button>
                </>
              )}

              {!checkoutView && (
                <button
                  type="button"
                  className="btn btn-ghost btn-block mt-8"
                  onClick={() => { setCartOpen(false); router.push("/"); }}
                >
                  Continue Browsing
                </button>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
