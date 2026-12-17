"use client";

import { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { useApp } from "@/lib/AppContext";
import { CloseIcon } from "./Icons";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MOBILE_RE = /^[6-9]\d{9}$/;
const OTP_RESEND_SECONDS = 60;

const sanitizeOtp = (value) => String(value || "").replace(/\D/g, "").slice(0, 6);

export default function AuthModal() {
  const { authModal, setAuthModal, runPendingAction, pushToast, fetchProfile } = useApp();
  const router = useRouter();
  const pathname = usePathname();

  const open = !!authModal;
  // step: "login" | "signup" | "signup_otp" | "forgot_email" | "forgot_reset"
  const [step, setStep] = useState("signup");
  const [form, setForm] = useState({ fullName: "", mobile: "", email: "", password: "", refCode: "" });
  const [pendingSignup, setPendingSignup] = useState({ email: "", refCode: "" });
  const [forgotEmail, setForgotEmail] = useState("");
  const [otp, setOtp] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [recoveryVerified, setRecoveryVerified] = useState(false);
  const [verifiedUserId, setVerifiedUserId] = useState(null);
  const [resendTimer, setResendTimer] = useState(0);
  const [resending, setResending] = useState(false);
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
      setStep(authModal === "login" ? "login" : "signup");
      setErrors({});
      setNotice(null);
      setOtp("");
      setNewPassword("");
      setConfirmPassword("");
      setRecoveryVerified(false);
      setVerifiedUserId(null);
      setResendTimer(0);
      document.body.classList.add("modal-open");
    } else {
      document.body.classList.remove("modal-open");
    }
    return () => document.body.classList.remove("modal-open");
  }, [open, authModal]);

  useEffect(() => {
    if (!open || resendTimer <= 0) return;
    const timerId = setTimeout(() => {
      setResendTimer((sec) => (sec > 0 ? sec - 1 : 0));
    }, 1000);
    return () => clearTimeout(timerId);
  }, [open, resendTimer]);

  if (!open) return null;

  const set = (k) => (e) => {
    const val = e.target.value;
    setForm((f) => ({ ...f, [k]: val }));
    if (errors[k]) setErrors((prev) => ({ ...prev, [k]: undefined }));
  };

  const handleOtpChange = (e) => {
    const clean = sanitizeOtp(e.target.value);
    setOtp(clean);
    if (errors.otp) setErrors((prev) => ({ ...prev, otp: undefined }));
  };

  const handleOtpPaste = (e) => {
    e.preventDefault();
    const pasted = sanitizeOtp(e.clipboardData?.getData("text") || "");
    if (pasted) {
      setOtp(pasted);
      if (errors.otp) setErrors((prev) => ({ ...prev, otp: undefined }));
    }
  };

  const switchMainTab = (nextTab) => {
    setStep(nextTab);
    setErrors({});
    setNotice(null);
  };

  const completeSignupSession = async (userId, refCode) => {
    let refMsg = "";
    if (refCode) {
      const { data: refRes } = await supabase.rpc("apply_referral_code", {
        p_new_user_id: userId,
        p_ref_code: refCode,
      });
      if (refRes?.ok) {
        refMsg = " ₹25 Welcome Referral Bonus added to your wallet!";
        try {
          localStorage.removeItem("reshift_ref_code");
        } catch {}
      }
    }
    await fetchProfile(userId);
    setAuthModal(null);
    pushToast(`Welcome to ReShift! Your account is ready.${refMsg}`, "success");
    if (pathname === "/admin") router.refresh();
    setTimeout(runPendingAction, 120);
  };

  const validate = () => {
    const errs = {};
    if (step === "signup") {
      if (!form.fullName.trim() || form.fullName.trim().length < 2)
        errs.fullName = "Enter your full name";
      if (!MOBILE_RE.test(form.mobile.replace(/\s|-/g, "").replace(/^\+?91/, "")))
        errs.mobile = "Enter a valid 10-digit mobile number";
      if (!EMAIL_RE.test(form.email.trim())) errs.email = "Enter a valid email address";
      if (form.password.length < 6) errs.password = "Password must be at least 6 characters";
    } else if (step === "login") {
      if (!EMAIL_RE.test(form.email.trim())) errs.email = "Enter a valid email address";
      if (form.password.length < 6) errs.password = "Password must be at least 6 characters";
    } else if (step === "signup_otp") {
      if (otp.length !== 6) errs.otp = "Enter the 6-digit OTP sent to your email";
    } else if (step === "forgot_email") {
      if (!EMAIL_RE.test(forgotEmail.trim())) errs.forgotEmail = "Enter a valid email address";
    } else if (step === "forgot_reset") {
      if (!recoveryVerified && otp.length !== 6)
        errs.otp = "Enter the 6-digit OTP sent to your email";
      if (newPassword.length < 6)
        errs.newPassword = "New password must be at least 6 characters";
      if (confirmPassword !== newPassword)
        errs.confirmPassword = "Passwords do not match";
    }
    setErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const handleResendOtp = async () => {
    if (resendTimer > 0 || resending || busy) return;
    setResending(true);
    setNotice(null);
    try {
      if (step === "signup_otp") {
        const { error } = await supabase.auth.resend({
          type: "signup",
          email: pendingSignup.email,
        });
        if (error) {
          setNotice(error.message);
          return;
        }
        setResendTimer(OTP_RESEND_SECONDS);
        setNotice(`A new 6-digit OTP has been sent to ${pendingSignup.email}.`);
      } else if (step === "forgot_reset") {
        const { error } = await supabase.auth.resetPasswordForEmail(forgotEmail.trim());
        if (error) {
          setNotice(error.message);
          return;
        }
        setRecoveryVerified(false);
        setVerifiedUserId(null);
        setResendTimer(OTP_RESEND_SECONDS);
        setNotice(`A new 6-digit OTP has been sent to ${forgotEmail.trim()}.`);
      }
    } finally {
      setResending(false);
    }
  };

  const submit = async (e) => {
    e.preventDefault();
    if (!validate() || busy) return;
    setBusy(true);
    setNotice(null);
    try {
      if (step === "signup") {
        const email = form.email.trim();
        const mobile = form.mobile.replace(/\s|-/g, "").replace(/^\+?91/, "");
        const refCode = form.refCode.trim().toUpperCase();
        const { data, error } = await supabase.auth.signUp({
          email,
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
        if (data?.user?.identities && data.user.identities.length === 0) {
          setErrors({ email: "This email is already registered. Try signing in." });
          return;
        }
        if (data?.session && data?.user) {
          await completeSignupSession(data.user.id, refCode);
          return;
        }
        setPendingSignup({ email, refCode });
        setOtp("");
        setErrors({});
        setResendTimer(OTP_RESEND_SECONDS);
        setStep("signup_otp");
        setNotice(`We've sent a 6-digit OTP to ${email}.`);
      } else if (step === "signup_otp") {
        const { data, error } = await supabase.auth.verifyOtp({
          email: pendingSignup.email,
          token: otp,
          type: "signup",
        });
        if (error) {
          setErrors({ otp: "Invalid or expired OTP. Please check and try again." });
          return;
        }
        if (!data?.user) {
          setNotice("Verification succeeded, please try signing in.");
          return;
        }
        await completeSignupSession(data.user.id, pendingSignup.refCode);
      } else if (step === "login") {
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
      } else if (step === "forgot_email") {
        const email = forgotEmail.trim();
        const { error } = await supabase.auth.resetPasswordForEmail(email);
        if (error) {
          setNotice(error.message);
          return;
        }
        setOtp("");
        setNewPassword("");
        setConfirmPassword("");
        setRecoveryVerified(false);
        setVerifiedUserId(null);
        setErrors({});
        setResendTimer(OTP_RESEND_SECONDS);
        setStep("forgot_reset");
        setNotice(`We've sent a 6-digit OTP to ${email}.`);
      } else if (step === "forgot_reset") {
        let uid = verifiedUserId;
        if (!recoveryVerified) {
          const { data: verifyData, error: verifyError } = await supabase.auth.verifyOtp({
            email: forgotEmail.trim(),
            token: otp,
            type: "recovery",
          });
          if (verifyError) {
            setErrors({ otp: "Invalid or expired OTP. Please check and try again." });
            return;
          }
          uid = verifyData?.user?.id || null;
          setRecoveryVerified(true);
          setVerifiedUserId(uid);
        }

        const { data: updateData, error: updateError } = await supabase.auth.updateUser({
          password: newPassword,
        });
        if (updateError) {
          setNotice(updateError.message);
          return;
        }

        const finalUid = updateData?.user?.id || uid;
        if (finalUid) {
          await fetchProfile(finalUid);
        }
        setAuthModal(null);
        pushToast("Password updated! You are now signed in.", "success");
        if (pathname === "/admin") router.refresh();
        setTimeout(runPendingAction, 120);
      }
    } finally {
      setBusy(false);
    }
  };

  const getHeaderCopy = () => {
    switch (step) {
      case "signup":
        return {
          title: "Create your account",
          sub: "Sign up to buy, sell, and build your wallet. It takes under a minute.",
        };
      case "signup_otp":
        return {
          title: "Verify your email",
          sub: `Enter the 6-digit code sent to ${pendingSignup.email}`,
        };
      case "forgot_email":
        return {
          title: "Reset your password",
          sub: "Enter your registered email to receive a 6-digit verification OTP.",
        };
      case "forgot_reset":
        return {
          title: "Enter OTP & new password",
          sub: `Enter the 6-digit OTP sent to ${forgotEmail.trim()} and choose a new password.`,
        };
      case "login":
      default:
        return {
          title: "Welcome back",
          sub: "Sign in to continue to your cart, wallet, and books.",
        };
    }
  };

  const headerCopy = getHeaderCopy();

  const getSubmitLabel = () => {
    if (busy) return "Please wait…";
    if (step === "signup") return "Create Account";
    if (step === "signup_otp") return "Verify & Continue";
    if (step === "forgot_email") return "Send 6-Digit OTP";
    if (step === "forgot_reset") return "Verify & Update Password";
    return "Sign In";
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
          <h2 className="auth-title">{headerCopy.title}</h2>
          <p className="auth-sub">{headerCopy.sub}</p>

          {(step === "login" || step === "signup") && (
            <div className="auth-tabs">
              <button
                type="button"
                className={`auth-tab ${step === "login" ? "active" : ""}`}
                onClick={() => switchMainTab("login")}
              >
                Sign In
              </button>
              <button
                type="button"
                className={`auth-tab ${step === "signup" ? "active" : ""}`}
                onClick={() => switchMainTab("signup")}
              >
                Sign Up
              </button>
            </div>
          )}

          <form onSubmit={submit} noValidate>
            {step === "signup" && (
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

            {(step === "login" || step === "signup") && (
              <>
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
                  <div className="auth-label-row">
                    <label htmlFor="af-pass">Password</label>
                    {step === "login" && (
                      <button
                        type="button"
                        className="auth-text-btn"
                        onClick={() => {
                          setForgotEmail(form.email.trim());
                          setErrors({});
                          setNotice(null);
                          setStep("forgot_email");
                        }}
                      >
                        Forgot Password?
                      </button>
                    )}
                  </div>
                  <input
                    id="af-pass"
                    type="password"
                    value={form.password}
                    onChange={set("password")}
                    placeholder="Minimum 6 characters"
                    autoComplete={step === "signup" ? "new-password" : "current-password"}
                    className={errors.password ? "err" : ""}
                  />
                  {errors.password && <div className="err-msg">{errors.password}</div>}
                </div>
              </>
            )}

            {step === "signup" && (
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

            {step === "signup_otp" && (
              <div className="field">
                <div className="auth-label-row">
                  <label htmlFor="af-signup-otp">6-Digit Email OTP</label>
                  <button
                    type="button"
                    className="auth-text-btn"
                    onClick={() => {
                      setErrors({});
                      setNotice(null);
                      setStep("signup");
                    }}
                  >
                    Edit details
                  </button>
                </div>
                <input
                  id="af-signup-otp"
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  autoComplete="one-time-code"
                  maxLength={6}
                  value={otp}
                  onChange={handleOtpChange}
                  onPaste={handleOtpPaste}
                  placeholder="......"
                  autoFocus
                  className={`auth-otp-input ${errors.otp ? "err" : ""}`}
                />
                {errors.otp && <div className="err-msg">{errors.otp}</div>}
                <div className="auth-resend-row">
                  <span>Check Inbox or Spam folder</span>
                  <button
                    type="button"
                    className="auth-text-btn"
                    disabled={resendTimer > 0 || resending}
                    onClick={handleResendOtp}
                  >
                    {resending
                      ? "Sending…"
                      : resendTimer > 0
                      ? `Resend OTP in ${resendTimer}s`
                      : "Resend OTP"}
                  </button>
                </div>
              </div>
            )}

            {step === "forgot_email" && (
              <div className="field">
                <label htmlFor="af-forgot-email">Email Address</label>
                <input
                  id="af-forgot-email"
                  type="email"
                  value={forgotEmail}
                  onChange={(e) => {
                    setForgotEmail(e.target.value);
                    if (errors.forgotEmail)
                      setErrors((prev) => ({ ...prev, forgotEmail: undefined }));
                  }}
                  placeholder="you@example.com"
                  autoComplete="email"
                  autoFocus
                  className={errors.forgotEmail ? "err" : ""}
                />
                {errors.forgotEmail && <div className="err-msg">{errors.forgotEmail}</div>}
              </div>
            )}

            {step === "forgot_reset" && (
              <>
                <div className="field">
                  <div className="auth-label-row">
                    <label htmlFor="af-reset-otp">
                      {recoveryVerified ? "6-Digit OTP (Verified)" : "6-Digit Email OTP"}
                    </label>
                    <button
                      type="button"
                      className="auth-text-btn"
                      onClick={() => {
                        setErrors({});
                        setNotice(null);
                        setRecoveryVerified(false);
                        setVerifiedUserId(null);
                        setStep("forgot_email");
                      }}
                    >
                      Change email
                    </button>
                  </div>
                  <input
                    id="af-reset-otp"
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    autoComplete="one-time-code"
                    maxLength={6}
                    value={otp}
                    onChange={handleOtpChange}
                    onPaste={handleOtpPaste}
                    placeholder="......"
                    disabled={recoveryVerified}
                    autoFocus={!recoveryVerified}
                    className={`auth-otp-input ${errors.otp ? "err" : ""}`}
                  />
                  {errors.otp && <div className="err-msg">{errors.otp}</div>}
                  {!recoveryVerified && (
                    <div className="auth-resend-row">
                      <span>Check Inbox or Spam folder</span>
                      <button
                        type="button"
                        className="auth-text-btn"
                        disabled={resendTimer > 0 || resending}
                        onClick={handleResendOtp}
                      >
                        {resending
                          ? "Sending…"
                          : resendTimer > 0
                          ? `Resend OTP in ${resendTimer}s`
                          : "Resend OTP"}
                      </button>
                    </div>
                  )}
                </div>

                <div className="field">
                  <label htmlFor="af-new-pass">New Password</label>
                  <input
                    id="af-new-pass"
                    type="password"
                    value={newPassword}
                    onChange={(e) => {
                      setNewPassword(e.target.value);
                      if (errors.newPassword)
                        setErrors((prev) => ({ ...prev, newPassword: undefined }));
                    }}
                    placeholder="Minimum 6 characters"
                    autoComplete="new-password"
                    className={errors.newPassword ? "err" : ""}
                  />
                  {errors.newPassword && <div className="err-msg">{errors.newPassword}</div>}
                </div>

                <div className="field">
                  <label htmlFor="af-confirm-pass">Confirm New Password</label>
                  <input
                    id="af-confirm-pass"
                    type="password"
                    value={confirmPassword}
                    onChange={(e) => {
                      setConfirmPassword(e.target.value);
                      if (errors.confirmPassword)
                        setErrors((prev) => ({ ...prev, confirmPassword: undefined }));
                    }}
                    placeholder="Re-enter new password"
                    autoComplete="new-password"
                    className={errors.confirmPassword ? "err" : ""}
                  />
                  {errors.confirmPassword && (
                    <div className="err-msg">{errors.confirmPassword}</div>
                  )}
                </div>
              </>
            )}

            {notice && (
              <div className="notice" style={{ marginBottom: 14 }}>
                {notice}
              </div>
            )}

            <button className="btn btn-primary btn-block" disabled={busy}>
              {getSubmitLabel()}
            </button>

            {(step === "forgot_email" || step === "forgot_reset") && (
              <div className="auth-footer-link">
                Remember your password?{" "}
                <button
                  type="button"
                  className="auth-text-btn"
                  onClick={() => switchMainTab("login")}
                >
                  Back to Sign In
                </button>
              </div>
            )}
          </form>
        </div>
      </div>
    </div>
  );
}
