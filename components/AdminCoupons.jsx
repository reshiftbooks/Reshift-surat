"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { inr } from "@/lib/constants";
import { useApp } from "@/lib/AppContext";
import { PlusIcon, CloseIcon, CheckIcon, EditIcon, WalletIcon } from "./Icons";

const EMPTY = { code: "", discount_amount: "", min_order: "", active: true, is_public: false };
const ANNOUNCEMENT_KEY = "reshift_announcement_v1";

export default function AdminCoupons() {
  const { pushToast } = useApp();
  const [coupons, setCoupons] = useState(null);
  const [form, setForm] = useState(null);
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState({});

  // Announcement Banner State
  const [bannerText, setBannerText] = useState("");
  const [bannerCta, setBannerCta] = useState("Sell Books");
  const [bannerHref, setBannerHref] = useState("/sell");
  const [bannerActive, setBannerActive] = useState(false);

  // Manual User Wallet Credit State
  const [users, setUsers] = useState([]);
  const [userQuery, setUserQuery] = useState("");
  const [selectedUser, setSelectedUser] = useState(null);
  const [walletAmt, setWalletAmt] = useState("");
  const [walletMode, setWalletMode] = useState("add");
  const [walletNote, setWalletNote] = useState("");
  const [walletBusy, setWalletBusy] = useState(false);

  const load = async () => {
    const [{ data, error }, { data: profs }] = await Promise.all([
      supabase.from("coupons").select("*").order("created_at", { ascending: false }),
      supabase.from("profiles").select("id, user_code, full_name, mobile, email, wallet_balance").order("full_name"),
    ]);
    if (error) pushToast(error.message, "error");
    setCoupons(data || []);
    setUsers(profs || []);
  };

  useEffect(() => {
    load();
    try {
      const saved = JSON.parse(localStorage.getItem(ANNOUNCEMENT_KEY) || "null");
      if (saved) {
        setBannerText(saved.text || "");
        setBannerCta(saved.cta || "Sell Books");
        setBannerHref(saved.href || "/sell");
        setBannerActive(Boolean(saved.active));
      }
    } catch {}
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const saveAnnouncement = (e) => {
    e.preventDefault();
    const payload = {
      active: bannerActive && Boolean(bannerText.trim()),
      text: bannerText.trim(),
      cta: bannerCta.trim(),
      href: bannerHref.trim() || "/",
    };
    localStorage.setItem(ANNOUNCEMENT_KEY, JSON.stringify(payload));
    window.dispatchEvent(new Event("reshift_announcement_updated"));
    pushToast(payload.active ? "Announcement banner updated" : "Custom banner turned off", "success");
  };

  const adjustUserWallet = async (e) => {
    e.preventDefault();
    if (!selectedUser) {
      pushToast("Select a user first", "error");
      return;
    }
    const amt = Number(walletAmt);
    if (!amt || amt <= 0) {
      pushToast("Enter a valid amount in ₹", "error");
      return;
    }
    setWalletBusy(true);
    const currentBal = Number(selectedUser.wallet_balance || 0);
    const nextBal = walletMode === "add" ? currentBal + amt : Math.max(0, currentBal - amt);

    const { error } = await supabase
      .from("profiles")
      .update({ wallet_balance: nextBal })
      .eq("id", selectedUser.id);

    setWalletBusy(false);
    if (error) {
      pushToast(error.message, "error");
      return;
    }

    setUsers((prev) =>
      prev.map((u) => (u.id === selectedUser.id ? { ...u, wallet_balance: nextBal } : u))
    );
    setSelectedUser((prev) => ({ ...prev, wallet_balance: nextBal }));
    setWalletAmt("");
    setWalletNote("");
    pushToast(
      `${walletMode === "add" ? "Added" : "Deducted"} ${inr(amt)} ${walletMode === "add" ? "to" : "from"} ${selectedUser.full_name}'s wallet (New: ${inr(nextBal)})`,
      "success"
    );
  };

  const set = (k) => (e) =>
    setForm((f) => ({
      ...f,
      [k]: k === "active" || k === "is_public" ? e.target.checked : e.target.value,
    }));

  const validate = () => {
    const errs = {};
    if (!form.code.trim()) errs.code = "Coupon code is required";
    else if (!/^[A-Z0-9_-]{3,20}$/.test(form.code.trim().toUpperCase()))
      errs.code = "Use 3–20 uppercase letters, digits, - or _";
    const d = Number(form.discount_amount);
    if (!d || d <= 0) errs.discount_amount = "Enter the discount in ₹";
    const m = Number(form.min_order);
    if (Number.isNaN(m) || m < 0) errs.min_order = "Enter the minimum order in ₹";
    setErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const save = async (e) => {
    e.preventDefault();
    if (!validate() || busy) return;
    setBusy(true);
    const payload = {
      code: form.code.trim().toUpperCase(),
      discount_amount: Number(form.discount_amount),
      min_order: Number(form.min_order || 0),
      active: Boolean(form.active),
      is_public: Boolean(form.is_public),
    };
    const { error } = form.id
      ? await supabase.from("coupons").update(payload).eq("id", form.id)
      : await supabase.from("coupons").insert(payload);
    setBusy(false);
    if (error) {
      pushToast(
        error.code === "23505" ? "That coupon code already exists" : error.message,
        "error"
      );
      return;
    }
    pushToast(form.id ? `${payload.code} updated` : `${payload.code} created`, "success");
    setForm(null);
    await load();
  };

  const remove = async (c) => {
    const { error } = await supabase.from("coupons").delete().eq("id", c.id);
    if (error) {
      pushToast(error.message, "error");
      return;
    }
    pushToast(`${c.code} deleted`, "success");
    await load();
  };

  const toggleActive = async (c) => {
    const { error } = await supabase
      .from("coupons")
      .update({ active: !c.active })
      .eq("id", c.id);
    if (error) {
      pushToast(error.message, "error");
      return;
    }
    setCoupons((cs) => cs.map((x) => (x.id === c.id ? { ...x, active: !c.active } : x)));
    pushToast(`${c.code} ${c.active ? "disabled" : "enabled"}`, "success");
  };

  const togglePublic = async (c) => {
    const { error } = await supabase
      .from("coupons")
      .update({ is_public: !c.is_public })
      .eq("id", c.id);
    if (error) {
      pushToast(error.message, "error");
      return;
    }
    setCoupons((cs) => cs.map((x) => (x.id === c.id ? { ...x, is_public: !c.is_public } : x)));
    pushToast(
      !c.is_public
        ? `${c.code} is now Public (visible in Cart)`
        : `${c.code} is now Secret (hidden from Cart)`,
      "success"
    );
  };

  const filteredUsers = userQuery.trim()
    ? users.filter((u) => {
        const q = userQuery.toLowerCase();
        return (
          (u.full_name || "").toLowerCase().includes(q) ||
          (u.mobile || "").includes(q) ||
          (u.user_code || "").toLowerCase().includes(q) ||
          (u.email || "").toLowerCase().includes(q)
        );
      })
    : users.slice(0, 6);

  return (
    <>
      {/* 1. Manual User Wallet Credit Panel */}
      <div className="panel mt-20">
        <h3 className="panel-title">
          <WalletIcon size={17} /> Manual User Wallet Credit
        </h3>
        <div className="field" style={{ marginBottom: 10 }}>
          <label htmlFor="u-search">Search Reader (Name, Mobile, or USR-Code)</label>
          <input
            id="u-search"
            value={userQuery}
            onChange={(e) => setUserQuery(e.target.value)}
            placeholder="Type name, mobile number, or USR-..."
          />
        </div>

        <div className="reason-chips" style={{ marginBottom: 12 }}>
          {filteredUsers.map((u) => (
            <button
              type="button"
              key={u.id}
              className={`chip-btn ${selectedUser?.id === u.id ? "active" : ""}`}
              onClick={() => setSelectedUser(u)}
            >
              {u.full_name || u.email} ({u.user_code || "USR"}) · {inr(u.wallet_balance || 0)}
            </button>
          ))}
        </div>

        {selectedUser && (
          <form onSubmit={adjustUserWallet} className="offer-editor fade-in">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10, flexWrap: "wrap", gap: 6 }}>
              <div>
                <strong>{selectedUser.full_name}</strong>{" "}
                <span className="user-code-badge">{selectedUser.user_code}</span>
                <div className="meta-line">{selectedUser.mobile ? `+91 ${selectedUser.mobile}` : selectedUser.email}</div>
              </div>
              <div style={{ fontSize: 13 }}>
                Current Wallet: <strong style={{ color: "var(--emerald-deep)" }}>{inr(selectedUser.wallet_balance || 0)}</strong>
              </div>
            </div>

            <div className="reason-chips" style={{ marginBottom: 10 }}>
              <button
                type="button"
                className={`chip-btn ${walletMode === "add" ? "active" : ""}`}
                onClick={() => setWalletMode("add")}
              >
                + Add Credit to Wallet
              </button>
              <button
                type="button"
                className={`chip-btn ${walletMode === "deduct" ? "active" : ""}`}
                onClick={() => setWalletMode("deduct")}
              >
                − Deduct from Wallet
              </button>
            </div>

            <div className="field-row">
              <div className="field" style={{ marginBottom: 8 }}>
                <label htmlFor="w-amt">Amount (₹)</label>
                <input
                  id="w-amt"
                  value={walletAmt}
                  onChange={(e) => setWalletAmt(e.target.value.replace(/[^0-9]/g, ""))}
                  inputMode="numeric"
                  placeholder="e.g. 50"
                />
              </div>
              <div className="field" style={{ marginBottom: 8 }}>
                <label htmlFor="w-note">Reason / Note (Optional)</label>
                <input
                  id="w-note"
                  value={walletNote}
                  onChange={(e) => setWalletNote(e.target.value)}
                  placeholder="e.g. Change balance / Goodwill bonus"
                />
              </div>
            </div>

            <button type="submit" className="btn btn-emerald btn-sm" disabled={walletBusy}>
              {walletBusy
                ? "Updating…"
                : `${walletMode === "add" ? "Credit" : "Deduct"} ${walletAmt ? inr(walletAmt) : "₹0"} Now`}
            </button>
          </form>
        )}
      </div>

      {/* 2. Top Announcement Banner Control */}
      <div className="panel mt-20">
        <h3 className="panel-title">Top Announcement Banner</h3>
        <form onSubmit={saveAnnouncement}>
          <div className="field">
            <label htmlFor="ann-text">Banner Message</label>
            <input
              id="ann-text"
              value={bannerText}
              onChange={(e) => setBannerText(e.target.value)}
              placeholder="e.g. Sell your finished books & get instant ReShift Wallet credit!"
            />
          </div>
          <div className="field-row">
            <div className="field">
              <label htmlFor="ann-cta">Button Label</label>
              <input
                id="ann-cta"
                value={bannerCta}
                onChange={(e) => setBannerCta(e.target.value)}
                placeholder="e.g. Sell Books"
              />
            </div>
            <div className="field">
              <label htmlFor="ann-href">Link Path</label>
              <input
                id="ann-href"
                value={bannerHref}
                onChange={(e) => setBannerHref(e.target.value)}
                placeholder="e.g. /sell or /"
              />
            </div>
          </div>
          <label className="check-row" style={{ marginBottom: 12 }}>
            <input
              type="checkbox"
              checked={bannerActive}
              onChange={(e) => setBannerActive(e.target.checked)}
            />
            <span>Show custom banner at the top of the site (uncheck to auto-show active public coupon)</span>
          </label>
          <button type="submit" className="btn btn-emerald btn-sm">
            Save Announcement
          </button>
        </form>
      </div>

      {/* 3. Coupon Manager */}
      <div className="panel mt-20">
        <h3 className="panel-title">
          Coupon Manager
          <button
            className="btn btn-emerald btn-sm"
            style={{ marginLeft: "auto" }}
            onClick={() => { setForm({ ...EMPTY }); setErrors({}); }}
          >
            <PlusIcon size={15} /> New Coupon
          </button>
        </h3>

        {form && (
          <form onSubmit={save} noValidate className="fade-in" style={{ borderTop: "1px solid var(--line)", paddingTop: 16, marginTop: 4, marginBottom: 14 }}>
            <h4 style={{ margin: "0 0 12px", fontSize: 13.5 }}>
              {form.id ? `Edit coupon ${form.code}` : "Create a coupon"}
            </h4>
            <div className="field-row">
              <div className="field">
                <label htmlFor="cp-code">Code</label>
                <input
                  id="cp-code"
                  value={form.code}
                  onChange={(e) => set("code")({ target: { value: e.target.value.toUpperCase() } })}
                  placeholder="e.g. WELCOME30"
                  className={errors.code ? "err" : ""}
                />
                {errors.code && <div className="err-msg">{errors.code}</div>}
              </div>
              <div className="field">
                <label htmlFor="cp-disc">Discount (₹ flat)</label>
                <input
                  id="cp-disc"
                  value={form.discount_amount}
                  onChange={set("discount_amount")}
                  inputMode="numeric"
                  placeholder="e.g. 30"
                  className={errors.discount_amount ? "err" : ""}
                />
                {errors.discount_amount && <div className="err-msg">{errors.discount_amount}</div>}
              </div>
              <div className="field">
                <label htmlFor="cp-min">Minimum order (₹)</label>
                <input
                  id="cp-min"
                  value={form.min_order}
                  onChange={set("min_order")}
                  inputMode="numeric"
                  placeholder="e.g. 250"
                  className={errors.min_order ? "err" : ""}
                />
                {errors.min_order && <div className="err-msg">{errors.min_order}</div>}
              </div>
            </div>

            <label className="check-row" style={{ marginBottom: 8 }}>
              <input type="checkbox" checked={form.active} onChange={set("active")} />
              <span>Active — buyers can redeem this code</span>
            </label>

            <label className="check-row" style={{ marginBottom: 14 }}>
              <input type="checkbox" checked={form.is_public} onChange={set("is_public")} />
              <span>Show publicly in Cart (uncheck to keep as a Secret / Private code)</span>
            </label>

            <div style={{ display: "flex", gap: 10 }}>
              <button className="btn btn-emerald" style={{ flex: 1 }} disabled={busy}>
                {busy ? "Saving…" : form.id ? "Save Changes" : "Create Coupon"}
              </button>
              <button type="button" className="btn btn-ghost" onClick={() => setForm(null)}>
                Cancel
              </button>
            </div>
          </form>
        )}

        {coupons === null ? (
          <div className="empty"><p>Loading coupons…</p></div>
        ) : coupons.length === 0 ? (
          <div className="empty">
            <div className="empty-title">No coupons yet</div>
            <p>Create a public offer or a secret customer code above.</p>
          </div>
        ) : (
          <div className="coupon-list">
            {coupons.map((c) => (
              <div className="coupon-item" key={c.id} style={{ flexWrap: "wrap", gap: 10 }}>
                <div className="coupon-info" style={{ flex: 1, minWidth: 160 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                    <span className="coupon-code-tag">{c.code}</span>
                    <span
                      className={`chip ${c.is_public ? "emerald" : ""}`}
                      style={{ fontSize: 10.5 }}
                    >
                      {c.is_public ? "Public" : "Secret"}
                    </span>
                  </div>
                  <span className="coupon-meta" style={{ display: "block", marginTop: 4 }}>
                    {inr(c.discount_amount)} off · min order {inr(c.min_order)}
                  </span>
                </div>

                <div className="coupon-actions" style={{ flexWrap: "wrap" }}>
                  <button
                    type="button"
                    className={`chip-btn ${c.is_public ? "active" : ""}`}
                    onClick={() => togglePublic(c)}
                    title="Toggle Public in Cart vs Secret"
                  >
                    {c.is_public ? "Public" : "Secret"}
                  </button>
                  <button
                    type="button"
                    className={`chip-btn ${c.active ? "active done" : ""}`}
                    onClick={() => toggleActive(c)}
                    aria-label={`${c.active ? "Disable" : "Enable"} coupon ${c.code}`}
                  >
                    {c.active ? <><CheckIcon size={12} /> Active</> : "Disabled"}
                  </button>
                  <button
                    type="button"
                    className="mini-btn"
                    aria-label={`Edit coupon ${c.code}`}
                    onClick={() => {
                      setForm({
                        id: c.id,
                        code: c.code,
                        discount_amount: String(c.discount_amount),
                        min_order: String(c.min_order),
                        active: c.active,
                        is_public: Boolean(c.is_public),
                      });
                      setErrors({});
                    }}
                  >
                    <EditIcon size={15} />
                  </button>
                  <button
                    type="button"
                    className="mini-btn"
                    aria-label={`Delete coupon ${c.code}`}
                    onClick={() => remove(c)}
                  >
                    <CloseIcon size={15} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </>
  );
}
