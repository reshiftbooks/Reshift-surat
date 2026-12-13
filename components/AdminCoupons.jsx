"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { inr } from "@/lib/constants";
import { useApp } from "@/lib/AppContext";
import { PlusIcon, CloseIcon } from "@/components/Icons";

export default function AdminCoupons() {
  const { pushToast } = useApp();
  const [coupons, setCoupons] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const [code, setCode] = useState("");
  const [type, setType] = useState("flat");
  const [value, setValue] = useState("");
  const [minOrder, setMinOrder] = useState("0");
  const [maxDiscount, setMaxDiscount] = useState("");
  const [isPublic, setIsPublic] = useState(true);

  const loadCoupons = async () => {
    setLoading(true);
    const { data, error } = await supabase
      .from("coupons")
      .select("*")
      .order("created_at", { ascending: false });
    if (error) pushToast(error.message, "error");
    setCoupons(data || []);
    setLoading(false);
  };

  useEffect(() => {
    loadCoupons();
  }, []);

  const createCoupon = async (e) => {
    e.preventDefault();
    const cleanCode = code.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, "");
    const numVal = Number(value);
    if (!cleanCode) return pushToast("Enter a valid coupon code", "error");
    if (!numVal || numVal <= 0) return pushToast("Enter discount value", "error");
    if (type === "percent" && numVal > 90)
      return pushToast("Percentage discount cannot exceed 90%", "error");

    setBusy(true);
    const { error } = await supabase.from("coupons").insert({
      code: cleanCode,
      discount_type: type,
      discount_value: numVal,
      min_order: Math.max(0, Number(minOrder || 0)),
      max_discount: type === "percent" && Number(maxDiscount) > 0 ? Number(maxDiscount) : null,
      is_public: isPublic,
      active: true,
    });
    setBusy(false);

    if (error) return pushToast(error.message, "error");
    pushToast(`Coupon ${cleanCode} created`, "success");
    setCode("");
    setValue("");
    setMinOrder("0");
    setMaxDiscount("");
    await loadCoupons();
  };

  const toggleActive = async (c) => {
    const { error } = await supabase
      .from("coupons")
      .update({ active: !c.active })
      .eq("id", c.id);
    if (error) return pushToast(error.message, "error");
    setCoupons((prev) => prev.map((x) => (x.id === c.id ? { ...x, active: !c.active } : x)));
  };

  const togglePublic = async (c) => {
    const { error } = await supabase
      .from("coupons")
      .update({ is_public: !c.is_public })
      .eq("id", c.id);
    if (error) return pushToast(error.message, "error");
    setCoupons((prev) =>
      prev.map((x) => (x.id === c.id ? { ...x, is_public: !c.is_public } : x))
    );
  };

  const deleteCoupon = async (c) => {
    const { error } = await supabase.from("coupons").delete().eq("id", c.id);
    if (error) return pushToast(error.message, "error");
    setCoupons((prev) => prev.filter((x) => x.id !== c.id));
    pushToast(`${c.code} deleted`, "success");
  };

  return (
    <div className="panel mt-20 fade-in">
      <h3 className="panel-title">
        <PlusIcon size={16} /> Coupon Manager
      </h3>

      <form onSubmit={createCoupon}>
        <div className="field-row">
          <div className="field">
            <label htmlFor="cp-code">Coupon Code</label>
            <input
              id="cp-code"
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              placeholder="e.g. SURAT50"
            />
          </div>
          <div className="field">
            <label htmlFor="cp-type">Discount Type</label>
            <select id="cp-type" value={type} onChange={(e) => setType(e.target.value)}>
              <option value="flat">Flat ₹ Off</option>
              <option value="percent">Percentage % Off</option>
            </select>
          </div>
        </div>

        <div className="field-row">
          <div className="field">
            <label htmlFor="cp-val">
              {type === "flat" ? "Flat Discount (₹)" : "Discount (%)"}
            </label>
            <input
              id="cp-val"
              inputMode="numeric"
              value={value}
              onChange={(e) => setValue(e.target.value)}
              placeholder={type === "flat" ? "e.g. 50" : "e.g. 15"}
            />
          </div>
          <div className="field">
            <label htmlFor="cp-min">Minimum Order (₹)</label>
            <input
              id="cp-min"
              inputMode="numeric"
              value={minOrder}
              onChange={(e) => setMinOrder(e.target.value)}
              placeholder="0"
            />
          </div>
        </div>

        {type === "percent" && (
          <div className="field">
            <label htmlFor="cp-cap">Max Discount Cap (₹, optional)</label>
            <input
              id="cp-cap"
              inputMode="numeric"
              value={maxDiscount}
              onChange={(e) => setMaxDiscount(e.target.value)}
              placeholder="e.g. 100"
            />
          </div>
        )}

        <label className="check-row" style={{ marginBottom: 10 }}>
          <input
            type="checkbox"
            checked={isPublic}
            onChange={(e) => setIsPublic(e.target.checked)}
          />
          <span>Show as public offer in cart drawer</span>
        </label>

        <button className="btn btn-emerald btn-block" disabled={busy}>
          {busy ? "Creating…" : "Create Coupon"}
        </button>
      </form>

      <div className="coupon-list mt-20">
        {loading ? (
          <div className="muted" style={{ fontSize: 13 }}>Loading coupons…</div>
        ) : coupons.length === 0 ? (
          <div className="empty">
            <div className="empty-title">No coupons yet</div>
            <p>Create your first promo code above.</p>
          </div>
        ) : (
          coupons.map((c) => (
            <div className="coupon-item" key={c.id}>
              <div className="coupon-info">
                <span className="coupon-code-tag">{c.code}</span>
                <span className="coupon-meta">
                  {c.discount_type === "flat"
                    ? `${inr(c.discount_value)} off`
                    : `${c.discount_value}% off${c.max_discount ? ` (up to ${inr(c.max_discount)})` : ""}`}
                  {Number(c.min_order) > 0 ? ` · Min ${inr(c.min_order)}` : ""}
                </span>
              </div>
              <div className="coupon-actions">
                <button
                  type="button"
                  className={`chip-btn ${c.is_public ? "active" : ""}`}
                  onClick={() => togglePublic(c)}
                >
                  {c.is_public ? "Public" : "Hidden"}
                </button>
                <button
                  type="button"
                  className={`chip-btn ${c.active ? "active" : ""}`}
                  onClick={() => toggleActive(c)}
                >
                  {c.active ? "Active" : "Paused"}
                </button>
                <button
                  type="button"
                  className="mini-btn"
                  aria-label={`Delete ${c.code}`}
                  onClick={() => deleteCoupon(c)}
                >
                  <CloseIcon size={14} />
                </button>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
