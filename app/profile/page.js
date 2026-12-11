"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { SURAT_AREAS, inr, round5, CANCEL_WINDOW_MS, DELIVERY_NOTE } from "@/lib/constants";
import { useApp } from "@/lib/AppContext";
import { PanelSkeleton } from "@/components/Skeletons";
import { ProfileIcon, PinIcon, EditIcon, PlusIcon, LogoutIcon, CloseIcon, HeartIcon, SellIcon, CartIcon } from "@/components/Icons";
import BookCard from "@/components/BookCard";
import BookSheet from "@/components/BookSheet";

const EMPTY_ADDR = { house: "", apartment: "", street: "", area: "Varachha", pincode: "" };
const PINCODE_RE = /^[1-9][0-9]{5}$/;

export function calcBuybackCredit(sellingPrice, condition = "Good") {
  const sp = Number(sellingPrice || 0);
  if (!sp) return 0;
  const pct = condition === "Mint" ? 0.20 : condition === "Good" ? 0.17 : 0.15;
  return Math.max(15, round5(sp * pct));
}

export default function ProfilePage() {
  const { session, profile, requireAuth, pushToast, fetchProfile, signOut, wishlist } = useApp();
  const router = useRouter();
  const [addresses, setAddresses] = useState(null);
  const [editing, setEditing] = useState(null);
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const [savedOpen, setSelected] = useState(null);
  const [orders, setOrders] = useState(null);

  useEffect(() => {
    if (!session) return;
    supabase
      .from("addresses")
      .select("*")
      .order("created_at", { ascending: false })
      .then(({ data }) => setAddresses(data || []));

    supabase
      .from("orders")
      .select("*")
      .order("created_at", { ascending: false })
      .then(({ data }) => setOrders(data || []));
  }, [session]);

  const resellBook = (item) => {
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

  const reloadOrders = async () => {
    const { data } = await supabase
      .from("orders")
      .select("*")
      .order("created_at", { ascending: false });
    setOrders(data || []);
  };

  const cancelOrder = async (o) => {
    setBusy(true);
    const { data, error } = await supabase.rpc("cancel_order", { p_order_id: o.id });
    setBusy(false);
    if (error) {
      pushToast(error.message, "error");
      return;
    }
    pushToast(`Order ${data} cancelled — wallet refunded and books returned to the catalog`, "success");
    await reloadOrders();
    await fetchProfile(session.user.id);
  };

  if (!session) {
    return (
      <main className="page">
        <div className="eyebrow">Profile</div>
        <h1 className="page-title">Your reader profile</h1>
        <p className="page-sub">
          Manage your details, saved addresses, and wallet — all in one place.
        </p>
        <div className="panel center">
          <div className="empty" style={{ padding: "18px 0" }}>
            <div className="empty-icon"><ProfileIcon size={26} /></div>
            <div className="empty-title">Sign in to view your profile</div>
            <p>Your user code and saved address live here.</p>
            <button className="btn btn-primary mt-14" onClick={() => requireAuth("signup", { type: "navigate", path: "/profile" })}>
              Sign In / Sign Up
            </button>
          </div>
        </div>
      </main>
    );
  }

  const initial = (profile?.full_name || "R").trim().charAt(0).toUpperCase();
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
      ? await supabase.from("addresses").update(payload).eq("id", editing.id)
      : await supabase.from("addresses").insert(payload);
    setBusy(false);
    if (error) {
      pushToast(error.message, "error");
      return;
    }
    const { data } = await supabase
      .from("addresses")
      .select("*")
      .order("created_at", { ascending: false });
    setAddresses(data || []);
    setEditing(null);
    pushToast(editing.id ? "Address updated" : "Address saved", "success");
  };

  const deleteAddress = async (addr) => {
    const { error } = await supabase.from("addresses").delete().eq("id", addr.id);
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
      <div className="eyebrow">Profile</div>
      <h1 className="page-title">Account</h1>
      <p className="page-sub">Details stay private. Buyers and sellers never see each other&apos;s identities.</p>

      <div className="panel fade-in">
        <div className="profile-head">
          <div className="avatar">{initial}</div>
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

      <div className="panel">
        <h3 className="panel-title">
          <PinIcon size={16} /> Saved Address
          {addresses && addresses.length > 0 && (
            <button
              className="btn btn-ghost btn-sm"
              style={{ marginLeft: "auto" }}
              onClick={() => { setEditing(EMPTY_ADDR); setErrors({}); }}
            >
              <PlusIcon size={15} /> Add New
            </button>
          )}
        </h3>

        {addresses === null ? (
          <PanelSkeleton lines={2} />
        ) : addresses.length === 0 ? (
          <div className="empty">
            <div className="empty-icon"><PinIcon size={24} /></div>
            <div className="empty-title">No address saved yet</div>
            <p>Save a delivery address once — it auto-fills in every buying and selling flow.</p>
            <button
              className="btn btn-emerald btn-sm mt-14"
              onClick={() => { setEditing(EMPTY_ADDR); setErrors({}); }}
            >
              <PlusIcon size={15} /> Add Address
            </button>
          </div>
        ) : (
          addresses.map((a) => (
            <div key={a.id} style={{ display: "flex", gap: 12, alignItems: "flex-start", padding: "10px 0", borderBottom: "1px solid var(--line-soft)" }}>
              <div className="addr-line" style={{ flex: 1 }}>{addrLine(a)}</div>
              <div style={{ display: "flex", gap: 6 }}>
                <button className="mini-btn" aria-label="Edit address" onClick={() => { setEditing({ ...a }); setErrors({}); }}>
                  <EditIcon size={15} />
                </button>
                <button className="mini-btn" aria-label="Remove address" onClick={() => deleteAddress(a)}>
                  <CloseIcon size={15} />
                </button>
              </div>
            </div>
          ))
        )}

        {editing && (
          <form onSubmit={saveAddress} noValidate className="fade-in" style={{ marginTop: 16, borderTop: "1px solid var(--line)", paddingTop: 16 }}>
            <h4 style={{ margin: "0 0 12px", fontSize: 13.5, fontWeight: 700 }}>
              {editing.id ? "Edit address" : "Add a new address"}
            </h4>
            <div className="field">
              <label htmlFor="ad-house">House / Flat / Shop No.</label>
              <input id="ad-house" value={editing.house} onChange={set("house")}
                placeholder="e.g. B-402, Shop 12" className={errors.house ? "err" : ""} />
              {errors.house && <div className="err-msg">{errors.house}</div>}
            </div>
            <div className="field">
              <label htmlFor="ad-apt">Apartment / Society / Building Name</label>
              <input id="ad-apt" value={editing.apartment || ""} onChange={set("apartment")}
                placeholder="e.g. Shivalik Heights" />
            </div>
            <div className="field">
              <label htmlFor="ad-street">Street / Road / Landmark</label>
              <input id="ad-street" value={editing.street || ""} onChange={set("street")}
                placeholder="e.g. Near Ram Setu Chowk" />
            </div>
            <div className="field-row">
              <div className="field">
                <label htmlFor="ad-area">Area / Locality</label>
                <select id="ad-area" value={editing.area} onChange={set("area")} className={errors.area ? "err" : ""}>
                  {SURAT_AREAS.map((a) => <option key={a}>{a}</option>)}
                </select>
                {errors.area && <div className="err-msg">{errors.area}</div>}
              </div>
              <div className="field">
                <label htmlFor="ad-pin">Pincode</label>
                <input id="ad-pin" value={editing.pincode} onChange={set("pincode")}
                  inputMode="numeric" maxLength={6} placeholder="6-digit pincode"
                  className={errors.pincode ? "err" : ""} />
                {errors.pincode && <div className="err-msg">{errors.pincode}</div>}
              </div>
            </div>
            <div style={{ display: "flex", gap: 10 }}>
              <button className="btn btn-emerald" style={{ flex: 1 }} disabled={busy}>
                {busy ? "Saving…" : editing.id ? "Update Address" : "Save Address"}
              </button>
              <button type="button" className="btn btn-ghost" onClick={() => setEditing(null)}>
                Cancel
              </button>
            </div>
          </form>
        )}
      </div>

      <div className="panel">
        <h3 className="panel-title"><CartIcon size={16} /> My Orders
          <span className="chip" style={{ marginLeft: 4 }}>{orders?.length ?? 0}</span>
        </h3>
        {orders === null ? (
          <PanelSkeleton lines={2} />
        ) : orders.length === 0 ? (
          <div className="empty">
            <div className="empty-icon"><CartIcon size={24} /></div>
            <div className="empty-title">No orders yet</div>
            <p>Checkout from your cart — free delivery across Surat in 5–7 working days.</p>
          </div>
        ) : (
          orders.map((o) => {
            const cls =
              o.status === "Delivered" ? "credited"
              : o.status === "Out for Delivery" ? "counter"
              : o.status === "Cancelled" ? "rejected" : "pending";
            const items = Array.isArray(o.items) ? o.items : [];
            const age = Date.now() - new Date(o.created_at).getTime();
            const cancelLeft = CANCEL_WINDOW_MS - age;
            const cancellable = o.status === "Order Placed" && cancelLeft > 0;
            const minsLeft = Math.max(0, Math.ceil(cancelLeft / 60000));
            const couponDiscount = Number(o.coupon_discount || 0);
            return (
              <div key={o.id} className="order-card">
                <div className="listing-head">
                  <div style={{ minWidth: 0 }}>
                    <div className="inv-title">Order {o.order_code}</div>
                    <div className="meta-line">
                      {new Date(o.created_at).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })} · {items.length} book{items.length > 1 ? "s" : ""}
                    </div>
                  </div>
                  <span className={`sr-badge ${cls}`}>{o.status}</span>
                </div>
                {items.map((it, i) => {
                  const credit = calcBuybackCredit(it.selling_price, it.condition_grade || "Good");
                  return (
                    <div className="order-item" key={i}>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div className="order-item-title">{it.title}</div>
                        <div className="meta-line">{it.author} · {it.language || "English"} · {it.book_code}</div>
                      </div>
                      <strong style={{ fontSize: 13 }}>{inr(it.selling_price)}</strong>
                      {o.status === "Delivered" && (
                        <button className="btn btn-emerald btn-sm resell-btn" onClick={() => resellBook(it)}>
                          <SellIcon size={14} /> Resell · Get {inr(credit)} Wallet
                        </button>
                      )}
                    </div>
                  );
                })}
                <div className="listing-amounts">
                  <span>Items: <strong>{inr(o.subtotal)}</strong></span>
                  {couponDiscount > 0 && <span>Coupon: <strong className="em">− {inr(couponDiscount)}</strong></span>}
                  {o.wallet_applied > 0 && <span>Wallet: <strong className="em">− {inr(o.wallet_applied)}</strong></span>}
                  <span>Net Payable: <strong style={{ color: "var(--emerald-deep)" }}>{inr(o.payable)}</strong></span>
                </div>
                <div className="listing-addr">
                  <PinIcon size={13} />
                  <span>
                    {o.address?.house}{o.address?.area ? `, ${o.address.area}` : ""} · Surat · {DELIVERY_NOTE}
                  </span>
                </div>
                {cancellable && (
                  <div className="cancel-row">
                    <div className="muted" style={{ fontSize: 11.5 }}>
                      Free cancellation — {Math.floor(minsLeft / 60)}h {minsLeft % 60}m left
                    </div>
                    <button
                      className="btn btn-danger-ghost btn-sm"
                      disabled={busy}
                      onClick={() => cancelOrder(o)}
                    >
                      Cancel Order
                    </button>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      <div className="panel">
        <h3 className="panel-title"><HeartIcon size={16} /> Saved Books
          <span className="chip" style={{ marginLeft: 4 }}>{wishlist.length}</span>
        </h3>
        {wishlist.length === 0 ? (
          <div className="empty">
            <div className="empty-icon"><HeartIcon size={24} /></div>
            <div className="empty-title">Your wishlist is empty</div>
            <p>Tap the heart on any book in Browse to save it for later.</p>
          </div>
        ) : (
          <div className="book-grid">
            {wishlist.map((b) => (
              <BookCard key={b.id} book={b} onOpen={setSelected} />
            ))}
          </div>
        )}
      </div>

      <div className="panel">
        <h3 className="panel-title"><ProfileIcon size={16} /> Account</h3>
        <button className="btn btn-danger-ghost btn-block" onClick={signOut}>
          <LogoutIcon size={17} /> Sign Out
        </button>
      </div>

      {savedOpen && <BookSheet book={savedOpen} onClose={() => setSelected(null)} />}
    </main>
  );
}
