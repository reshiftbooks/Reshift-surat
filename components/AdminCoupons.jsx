"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { inr } from "@/lib/constants";
import { useApp } from "@/lib/AppContext";
import { PlusIcon, CloseIcon, CheckIcon, EditIcon } from "./Icons";

const EMPTY = { code: "", discount_amount: "", min_order: "", active: true };

export default function AdminCoupons() {
  const { pushToast } = useApp();
  const [coupons, setCoupons] = useState(null);
  const [form, setForm] = useState(null); // null | EMPTY | existing coupon
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState({});

  const load = async () => {
    const { data } = await supabase
      .from("coupons")
      .select("*")
      .order("created_at", { ascending: true });
    setCoupons(data || []);
  };

  useEffect(() => {
    load();
  }, []);

  const set = (k) => (e) =>
    setForm((f) => ({
      ...f,
      [k]: k === "active" ? e.target.checked : e.target.value,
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
      active: form.active,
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

  return (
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
        <form onSubmit={save} noValidate className="fade-in" style={{ borderTop: "1px solid var(--line)", paddingTop: 16, marginTop: 4, marginBottom: 8 }}>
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
                placeholder="e.g. MONSOON40"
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
                placeholder="e.g. 40"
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
          <label className="check-row" style={{ marginBottom: 12 }}>
            <input type="checkbox" checked={form.active} onChange={set("active")} />
            <span>Active — buyers can redeem this code</span>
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
          <p>Create WELCOME30 or a seasonal code to reward your first buyers.</p>
        </div>
      ) : (
        <div className="coupon-list">
          {coupons.map((c) => (
            <div className="coupon-item" key={c.id}>
              <div className="coupon-info">
                <span className="coupon-code-tag">{c.code}</span>
                <span className="coupon-meta">
                  {inr(c.discount_amount)} off · min order {inr(c.min_order)}
                </span>
              </div>
              <div className="coupon-actions">
                <button
                  className={`chip-btn ${c.active ? "active done" : ""}`}
                  onClick={() => toggleActive(c)}
                  aria-label={`${c.active ? "Disable" : "Enable"} coupon ${c.code}`}
                >
                  {c.active ? <><CheckIcon size={12} /> Active</> : "Disabled"}
                </button>
                <button
                  className="mini-btn"
                  aria-label={`Edit coupon ${c.code}`}
                  onClick={() => {
                    setForm({
                      id: c.id,
                      code: c.code,
                      discount_amount: String(c.discount_amount),
                      min_order: String(c.min_order),
                      active: c.active,
                    });
                    setErrors({});
                  }}
                >
                  <EditIcon size={15} />
                </button>
                <button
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
  );
}
