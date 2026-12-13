"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { inr } from "@/lib/constants";
import { useApp } from "@/lib/AppContext";
import { WalletIcon, SearchIcon, CheckIcon, CloseIcon } from "./Icons";

const HISTORY_KEY = "reshift_admin_wallet_logs_v1";

const QUICK_REASONS = [
  "Pickup cash change balance",
  "Goodwill / Loyalty bonus",
  "Order refund adjustment",
  "Buyback credit adjustment",
];

export default function AdminUsersWallet() {
  const { pushToast } = useApp();
  const [users, setUsers] = useState(null);
  const [query, setQuery] = useState("");
  const [selectedUser, setSelectedUser] = useState(null);

  const [mode, setMode] = useState("add");
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");
  const [confirmStep, setConfirmStep] = useState(false);
  const [busy, setBusy] = useState(false);

  const [logs, setLogs] = useState([]);
  const [logSearch, setLogSearch] = useState("");

  const loadUsers = async () => {
    const { data, error } = await supabase
      .from("profiles")
      .select("id, user_code, full_name, mobile, email, wallet_balance")
      .order("full_name", { ascending: true });
    if (error) pushToast(error.message, "error");
    setUsers(data || []);
  };

  useEffect(() => {
    loadUsers();
    try {
      const saved = JSON.parse(localStorage.getItem(HISTORY_KEY) || "[]");
      setLogs(Array.isArray(saved) ? saved : []);
    } catch {
      setLogs([]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const pickUser = (u) => {
    setSelectedUser(u);
    setConfirmStep(false);
    setAmount("");
    setReason("");
  };

  const initiateConfirm = (e) => {
    e.preventDefault();
    if (!selectedUser) {
      pushToast("Select a user first", "error");
      return;
    }
    const amt = Number(amount);
    if (!amt || amt <= 0) {
      pushToast("Enter a valid amount in ₹", "error");
      return;
    }
    if (mode === "deduct" && amt > Number(selectedUser.wallet_balance || 0)) {
      pushToast(`Cannot deduct more than current balance (${inr(selectedUser.wallet_balance || 0)})`, "error");
      return;
    }
    if (!reason.trim()) {
      pushToast("Select or type a reason for audit history", "error");
      return;
    }
    setConfirmStep(true);
  };

  const executeTransfer = async () => {
    if (!selectedUser || busy) return;
    const amt = Number(amount);
    const prevBal = Number(selectedUser.wallet_balance || 0);
    const nextBal = mode === "add" ? prevBal + amt : Math.max(0, prevBal - amt);

    setBusy(true);
    const { error } = await supabase
      .from("profiles")
      .update({ wallet_balance: nextBal })
      .eq("id", selectedUser.id);
    setBusy(false);

    if (error) {
      pushToast(error.message, "error");
      return;
    }

    const entry = {
      id: `WLT-${Date.now()}`,
      at: new Date().toISOString(),
      user_id: selectedUser.id,
      user_code: selectedUser.user_code || "USR",
      full_name: selectedUser.full_name || "Reader",
      mobile: selectedUser.mobile || "",
      mode,
      amount: amt,
      prev_balance: prevBal,
      new_balance: nextBal,
      reason: reason.trim(),
    };

    const updatedLogs = [entry, ...logs];
    setLogs(updatedLogs);
    try {
      localStorage.setItem(HISTORY_KEY, JSON.stringify(updatedLogs));
    } catch {}

    setUsers((prev) =>
      prev.map((u) => (u.id === selectedUser.id ? { ...u, wallet_balance: nextBal } : u))
    );
    setSelectedUser((prev) => ({ ...prev, wallet_balance: nextBal }));
    setConfirmStep(false);
    setAmount("");
    setReason("");

    pushToast(
      `${mode === "add" ? "Credited" : "Deducted"} ${inr(amt)} ${mode === "add" ? "to" : "from"} ${entry.full_name} (${entry.user_code})`,
      "success"
    );
  };

  const suggestions = (users || []).filter((u) => {
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return (
      (u.full_name || "").toLowerCase().includes(q) ||
      (u.mobile || "").includes(q) ||
      (u.user_code || "").toLowerCase().includes(q) ||
      (u.email || "").toLowerCase().includes(q)
    );
  });

  const filteredLogs = logs.filter((l) => {
    const q = logSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      (l.full_name || "").toLowerCase().includes(q) ||
      (l.user_code || "").toLowerCase().includes(q) ||
      (l.mobile || "").includes(q) ||
      (l.reason || "").toLowerCase().includes(q)
    );
  });

  return (
    <>
      <div className="panel mt-20">
        <h3 className="panel-title">
          <WalletIcon size={17} /> Manual Wallet Credit &amp; Adjustment
        </h3>

        {/* Search & Instant Suggestions */}
        <div className="search-bar" style={{ marginBottom: 12 }}>
          <SearchIcon size={17} />
          <input
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setConfirmStep(false);
            }}
            placeholder="Search reader by name, mobile number, email, or USR-code…"
            aria-label="Search reader"
          />
          {query && (
            <button
              type="button"
              className="mini-btn"
              onClick={() => setQuery("")}
              aria-label="Clear search"
            >
              <CloseIcon size={14} />
            </button>
          )}
        </div>

        {users === null ? (
          <div className="empty"><p>Loading readers…</p></div>
        ) : suggestions.length === 0 ? (
          <div className="notice">No reader matched &ldquo;{query}&rdquo;.</div>
        ) : (
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fill, minmax(230px, 1fr))",
              gap: 8,
              marginBottom: 14,
            }}
          >
            {suggestions.slice(0, 8).map((u) => {
              const active = selectedUser?.id === u.id;
              return (
                <button
                  type="button"
                  key={u.id}
                  onClick={() => pickUser(u)}
                  style={{
                    textAlign: "left",
                    padding: "10px 12px",
                    borderRadius: 12,
                    border: active ? "2px solid var(--emerald)" : "1px solid var(--line)",
                    background: active ? "var(--emerald-soft)" : "var(--bg)",
                    cursor: "pointer",
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6 }}>
                    <strong style={{ fontSize: 13.5 }}>{u.full_name || "Unnamed Reader"}</strong>
                    <span className="user-code-badge">{u.user_code || "USR"}</span>
                  </div>
                  <div className="meta-line" style={{ marginTop: 3 }}>
                    {u.mobile ? `+91 ${u.mobile}` : u.email}
                  </div>
                  <div style={{ fontSize: 12.5, fontWeight: 700, color: "var(--emerald-deep)", marginTop: 4 }}>
                    Balance: {inr(u.wallet_balance || 0)}
                  </div>
                </button>
              );
            })}
          </div>
        )}

        {/* Selected User Transfer Box */}
        {selectedUser && (
          <div className="offer-editor fade-in">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8, marginBottom: 12 }}>
              <div>
                <div style={{ fontSize: 11, fontWeight: 700, color: "var(--emerald-deep)", textTransform: "uppercase" }}>
                  Selected Recipient
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 2 }}>
                  <strong style={{ fontSize: 16 }}>{selectedUser.full_name}</strong>
                  <span className="user-code-badge">{selectedUser.user_code}</span>
                </div>
                <div className="meta-line">
                  {selectedUser.mobile ? `+91 ${selectedUser.mobile}` : selectedUser.email}
                </div>
              </div>
              <div className="calc-box" style={{ margin: 0, padding: "8px 14px" }}>
                <div className="calc-label">Current Wallet</div>
                <div className="calc-amount" style={{ fontSize: 18 }}>
                  {inr(selectedUser.wallet_balance || 0)}
                </div>
              </div>
            </div>

            <form onSubmit={initiateConfirm}>
              <div className="reason-chips" style={{ marginBottom: 10 }}>
                <button
                  type="button"
                  className={`chip-btn ${mode === "add" ? "active" : ""}`}
                  onClick={() => { setMode("add"); setConfirmStep(false); }}
                >
                  + Credit Money to Wallet
                </button>
                <button
                  type="button"
                  className={`chip-btn ${mode === "deduct" ? "active" : ""}`}
                  onClick={() => { setMode("deduct"); setConfirmStep(false); }}
                >
                  − Deduct Money from Wallet
                </button>
              </div>

              <div className="field-row">
                <div className="field">
                  <label htmlFor="wlt-amount">Amount (₹)</label>
                  <input
                    id="wlt-amount"
                    value={amount}
                    inputMode="numeric"
                    onChange={(e) => {
                      setAmount(e.target.value.replace(/[^0-9]/g, ""));
                      setConfirmStep(false);
                    }}
                    placeholder="e.g. 50"
                  />
                </div>
                <div className="field">
                  <label htmlFor="wlt-reason">Reason (Required for History)</label>
                  <input
                    id="wlt-reason"
                    value={reason}
                    onChange={(e) => {
                      setReason(e.target.value);
                      setConfirmStep(false);
                    }}
                    placeholder="e.g. Pickup cash change balance"
                  />
                </div>
              </div>

              <div className="reason-chips" style={{ marginBottom: 12 }}>
                {QUICK_REASONS.map((r) => (
                  <button
                    type="button"
                    key={r}
                    className={`chip-btn ${reason === r ? "active" : ""}`}
                    onClick={() => { setReason(r); setConfirmStep(false); }}
                  >
                    {r}
                  </button>
                ))}
              </div>

              {!confirmStep ? (
                <button type="submit" className="btn btn-emerald btn-sm">
                  Review &amp; Verify Transfer →
                </button>
              ) : (
                <div
                  className="notice fade-in"
                  style={{
                    flexDirection: "column",
                    alignItems: "flex-start",
                    gap: 10,
                    background: mode === "add" ? "var(--emerald-soft)" : "#fef2f2",
                    borderColor: mode === "add" ? "var(--emerald)" : "#ef4444",
                  }}
                >
                  <div style={{ fontSize: 13.5, lineHeight: 1.45 }}>
                    <strong>Double-Check Before Confirming:</strong><br />
                    {mode === "add" ? "Credit" : "Deduct"}{" "}
                    <strong>{inr(amount)}</strong> {mode === "add" ? "to" : "from"}{" "}
                    <strong>{selectedUser.full_name}</strong> ({selectedUser.user_code} ·{" "}
                    {selectedUser.mobile ? `+91 ${selectedUser.mobile}` : selectedUser.email})?<br />
                    Balance will change:{" "}
                    <strong>{inr(selectedUser.wallet_balance || 0)}</strong> →{" "}
                    <strong>
                      {inr(
                        mode === "add"
                          ? Number(selectedUser.wallet_balance || 0) + Number(amount)
                          : Math.max(0, Number(selectedUser.wallet_balance || 0) - Number(amount))
                      )}
                    </strong>
                  </div>

                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                    <button
                      type="button"
                      className="btn btn-emerald btn-sm"
                      disabled={busy}
                      onClick={executeTransfer}
                    >
                      <CheckIcon size={15} /> {busy ? "Processing…" : "Yes, Confirm & Update Wallet"}
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      disabled={busy}
                      onClick={() => setConfirmStep(false)}
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}
            </form>
          </div>
        )}
      </div>

      {/* Wallet Adjustment Audit History */}
      <div className="panel mt-20">
        <h3 className="panel-title">Wallet Credit &amp; Adjustment History</h3>

        {logs.length > 0 && (
          <div className="search-bar" style={{ marginBottom: 12 }}>
            <SearchIcon size={16} />
            <input
              value={logSearch}
              onChange={(e) => setLogSearch(e.target.value)}
              placeholder="Filter history by reader name, USR-code, or reason…"
            />
          </div>
        )}

        {filteredLogs.length === 0 ? (
          <div className="empty">
            <div className="empty-title">No manual wallet entries yet</div>
            <p>Every manual credit or deduction you make will be logged here with timestamp &amp; balance trail.</p>
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {filteredLogs.map((l) => (
              <div key={l.id} className="coupon-item" style={{ flexWrap: "wrap", gap: 8 }}>
                <div style={{ flex: 1, minWidth: 180 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                    <strong>{l.full_name}</strong>
                    <span className="user-code-badge">{l.user_code}</span>
                    {l.mobile && <span className="meta-line">+91 {l.mobile}</span>}
                  </div>
                  <div style={{ fontSize: 12.5, marginTop: 3 }}>{l.reason}</div>
                  <div className="meta-line" style={{ marginTop: 2 }}>
                    {new Date(l.at).toLocaleString("en-IN", {
                      day: "numeric",
                      month: "short",
                      year: "numeric",
                      hour: "numeric",
                      minute: "2-digit",
                    })}{" "}
                    · Balance: {inr(l.prev_balance)} → {inr(l.new_balance)}
                  </div>
                </div>

                <strong
                  style={{
                    fontSize: 15,
                    color: l.mode === "add" ? "var(--emerald-deep)" : "#dc2626",
                  }}
                >
                  {l.mode === "add" ? `+ ${inr(l.amount)}` : `− ${inr(l.amount)}`}
                </strong>
              </div>
            ))}
          </div>
        )}
      </div>
    </>
  );
}
