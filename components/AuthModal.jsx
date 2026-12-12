"use client";

import { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { useApp } from "@/lib/AppContext";
import { CloseIcon } from "./Icons";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MOBILE_RE = /^[6-9]\d{9}$/;

export default function AuthModal() {
  const { authModal, setAuthModal, runPendingAction, pushToast, fetchProfile } = useApp();
  const router = useRouter();
  const pathname = usePathname();

  const open = !!authModal;
  const [mode, setMode] = useState("signup");
  const [form, setForm] = useState({ fullName: "", mobile: "", email: "", password: "", refCode: "" });
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(null);

  useEffect(() => {
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      const urlRef = params.get("ref");
      if (urlRef) {
        localStorage.setItem("reshift_ref_code", urlRef.toUpperCase());
        setForm((f) => ({ ...f, refCode: urlRef.toUpperCase() }));
      } else {
        const savedRef = localStorage.getItem("reshift_ref_code");
        if (savedRef) setForm((f) => ({ ...f, refCode: savedRef }));
      }
    }
  }, []);

  useEffect(() => {
    if (open) {
      setMode(authModal === "login" ? "login" : "signup");
      setErrors({});
      setNotice(null);
      document.body.classList.add("modal-open");
    } else {
      document.body.classList.remove("modal-open");
    }
    return () => document.body.classList.remove("modal-open");
  }, [open, authModal]);

  if (!open) return null;

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const validate = () => {
    const errs = {};
    if (mode === "signup") {
      if (!form.fullName.trim() || form.fullName.trim().length < 2)
        errs.fullName = "Enter your full name";
      if (!MOBILE_RE.test(form.mobile.replace(/\s|-/g, "").replace(/^\+?91/, "")))
        errs.mobile = "Enter a valid 10-digit mobile number";
    }
    if (!EMAIL_RE.test(form.email.trim())) errs.email = "Enter a valid email address";
    if (form.password.length < 6) errs.password = "Password must be at least 6 characters";
    setErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const submit = async (e) => {
    e.preventDefault();
    if (!validate() || busy) return;
    setBusy(true);
    setNotice(null);
    try {
      if (mode === "signup") {
        const mobile = form.mobile.replace(/\s|-/g, "").replace(/^\+?91/, "");
        const refCode = form.refCode.trim().toUpperCase();
        const { data, error } = await supabase.auth.signUp({
          email: form.email.trim(),
          password: form.password,
          options: {
            data: { full_name: form.fullName.trim(), mobile, referred_by_code: refCode || null },
          },
        });
        if (error) {
          if ((error.message || "").toLowerCase().includes("already registered")) {
            setErrors({ email: "This email is already registered. Try signing in." });
          } else {
            setNotice(error.message);
          }
          return;
        }
        if (data?.session) {
          let refMsg = "";
          if (refCode) {
            const { data: refRes } = await supabase.rpc("apply_referral_code", {
              p_new_user_id: data.user.id,
              p_ref_code: refCode,
            });
            if (refRes?.ok) {
              refMsg = " ₹25 Welcome Referral Bonus added to your wallet!";
              localStorage.removeItem("reshift_ref_code");
            }
          }
          await fetchProfile(data.user.id);
          setAuthModal(null);
          pushToast(`Welcome to ReShift! Your account is ready.${refMsg}`, "success");
          setTimeout(runPendingAction, 120);
        } else {
          setNotice(
            "Account created. Check your email for a verification link, then sign in."
          );
          setMode("login");
        }
      } else {
        const { data, error } = await supabase.auth.signInWithPassword({
          email: form.email.trim(),
          password: form.password,
        });
        if (error) {
          setNotice(
            error.message === "Invalid login credentials"
              ? "Incorrect email or password. Please try again."
              : error.message
          );
          return;
        }
        await fetchProfile(data.user.id);
        setAuthModal(null);
        pushToast("Signed in successfully", "success");
        if (pathname === "/admin") router.refresh();
        setTimeout(runPendingAction, 120);
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className={`overlay ${open ? "open" : ""}`}
      onClick={() => setAuthModal(null)}
      role="dialog"
      aria-modal="true"
      aria-label="Sign in or create account"
    >
      <div className="sheet auth-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-handle" />
        <button className="sheet-close" onClick={() => setAuthModal(null)} aria-label="Close">
          <CloseIcon size={17} />
        </button>
        <div className="auth-body">
          <div className="eyebrow">Readers of Surat</div>
          <h2 className="auth-title">
            {mode === "signup" ? "Create your account" : "Welcome back"}
          </h2>
          <p className="auth-sub">
            {mode === "signup"
              ? "Sign up to buy, sell, and build your wallet. It takes under a minute."
              : "Sign in to continue to your cart, wallet, and books."}
          </p>

          <div className="auth-tabs">
            <button
              type="button"
              className={`auth-tab ${mode === "login" ? "active" : ""}`}
              onClick={() => setMode("login")}
            >
              Sign In
            </button>
            <button
              type="button"
              className={`auth-tab ${mode === "signup" ? "active" : ""}`}
              onClick={() => setMode("signup")}
            >
              Sign Up
            </button>
          </div>

          <form onSubmit={submit} noValidate>
            {mode === "signup" && (
              <>
                <div className="field">
                  <label htmlFor="af-name">Full Name</label>
                  <input
                    id="af-name"
                    value={form.fullName}
                    onChange={set("fullName")}
                    placeholder="e.g. Priya Sharma"
                    autoComplete="name"
                    className={errors.fullName ? "err" : ""}
                  />
                  {errors.fullName && <div className="err-msg">{errors.fullName}</div>}
                </div>
                <div className="field">
                  <label htmlFor="af-mobile">Mobile Number</label>
                  <input
                    id="af-mobile"
                    value={form.mobile}
                    onChange={set("mobile")}
                    placeholder="10-digit mobile number"
                    inputMode="numeric"
                    maxLength={10}
                    autoComplete="tel-national"
                    className={errors.mobile ? "err" : ""}
                  />
                  {errors.mobile && <div className="err-msg">{errors.mobile}</div>}
                </div>
              </>
            )}

            <div className="field">
              <label htmlFor="af-email">Email Address</label>
              <input
                id="af-email"
                type="email"
                value={form.email}
                onChange={set("email")}
                placeholder="you@example.com"
                autoComplete="email"
                className={errors.email ? "err" : ""}
              />
              {errors.email && <div className="err-msg">{errors.email}</div>}
            </div>

            <div className="field">
              <label htmlFor="af-pass">Password</label>
              <input
                id="af-pass"
                type="password"
                value={form.password}
                onChange={set("password")}
                placeholder="Minimum 6 characters"
                autoComplete={mode === "signup" ? "new-password" : "current-password"}
                className={errors.password ? "err" : ""}
              />
              {errors.password && <div className="err-msg">{errors.password}</div>}
            </div>

            {mode === "signup" && (
              <div className="field">
                <label htmlFor="af-ref">Referral Code (Optional — Get ₹25 Bonus)</label>
                <input
                  id="af-ref"
                  value={form.refCode}
                  onChange={(e) => setForm((f) => ({ ...f, refCode: e.target.value.toUpperCase() }))}
                  placeholder="e.g. REF101"
                />
              </div>
            )}

            {notice && <div className="notice" style={{ marginBottom: 14 }}>{notice}</div>}

            <button className="btn btn-primary btn-block" disabled={busy}>
              {busy ? "Please wait…" : mode === "signup" ? "Create Account" : "Sign In"}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
