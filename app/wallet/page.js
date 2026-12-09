"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { useApp } from "@/lib/AppContext";
import { inr } from "@/lib/constants";
import { PanelSkeleton } from "@/components/Skeletons";
import { WalletIcon, PlusIcon, SavingsIcon } from "@/components/Icons";

export default function WalletPage() {
  const { session, profile, requireAuth, pushToast } = useApp();
  const [txns, setTxns] = useState(null);

  useEffect(() => {
    if (!session) return;
    supabase
      .from("wallet_transactions")
      .select("*")
      .eq("user_id", session.user.id)
      .order("created_at", { ascending: false })
      .limit(30)
      .then(({ data }) => setTxns(data || []));
  }, [session, profile?.wallet_balance]);

  if (!session) {
    return (
      <main className="page">
        <div className="eyebrow">My Wallet</div>
        <h1 className="page-title">Your ReShift balance</h1>
        <p className="page-sub">
          Add money once, then check out in a single tap. Sign in to view your wallet.
        </p>
        <div className="panel center">
          <div className="empty" style={{ padding: "18px 0" }}>
            <div className="empty-icon"><WalletIcon size={26} /></div>
            <div className="empty-title">Sign in to open your wallet</div>
            <p>Wallet balance starts at ₹0 — top-ups launch with checkout.</p>
            <button className="btn btn-primary mt-14" onClick={() => requireAuth("signup", { type: "navigate", path: "/wallet" })}>
              Sign In / Sign Up
            </button>
          </div>
        </div>
      </main>
    );
  }

  const balance = Number(profile?.wallet_balance ?? 0);

  const addMoney = () => {
    pushToast("Wallet top-ups are launching soon", "info");
  };

  return (
    <main className="page">
      <div className="eyebrow">My Wallet</div>
      <h1 className="page-title">ReShift Wallet</h1>
      <p className="page-sub">Funds here auto-fill at checkout — no card typing, no friction.</p>

      <div className="wallet-hero fade-in">
        <div className="wallet-label">Available Balance</div>
        <div className="wallet-amount">{inr(balance)}</div>
      </div>

      <button
        className="btn btn-emerald btn-block"
        onClick={addMoney}
        style={{ marginTop: 14 }}
      >
        <PlusIcon size={17} /> Add Money
      </button>

      <div className="section-gap" />

      {txns === null ? (
        <PanelSkeleton lines={3} />
      ) : (
        <div className="panel">
          <h3 className="panel-title"><SavingsIcon size={16} /> Recent Activity</h3>
          {txns.length === 0 ? (
            <div className="empty">
              <div className="empty-icon"><WalletIcon size={24} /></div>
              <div className="empty-title">No wallet activity yet</div>
              <p>Your credits, refunds, and savings will appear here.</p>
            </div>
          ) : (
            txns.map((t) => (
              <div className="txn-row" key={t.id}>
                <div className={`txn-ic ${t.type.toLowerCase()}`}>
                  <SavingsIcon size={16} />
                </div>
                <div className="txn-desc">
                  <div className="t">{t.description || (t.type === "Credit" ? "Wallet credit" : "Wallet debit")}</div>
                  <div className="d">{new Date(t.created_at).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}</div>
                </div>
                <div className={`txn-amt ${t.type.toLowerCase()}`}>
                  {t.type === "Credit" ? "+" : "−"}{inr(t.amount)}
                </div>
              </div>
            ))
          )}
        </div>
      )}
    </main>
  );
}
