"use client";

import { Suspense } from "react";
import { useApp } from "@/lib/AppContext";
import SellFlow from "@/components/SellFlow";
import { SellIcon } from "@/components/Icons";

export default function SellPage() {
  const { session, requireAuth } = useApp();

  if (!session) {
    return (
      <main className="page">
        <div className="eyebrow">Sell Your Books</div>
        <h1 className="page-title">Sell Your Books</h1>
        <p className="page-sub">
          Instant payout estimate, 3 guided inspection photos, doorstep pickup in
          Surat — your identity stays private from buyers, always.
        </p>
        <div className="panel center">
          <div className="empty" style={{ padding: "18px 0" }}>
            <div className="empty-icon"><SellIcon size={26} /></div>
            <div className="empty-title">Sign in to start selling</div>
            <p>Your copies deserve a second shelf life — earn up to 35% of MRP.</p>
            <button className="btn btn-primary mt-14" onClick={() => requireAuth("signup")}>
              Sign Up to Sell
            </button>
          </div>
        </div>
      </main>
    );
  }

  return (
    <main className="page">
      <div className="eyebrow">Sell Your Books</div>
      <h1 className="page-title">Sell Your Books</h1>
      <p className="page-sub">
        Instant payout estimate, 3 guided inspection photos, doorstep pickup in
        Surat — your identity stays private from buyers, always.
      </p>

      <Suspense fallback={<div className="panel"><div className="empty"><p>Loading the sell form…</p></div></div>}>
        <SellFlow />
      </Suspense>
    </main>
  );
}
