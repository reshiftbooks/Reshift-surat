"use client";

import { useState, useEffect } from "react";
import { supabase } from "@/lib/supabase";
import { useApp } from "@/lib/AppContext";
import { CloseIcon, CheckIcon } from "./Icons";

async function lookupReferralOwner(code) {
  const clean = (code || "").trim().toUpperCase();
  if (clean.length < 3) return null;

  const { data: byRef } = await supabase
    .from("profiles")
    .select("id, full_name, referral_code, user_code")
    .ilike("referral_code", clean)
    .limit(1);

  if (byRef && byRef.length > 0) {
    return byRef[0].full_name || "Valid Referrer";
  }

  const { data: byUser } = await supabase
    .from("profiles")
    .select("id, full_name, referral_code, user_code")
    .ilike("user_code", clean)
    .limit(1);

  if (byUser && byUser.length > 0) {
    return byUser[0].full_name || "Valid Referrer";
  }

  return null;
}

export default function AuthModal() {
  const { authModal, setAuthModal, pushToast } = useApp();
  const [mode, setMode] = useState("login");
  const [step, setStep] = useState("form"); // "form" | "otp"
  const [fullName, setFullName] = useState("");
  const [mobile, setMobile] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [refCode, setRefCode] = useState("");
  const [refValid, setRefValid] = useState(null);
  const [otpCode, setOtpCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [errMsg, setErrMsg] = useState("");

  useEffect(() => {
    if (!authModal) return;
    if (authModal === "signup" || authModal === "login") {
      setMode(authModal);
    }
    setStep("form");
    setOtpCode("");
    setErrMsg("");

    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      const urlRef = (params.get("ref") || "").trim().toUpperCase();
      const savedRef = (localStorage.getItem("reshift_ref") || "").trim().toUpperCase();
      const picked = urlRef || savedRef;
      if (picked) {
        localStorage.setItem("reshift_ref", picked);
        setRefCode(picked);
      }
    }
  }, [authModal]);

  useEffect(() => {
    const clean = refCode.trim().toUpperCase();
    if (clean.length < 3) {
      setRefValid(null);
      return;
    }
    let alive = true;
    const t = setTimeout(async () => {
      const ownerName = await lookupReferralOwner(clean);
      if (!alive) return;
      if (ownerName) {
        setRefValid(ownerName);
      } else {
        setRefValid(null);
      }
    }, 300);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [refCode]);

  if (!authModal) return null;

  const close = () => {
    setAuthModal(null);
    setStep("form");
    setOtpCode("");
    setErrMsg("");
  };

  const finalizeProfileAfterVerify = async (userId) => {
    if (!userId) return;
    const cleanMobile = mobile.replace(/\D/g, "").slice(-10);
    await supabase
      .from("profiles")
      .update({
        ...(fullName.trim() ? { full_name: fullName.trim() } : {}),
        ...(cleanMobile.length === 10 ? { mobile: cleanMobile } : {}),
      })
      .eq("id", userId);

    const cleanRef = refCode.trim().toUpperCase();
    if (cleanRef) {
      await supabase.rpc("apply_referral_on_signup", {
        p_new_user_id: userId,
        p_ref_code: cleanRef,
      });
    }
  };

  const handleVerifyOtp = async (e) => {
    e.preventDefault();
    setErrMsg("");
    const token = otpCode.replace(/\D/g, "").trim();
    if (token.length < 6) {
      setErrMsg("Enter the 6-digit code sent to your email.");
      return;
    }

    setBusy(true);
    try {
      const cleanEmail = email.trim().toLowerCase();
      const { data, error } = await supabase.auth.verifyOtp({
        email: cleanEmail,
        token,
        type: "signup",
      });
      if (error) {
        setErrMsg(error.message || "Invalid or expired OTP code. Check your email or resend.");
        return;
      }
      if (data?.user?.id) {
        await finalizeProfileAfterVerify(data.user.id);
      }
      pushToast("Email verified! Welcome to ReShift.", "success");
      close();
    } finally {
      setBusy(false);
    }
  };

  const handleResendOtp = async () => {
    setErrMsg("");
    setBusy(true);
    try {
      const cleanEmail = email.trim().toLowerCase();
      const { error } = await supabase.auth.resend({
        type: "signup",
        email: cleanEmail,
      });
      if (error) {
        setErrMsg(error.message);
      } else {
        pushToast("New verification code sent to your email.", "info");
      }
    } finally {
      setBusy(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrMsg("");

    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !password) {
      setErrMsg("Please enter your email and password.");
      return;
    }

    setBusy(true);
    try {
      if (mode === "login") {
        const { error } = await supabase.auth.signInWithPassword({
          email: cleanEmail,
          password,
        });
        if (error) {
          if (error.message.toLowerCase().includes("email not confirmed")) {
            setErrMsg("Email not verified yet. Enter the 6-digit code sent to your email.");
            setStep("otp");
          } else {
            setErrMsg(error.message);
          }
          return;
        }
        pushToast("Welcome back to ReShift!", "success");
        close();
      } else {
        if (!fullName.trim()) {
          setErrMsg("Please enter your full name.");
          return;
        }
        const cleanMobile = mobile.replace(/\D/g, "").slice(-10);
        if (cleanMobile.length !== 10) {
          setErrMsg("Please enter a valid 10-digit mobile number.");
          return;
        }

        const cleanRef = refCode.trim().toUpperCase();

        const { data, error } = await supabase.auth.signUp({
          email: cleanEmail,
          password,
          options: {
            emailRedirectTo: typeof window !== "undefined" ? window.location.origin : undefined,
            data: {
              full_name: fullName.trim(),
              mobile: cleanMobile,
              referred_by_code: cleanRef || null,
            },
          },
        });

        if (error) {
          setErrMsg(error.message);
          return;
        }

        if (data?.session) {
          if (data?.user?.id) await finalizeProfileAfterVerify(data.user.id);
          pushToast("Account created! Welcome to ReShift.", "success");
          close();
        } else {
          setStep("otp");
          pushToast("6-digit verification code sent to your email.", "info");
        }
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="overlay open" onClick={close} role="dialog" aria-modal="true">
      <div className="sheet" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-handle" />
        <button className="sheet-close" onClick={close} aria-label="Close">
          <CloseIcon size={17} />
        </button>

        <div className="auth-body">
          {step === "otp" ? (
            <div>
              <div className="eyebrow">Email Verification Required</div>
              <h2 className="auth-title" style={{ marginBottom: 8 }}>Enter 6-digit code</h2>
              <p style={{ fontSize: 13, color: "var(--ink-soft)", lineHeight: 1.5, marginBottom: 12 }}>
                We sent a verification code to <strong>{email}</strong> (check Inbox or Spam). Type the 6-digit OTP below to activate your account safely.
              </p>

              {errMsg && (
                <div
                  className="notice"
                  style={{
                    background: "rgba(239,68,68,0.08)",
                    borderColor: "rgba(239,68,68,0.35)",
                    color: "#b91c1c",
                    marginBottom: 12,
                    fontSize: 12.5,
                  }}
                >
                  <span>{errMsg}</span>
                </div>
              )}

              <form onSubmit={handleVerifyOtp} noValidate>
                <div className="field">
                  <label htmlFor="au-otp">6-Digit Email OTP</label>
                  <input
                    id="au-otp"
                    value={otpCode}
                    onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, "").slice(0, 8))}
                    inputMode="numeric"
                    placeholder="123456"
                    style={{ letterSpacing: "0.25em", fontWeight: 700, fontSize: 18, textAlign: "center" }}
                  />
                </div>
                <button className="btn btn-emerald btn-block" disabled={busy}>
                  <CheckIcon size={16} /> {busy ? "Verifying…" : "Verify & Activate Account"}
                </button>
              </form>

              <div style={{ display: "flex", justifyContent: "space-between", marginTop: 12, fontSize: 12.5 }}>
                <button type="button" className="manual-link" disabled={busy} onClick={handleResendOtp}>
                  Resend Code
                </button>
                <button type="button" className="manual-link" onClick={() => { setStep("form"); setMode("login"); }}>
                  Already clicked email link? Sign In
                </button>
              </div>
            </div>
          ) : (
            <>
              <div className="eyebrow">ReShift Surat</div>
              <h2 className="auth-title">
                {mode === "login" ? "Welcome back" : "Create your account"}
              </h2>

              {errMsg && (
                <div
                  className="notice"
                  style={{
                    background: "rgba(239,68,68,0.08)",
                    borderColor: "rgba(239,68,68,0.35)",
                    color: "#b91c1c",
                    marginBottom: 12,
                    fontSize: 12.5,
                  }}
                >
                  <span>{errMsg}</span>
                </div>
              )}

              <form onSubmit={handleSubmit} noValidate>
                {mode === "signup" && (
                  <>
                    <div className="field">
                      <label htmlFor="au-name">Full Name</label>
                      <input
                        id="au-name"
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder="e.g. Priya Sharma"
                      />
                    </div>
                    <div className="field">
                      <label htmlFor="au-mob">Mobile Number (WhatsApp)</label>
                      <input
                        id="au-mob"
                        value={mobile}
                        onChange={(e) => setMobile(e.target.value.replace(/\D/g, "").slice(0, 10))}
                        inputMode="numeric"
                        placeholder="10-digit mobile number"
                      />
                    </div>
                  </>
                )}

                <div className="field">
                  <label htmlFor="au-email">Email Address</label>
                  <input
                    id="au-email"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                  />
                </div>

                <div className="field">
                  <label htmlFor="au-pass">Password</label>
                  <input
                    id="au-pass"
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Minimum 6 characters"
                  />
                </div>

                {mode === "signup" && (
                  <div className="field">
                    <label htmlFor="au-ref">Referral Code (Optional)</label>
                    <input
                      id="au-ref"
                      value={refCode}
                      onChange={(e) => setRefCode(e.target.value.toUpperCase())}
                      placeholder="Auto-filled from invite link or enter code"
                    />
                    {refValid && (
                      <div className="hint" style={{ color: "var(--emerald-deep)", fontWeight: 600 }}>
                        ✓ Referral code active ({refValid}) — Will apply on signup!
                      </div>
                    )}
                    {!refValid && refCode.trim().length >= 3 && (
                      <div className="hint" style={{ color: "var(--ink-soft)" }}>
                        Referral code <strong>{refCode.trim().toUpperCase()}</strong> saved for your signup.
                      </div>
                    )}
                  </div>
                )}

                <button className="btn btn-emerald btn-block" disabled={busy}>
                  {busy
                    ? "Please wait…"
                    : mode === "login"
                      ? "Sign In"
                      : "Send Verification Code"}
                </button>
              </form>

              <div style={{ textAlign: "center", marginTop: 14, fontSize: 13 }}>
                {mode === "login" ? (
                  <>
                    New to ReShift?{" "}
                    <button
                      type="button"
                      className="manual-link"
                      onClick={() => {
                        setMode("signup");
                        setErrMsg("");
                      }}
                    >
                      Create an account
                    </button>
                  </>
                ) : (
                  <>
                    Already have an account?{" "}
                    <button
                      type="button"
                      className="manual-link"
                      onClick={() => {
                        setMode("login");
                        setErrMsg("");
                      }}
                    >
                      Sign In
                    </button>
                  </>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
