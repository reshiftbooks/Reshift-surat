"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import {
  inr,
  SELL_TIERS,
  calcPayout,
  round5,
  fetchReferenceMrp,
  LANGUAGES,
  BOOK_CATEGORIES,
} from "@/lib/constants";
import { useApp } from "@/lib/AppContext";
import ImageZoom from "./ImageZoom";
import {
  CheckIcon,
  PhoneIcon,
  ChatIcon,
  PinIcon,
  UploadIcon,
} from "./Icons";

const COUNTER_REASONS = [
  "Adjusted to actual printed/market MRP",
  "Visible cover/page wear",
  "Lower resale demand",
];
const HOLD_REASONS = [
  "Please share clear back cover MRP photo",
  "Please share clearer page condition photo",
];
const REJECT_REASONS = [
  "Pirated / Photocopy edition",
  "Heavy water or pen damage",
  "Study / Academic textbook not accepted",
];

const STATUS_META = {
  "Pending Review": { cls: "pending" },
  "On Hold - Action Needed": { cls: "hold" },
  "Counter-Offer Received": { cls: "counter" },
  "Approved - Ready for Pickup": { cls: "approved" },
  "Approved - Wallet Credited": { cls: "approved" },
  "Picked Up & Credited": { cls: "credited" },
  "Rejected": { cls: "rejected" },
};

function calcBuybackCredit(sellingPrice, condition = "Good") {
  const sp = Number(sellingPrice || 0);
  if (!sp) return 0;
  const pct = condition === "Mint" ? 0.20 : condition === "Good" ? 0.17 : 0.15;
  return Math.max(15, round5(sp * pct));
}

function StatusBadge({ status }) {
  const meta = STATUS_META[status] || { cls: "pending" };
  return <span className={`sr-badge ${meta.cls}`}>{status}</span>;
}

function ReasonChips({ options, value, onPick }) {
  return (
    <div className="reason-chips">
      {options.map((o) => (
        <button
          type="button"
          key={o}
          className={`chip-btn ${value === o ? "active" : ""}`}
          onClick={() => onPick(o)}
        >
          {o}
        </button>
      ))}
    </div>
  );
}

function CounterEditor({ req, sellerMobile, refMrp, onDone }) {
  const { pushToast } = useApp();
  const [verifiedMrp, setVerifiedMrp] = useState(
    req.verified_mrp || (req.mrp_not_printed ? "" : String(req.printed_mrp || ""))
  );
  const [custom, setCustom] = useState("");
  const [useCustom, setUseCustom] = useState(false);
  const [reason, setReason] = useState("");
  const [customReason, setCustomReason] = useState("");
  const [busy, setBusy] = useState(false);

  const tier = SELL_TIERS.find((t) => t.id === req.condition_grade) || SELL_TIERS[1];
  const autoPayout = calcPayout(verifiedMrp || 0, req.condition_grade);
  const finalPayout = useCustom && Number(custom) > 0 ? round5(Number(custom)) : autoPayout;

  const submit = async () => {
    if (!finalPayout || finalPayout <= 0) {
      pushToast("Enter a verified MRP or a custom payout", "error");
      return;
    }
    const finalReason = customReason.trim() || reason;
    if (!finalReason) {
      pushToast("Pick a reason chip or type a custom reason", "error");
      return;
    }
    setBusy(true);
    const { error } = await supabase
      .from("sell_requests")
      .update({
        status: "Counter-Offer Received",
        counter_offer: finalPayout,
        offer_reason: finalReason,
        verified_mrp: verifiedMrp ? Number(verifiedMrp) : null,
        reference_mrp: refMrp ?? null,
        offered_at: new Date().toISOString(),
      })
      .eq("id", req.id);
    setBusy(false);
    if (error) {
      pushToast(error.message, "error");
      return;
    }
    pushToast(`Counter-offer of ${inr(finalPayout)} sent to ${sellerMobile ? "seller" : req.title}`, "success");
    onDone();
  };

  return (
    <div className="offer-editor fade-in">
      <h4>Counter-Offer Builder</h4>
      <div className="field-row">
        <div className="field" style={{ marginBottom: 10 }}>
          <label htmlFor={`vmrp-${req.id}`}>Verified MRP (₹)</label>
          <input
            id={`vmrp-${req.id}`}
            value={verifiedMrp}
            onChange={(e) => setVerifiedMrp(e.target.value.replace(/[^0-9]/g, ""))}
            inputMode="numeric"
            placeholder="e.g. 399"
          />
          <div className="hint">Auto-recalculates the {tier.pct}% {req.condition_grade} payout</div>
        </div>
        <div className="field" style={{ marginBottom: 10 }}>
          <label htmlFor={`vpay-${req.id}`}>Auto Payout ({tier.pct}%)</label>
          <input id={`vpay-${req.id}`} value={inr(autoPayout)} disabled />
        </div>
      </div>
      <label className="check-row">
        <input type="checkbox" checked={useCustom} onChange={(e) => setUseCustom(e.target.checked)} />
        <span>Set a custom payout price instead</span>
      </label>
      {useCustom && (
        <div className="field mt-8">
          <label htmlFor={`vcustom-${req.id}`}>Custom Payout (₹)</label>
          <input
            id={`vcustom-${req.id}`}
            value={custom}
            onChange={(e) => setCustom(e.target.value.replace(/[^0-9]/g, ""))}
            inputMode="numeric"
            placeholder="e.g. 150"
          />
        </div>
      )}
      <div className="calc-box" style={{ margin: "10px 0" }}>
        <div className="calc-label">Final Offer to Seller</div>
        <div className="calc-amount">{finalPayout ? inr(finalPayout) : "₹—"}</div>
      </div>
      <label style={{ fontSize: 12.5, fontWeight: 650, display: "block", marginBottom: 6 }}>Reason</label>
      <ReasonChips options={COUNTER_REASONS} value={reason} onPick={(r) => { setReason(r); setCustomReason(""); }} />
      <textarea
        className="mt-8"
        value={customReason}
        onChange={(e) => { setCustomReason(e.target.value); setReason(""); }}
        placeholder="Or type a custom reason…"
      />
      <div className="action-btn-row">
        <button className="btn btn-emerald btn-sm" disabled={busy} onClick={submit}>
          {busy ? "Sending…" : `Send Counter-Offer — ${finalPayout ? inr(finalPayout) : "₹—"}`}
        </button>
      </div>
    </div>
  );
}

function ApprovePublishEditor({ req, onDone }) {
  const { pushToast } = useApp();
  const [fetchedCover, setFetchedCover] = useState(null);
  const [coverChoice, setCoverChoice] = useState("seller");
  const [fetching, setFetching] = useState(false);
  const [busy, setBusy] = useState(false);
  const [zoom, setZoom] = useState(false);

  const [isBuyback, setIsBuyback] = useState(Boolean(req.is_buyback));
  const [payoutType, setPayoutType] = useState(req.is_buyback ? "wallet" : "cash"); // cash | wallet | split
  const [instantCredit, setInstantCredit] = useState(false);
  const mrpBase = Number(req.verified_mrp || req.printed_mrp || 0);
  const [price, setPrice] = useState(mrpBase ? String(round5(mrpBase * 0.55)) : "");

  const defaultBuybackPayout = calcBuybackCredit(Number(price) || mrpBase * 0.55, req.condition_grade);
  const defaultCashPayout = Number(req.payout || calcPayout(mrpBase, req.condition_grade) || 0);
  const initialTotal = req.is_buyback ? defaultBuybackPayout : defaultCashPayout;

  const [finalPayout, setFinalPayout] = useState(String(initialTotal));
  const [splitCash, setSplitCash] = useState(String(Math.floor(initialTotal / 2)));
  const [splitWallet, setSplitWallet] = useState(String(Math.ceil(initialTotal / 2)));

  const [language, setLanguage] = useState(
    LANGUAGES.includes(req.language) ? req.language : "English"
  );
  const [cats, setCats] = useState(() => {
    const base = Array.isArray(req.categories) ? req.categories.filter((c) => BOOK_CATEGORIES.includes(c)) : [];
    if (req.category && !base.includes(req.category)) base.push(req.category);
    return base.length ? base : ["Self-Help"];
  });

  const handlePayoutModeChange = (mode) => {
    setPayoutType(mode);
    if (mode === "wallet") {
      setIsBuyback(true);
      const val = calcBuybackCredit(Number(price) || mrpBase * 0.55, req.condition_grade);
      setFinalPayout(String(val));
    } else if (mode === "cash") {
      setIsBuyback(false);
      setInstantCredit(false);
      const val = defaultCashPayout || calcPayout(mrpBase, req.condition_grade);
      setFinalPayout(String(val));
    } else {
      // split mode
      setIsBuyback(false);
      setInstantCredit(false);
      const base = Number(finalPayout) || defaultCashPayout || 100;
      const c = Math.floor(base / 2);
      const w = base - c;
      setSplitCash(String(c));
      setSplitWallet(String(w));
      setFinalPayout(String(c + w));
    }
  };

  const toggleCat = (c) =>
    setCats((prev) =>
      prev.includes(c)
        ? prev.length > 1
          ? prev.filter((x) => x !== c)
          : prev
        : [...prev, c]
    );

  const photos = [req.photo_front, req.photo_back, req.photo_side].filter(Boolean);

  const fetchCover = async () => {
    setFetching(true);
    try {
      const q = `intitle:${encodeURIComponent(req.title)}+inauthor:${encodeURIComponent(req.author)}`;
      const res = await fetch(`https://www.googleapis.com/books/v1/volumes?q=${q}`);
      const json = await res.json();
      const item = (json.items || []).find((i) => i.volumeInfo?.imageLinks);
      if (!item) throw new Error("No cover found");
      const thumb =
        item.volumeInfo.imageLinks.thumbnail ||
        item.volumeInfo.imageLinks.smallThumbnail;
      const url = thumb
        .replace("http://", "https://")
        .replace("&edge=curl", "")
        .replace("zoom=1", "zoom=3");
      setFetchedCover(url);
      setCoverChoice("fetched");
      pushToast("Official cover fetched from Google Books", "success");
    } catch {
      pushToast("Could not fetch a clean cover — use the seller's front cover instead", "error");
    } finally {
      setFetching(false);
    }
  };

  const finalCover = coverChoice === "fetched" && fetchedCover ? fetchedCover : req.photo_front;

  const effectiveTotalPayout =
    payoutType === "split"
      ? Number(splitCash || 0) + Number(splitWallet || 0)
      : Number(finalPayout || 0);

  const confirmPublish = async () => {
    if (!finalCover) {
      pushToast("A cover image is required before publishing", "error");
      return;
    }
    if (!price || Number(price) <= 0) {
      pushToast("Enter the catalog selling price", "error");
      return;
    }
    setBusy(true);
    const { data, error } = await supabase.rpc("publish_approved_book", {
      p_request_id: req.id,
      p_cover_url: finalCover,
      p_actual_photos: photos,
      p_selling_price: Number(price),
      p_verified_mrp: mrpBase || null,
      p_language: language,
      p_categories: cats,
      p_is_buyback: isBuyback,
      p_payout_mode: payoutType,
      p_final_payout: effectiveTotalPayout,
      p_prev_book_code: req.previous_book_code || null,
      p_instant_credit: payoutType === "wallet" && instantCredit,
    });

    if (error) {
      setBusy(false);
      pushToast(error.message, "error");
      return;
    }

    // Save cash & wallet split breakdown
    await supabase
      .from("sell_requests")
      .update({
        payout_mode: payoutType,
        payout: effectiveTotalPayout,
        payout_cash: payoutType === "cash" ? effectiveTotalPayout : payoutType === "split" ? Number(splitCash || 0) : 0,
        payout_wallet: payoutType === "wallet" ? effectiveTotalPayout : payoutType === "split" ? Number(splitWallet || 0) : 0,
      })
      .eq("id", req.id);

    setBusy(false);
    pushToast(
      payoutType === "wallet" && instantCredit
        ? `Published ${data} & ${inr(effectiveTotalPayout)} credited instantly to trusted buyer's wallet`
        : `Approved & Live on Catalog as ${data} (Zero-Inventory Mode)`,
      "success"
    );
    onDone();
  };

  return (
    <div className="offer-editor fade-in">
      <h4>Approve &amp; Publish Live to Catalog</h4>

      <div className="field">
        <label>Payout Settlement Mode</label>
        <div className="reason-chips">
          <button
            type="button"
            className={`chip-btn ${payoutType === "cash" ? "active" : ""}`}
            onClick={() => handlePayoutModeChange("cash")}
          >
            Cash / UPI at Pickup
          </button>
          <button
            type="button"
            className={`chip-btn ${payoutType === "wallet" ? "active" : ""}`}
            onClick={() => handlePayoutModeChange("wallet")}
          >
            ReShift Wallet Credit
          </button>
          <button
            type="button"
            className={`chip-btn ${payoutType === "split" ? "active" : ""}`}
            onClick={() => handlePayoutModeChange("split")}
          >
            Split (Cash + Wallet)
          </button>
        </div>
      </div>

      {payoutType === "wallet" && (
        <div className="field">
          <label>When to Credit Wallet?</label>
          <div className="reason-chips">
            <button
              type="button"
              className={`chip-btn ${!instantCredit ? "active" : ""}`}
              onClick={() => setInstantCredit(false)}
            >
              Credit After Pickup (Safe Default)
            </button>
            <button
              type="button"
              className={`chip-btn ${instantCredit ? "active" : ""}`}
              onClick={() => setInstantCredit(true)}
            >
              ⚡ Instant Credit Now (Trusted Buyer)
            </button>
          </div>
          <div className="hint mt-8">
            {instantCredit
              ? "Trusted buyer gets wallet credit right now so they can place a new exchange order immediately."
              : "Wallet credit stays locked until you physically pick up the book."}
          </div>
        </div>
      )}

      <div className="cover-fetch-row">
        <div className="cover-preview" onClick={() => setZoom(true)}>
          {finalCover ? <img src={finalCover} alt="Selected cover" /> : <UploadIcon size={22} />}
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <button type="button" className="btn btn-ghost btn-sm" disabled={fetching} onClick={fetchCover}>
            {fetching ? "Fetching…" : "Fetch Clean Cover"}
          </button>
          <div className="hint mt-8">
            Pulls studio cover from Google Books, or keep Seller&apos;s Front Cover.
          </div>
          <div className="cover-toggle">
            <button
              type="button"
              className={`chip-btn ${coverChoice === "fetched" ? "active" : ""}`}
              disabled={!fetchedCover}
              onClick={() => setCoverChoice("fetched")}
            >
              Official Cover
            </button>
            <button
              type="button"
              className={`chip-btn ${coverChoice === "seller" ? "active" : ""}`}
              onClick={() => setCoverChoice("seller")}
            >
              Seller&apos;s Front Cover
            </button>
          </div>
        </div>
      </div>

      <div className="field-row mt-14">
        <div className="field">
          <label htmlFor={`sp-${req.id}`}>Catalog Selling Price (₹)</label>
          <input
            id={`sp-${req.id}`}
            value={price}
            onChange={(e) => setPrice(e.target.value.replace(/[^0-9]/g, ""))}
            inputMode="numeric"
            placeholder="e.g. 220"
          />
          {mrpBase > 0 && (
            <div className="hint">55% of MRP {inr(mrpBase)} ≈ {inr(round5(mrpBase * 0.55))}</div>
          )}
        </div>

        {payoutType !== "split" ? (
          <div className="field">
            <label htmlFor={`fp-${req.id}`}>
              {payoutType === "wallet" ? "Wallet Credit (₹)" : "Cash/UPI Payout (₹)"}
            </label>
            <input
              id={`fp-${req.id}`}
              value={finalPayout}
              onChange={(e) => setFinalPayout(e.target.value.replace(/[^0-9]/g, ""))}
              inputMode="numeric"
            />
            <div className="hint">
              {payoutType === "wallet" ? "Credited to ReShift Wallet" : "Hand-to-hand at pickup"}
            </div>
          </div>
        ) : (
          <div className="field">
            <label>Total Combined Payout</label>
            <input value={inr(effectiveTotalPayout)} disabled />
            <div className="hint">Cash + Wallet combined</div>
          </div>
        )}
      </div>

      {payoutType === "split" && (
        <div className="field-row">
          <div className="field">
            <label htmlFor={`sc-${req.id}`}>Cash / UPI at Pickup (₹)</label>
            <input
              id={`sc-${req.id}`}
              value={splitCash}
              onChange={(e) => setSplitCash(e.target.value.replace(/[^0-9]/g, ""))}
              inputMode="numeric"
              placeholder="e.g. 100"
            />
          </div>
          <div className="field">
            <label htmlFor={`sw-${req.id}`}>ReShift Wallet Credit (₹)</label>
            <input
              id={`sw-${req.id}`}
              value={splitWallet}
              onChange={(e) => setSplitWallet(e.target.value.replace(/[^0-9]/g, ""))}
              inputMode="numeric"
              placeholder="e.g. 60"
            />
          </div>
        </div>
      )}

      <div className="field">
        <label>Language</label>
        <div className="reason-chips">
          {LANGUAGES.map((l) => (
            <button
              type="button"
              key={l}
              className={`chip-btn ${language === l ? "active" : ""}`}
              onClick={() => setLanguage(l)}
            >
              {l}
            </button>
          ))}
        </div>
      </div>

      <div className="field">
        <label>Categories</label>
        <div className="reason-chips">
          {BOOK_CATEGORIES.map((c) => (
            <button
              type="button"
              key={c}
              className={`chip-btn ${cats.includes(c) ? "active" : ""}`}
              onClick={() => toggleCat(c)}
            >
              {c}
            </button>
          ))}
        </div>
      </div>

      <div className="notice" style={{ marginBottom: 10 }}>
        <span>
          <strong>Zero-Inventory Publish:</strong> Book goes live on Browse Catalog immediately. Payout{" "}
          <strong>{inr(effectiveTotalPayout)}</strong>:{" "}
          <strong>
            {payoutType === "split"
              ? `${inr(Number(splitCash || 0))} Cash/UPI + ${inr(Number(splitWallet || 0))} Wallet at Pickup`
              : payoutType === "wallet"
                ? instantCredit
                  ? "Credited Instantly to Wallet (Trusted)"
                  : "Credited to Wallet After Pickup"
                : "Hand-to-Hand Cash / UPI at Pickup"}
          </strong>.
        </span>
      </div>

      <div className="action-btn-row">
        <button type="button" className="btn btn-emerald btn-sm" disabled={busy} onClick={confirmPublish}>
          {busy ? "Publishing…" : "Approve & Publish Live to Catalog"}
        </button>
      </div>

      {zoom && (
        <ImageZoom images={[finalCover]} caption="Selected cover" onClose={() => setZoom(false)} />
      )}
    </div>
  );
}

function RequestCard({ req, seller, roleLabel, address, bookInfo, onRefresh }) {
  const { pushToast } = useApp();
  const [zoom, setZoom] = useState(null);
  const [openPanel, setOpenPanel] = useState(null);
  const [showHistory, setShowHistory] = useState(false);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [refMrp, setRefMrp] = useState(null);

  const canAct = req.status === "Pending Review" || req.status === "On Hold - Action Needed";
  const isApprovedStage =
    req.status === "Approved - Ready for Pickup" || req.status === "Approved - Wallet Credited";

  useEffect(() => {
    if (!canAct || refMrp !== null) return;
    let alive = true;
    fetchReferenceMrp(req.title, req.author).then((v) => {
      if (alive && v) setRefMrp(v);
    });
    return () => {
      alive = false;
    };
  }, [canAct, refMrp, req.title, req.author]);

  const mrpMismatch =
    refMrp &&
    !req.mrp_not_printed &&
    Number(req.printed_mrp) > 0 &&
    Number(req.printed_mrp) > refMrp * 1.15;

  const photos = [
    { key: "front", label: "1. Front Cover", src: req.photo_front },
    { key: "back", label: "2. Back Cover (MRP)", src: req.photo_back },
    { key: "side", label: "3. Side / Edges", src: req.photo_side },
  ].filter((p) => p.src);

  const updateStatus = async (patch, successMsg) => {
    setBusy(true);
    const { error } = await supabase
      .from("sell_requests")
      .update(patch)
      .eq("id", req.id);
    setBusy(false);
    if (error) {
      pushToast(error.message, "error");
      return;
    }
    pushToast(successMsg, "success");
    setOpenPanel(null);
    setNote("");
    onRefresh();
  };

  const cancelAndHideFromCatalog = async () => {
    setBusy(true);
    if (req.published_book_id) {
      await supabase
        .from("books")
        .update({ status: "Unavailable" })
        .eq("id", req.published_book_id);
    }
    await updateStatus(
      { status: "Rejected", offer_reason: "Listing removed / Pickup cancelled by ReShift" },
      "Book removed from live catalog & request cancelled"
    );
  };

  const settlePickup = async () => {
    setBusy(true);
    try {
      const alreadyCredited = req.status === "Approved - Wallet Credited";
      const walletAmt =
        req.payout_mode === "split"
          ? Number(req.payout_wallet || 0)
          : req.payout_mode === "wallet"
            ? Number(req.payout || 0)
            : 0;

      if (walletAmt > 0 && !alreadyCredited) {
        const { data: prof } = await supabase
          .from("profiles")
          .select("wallet_balance")
          .eq("id", req.user_id)
          .single();
        const newBal = Number(prof?.wallet_balance || 0) + walletAmt;
        await supabase
          .from("profiles")
          .update({ wallet_balance: newBal })
          .eq("id", req.user_id);
      }

      const msg =
        req.payout_mode === "split"
          ? `Picked up! ${inr(req.payout_cash || 0)} Cash/UPI + ${inr(walletAmt)} credited to wallet`
          : req.payout_mode === "wallet"
            ? alreadyCredited
              ? "Pickup confirmed (wallet was already credited)"
              : `Picked up & ${inr(walletAmt)} credited to seller wallet`
            : `Picked up & ${inr(req.payout)} settled via Cash/UPI`;

      await updateStatus({ status: "Picked Up & Credited" }, msg);
    } finally {
      setBusy(false);
    }
  };

  const waNumber = seller?.mobile ? `91${seller.mobile.replace(/\D/g, "").slice(-10)}` : null;
  const waText = encodeURIComponent(
    `Hi ${seller?.full_name || "there"}! Regarding your ReShift listing "${req.title}": ${note || req.admin_note || ""} — ReShift Team`
  );

  const historyList = Array.isArray(bookInfo?.history_log) ? bookInfo.history_log : [];

  return (
    <div className="req-card">
      <div className="listing-head">
        <div style={{ minWidth: 0 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
            <div className="inv-title">{req.title}</div>
            {bookInfo?.book_code && (
              <span className="user-code-badge">{bookInfo.book_code}</span>
            )}
            {bookInfo?.resell_count > 1 && (
              <span className="chip emerald" style={{ fontSize: 10.5 }}>
                Cycle #{bookInfo.resell_count}
              </span>
            )}
          </div>
          <div className="inv-author">
            {req.author} · {req.language || "English"} · {req.condition_grade}
            {(Array.isArray(req.categories) && req.categories.length) ? ` · ${req.categories.join(", ")}` : ""}
          </div>
        </div>
        <StatusBadge status={req.status} />
      </div>

      {req.is_buyback && (
        <div className="notice mt-8" style={{ background: "var(--emerald-soft)", borderColor: "var(--emerald)" }}>
          <span>
            🔄 <strong>ReShift Buyback Detected</strong>
            {req.previous_book_code ? ` (Prev Code: ${req.previous_book_code})` : ""}
            {req.previous_condition ? ` · Bought as: ${req.previous_condition}` : ""}
            {" — "}Wallet Credit Mode (15%–20%)
          </span>
        </div>
      )}

      {canAct && mrpMismatch && (
        <div className="mrp-flag mt-8">
          ⚠ MRP Mismatch: Listed {inr(req.printed_mrp)} vs Ref ~{inr(refMrp)}
        </div>
      )}
      {canAct && !mrpMismatch && refMrp && !req.mrp_not_printed && (
        <div className="autocat-strip">
          <CheckIcon size={13} />
          <span>MRP verified against market reference ~{inr(refMrp)}</span>
        </div>
      )}

      <div className="seller-box">
        <div className="seller-row">
          <div className="avatar" style={{ width: 40, height: 40, fontSize: 16 }}>
            {(seller?.full_name || "U").charAt(0).toUpperCase()}
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
              <strong style={{ fontSize: 14 }}>{seller?.full_name || "Unknown seller"}</strong>
              <span className="user-code-badge">{seller?.user_code || "USR-…"}</span>
              {roleLabel && (
                <span className="chip emerald" style={{ fontSize: 10.5 }}>
                  {roleLabel}
                </span>
              )}
            </div>
            <div className="meta-line" style={{ marginTop: 2 }}>
              {seller?.mobile ? `+91 ${seller.mobile}` : seller?.email || "No mobile on file"}
            </div>
          </div>
          <div style={{ display: "flex", gap: 6 }}>
            {waNumber && (
              <a
                className="mini-btn"
                href={`https://wa.me/${waNumber}?text=${waText}`}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="WhatsApp seller"
                title="WhatsApp"
              >
                <ChatIcon size={15} />
              </a>
            )}
            {seller?.mobile && (
              <a className="mini-btn" href={`tel:+91${seller.mobile}`} aria-label="Call seller" title="Call">
                <PhoneIcon size={15} />
              </a>
            )}
          </div>
        </div>
        {address && (
          <div className="listing-addr">
            <PinIcon size={13} />
            <span>
              {address.house}
              {address.apartment ? `, ${address.apartment}` : ""}
              {address.street ? `, ${address.street}` : ""} · {address.area}, Surat — {address.pincode}
            </span>
          </div>
        )}
      </div>

      <div className="photo-strip" style={{ gap: 10 }}>
        {photos.map((p) => (
          <div key={p.key} style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 4 }}>
            <button
              type="button"
              className="photo-thumb"
              onClick={() => setZoom(photos.indexOf(p))}
              aria-label={`View ${p.label}`}
            >
              <img src={p.src} alt={p.label} loading="lazy" />
            </button>
            <span style={{ fontSize: 11, fontWeight: 600, color: "var(--ink-soft)" }}>{p.label}</span>
          </div>
        ))}
      </div>

      <div className="listing-amounts">
        <span>
          Seller MRP:{" "}
          {req.mrp_not_printed ? (
            <span className="chip" style={{ padding: "2px 8px", fontSize: 11 }}>MRP Not Printed</span>
          ) : (
            <strong>{inr(req.printed_mrp)}</strong>
          )}
        </span>
        <span>
          Payout (
          {req.payout_mode === "split"
            ? `${inr(req.payout_cash || 0)} Cash + ${inr(req.payout_wallet || 0)} Wallet`
            : req.payout_mode === "wallet"
              ? "Wallet"
              : "Cash/UPI"}
          ):{" "}
          <strong style={{ color: "var(--emerald-deep)" }}>{req.payout ? inr(req.payout) : "—"}</strong>
        </span>
        <span>
          Submitted: {new Date(req.created_at).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}
        </span>
      </div>

      {req.notes && <div className="req-notes">Seller notes: {req.notes}</div>}

      {historyList.length > 0 && (
        <div className="mt-8">
          <button
            type="button"
            className="manual-link"
            onClick={() => setShowHistory(!showHistory)}
          >
            {showHistory ? "Hide Book Resell History ▲" : `View Book Resell History (${historyList.length} cycle${historyList.length > 1 ? "s" : ""}) ▼`}
          </button>
          {showHistory && (
            <div className="notice mt-8" style={{ flexDirection: "column", alignItems: "flex-start", gap: 6 }}>
              {historyList.map((h, idx) => (
                <div key={idx} style={{ fontSize: 12 }}>
                  <strong>Cycle #{h.cycle} ({h.book_code}):</strong> {h.seller_name} ({h.seller_code}) · {h.condition} · {inr(h.payout)} ({h.payout_mode}) · {new Date(h.date).toLocaleDateString("en-IN")}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {req.status === "Counter-Offer Received" && (
        <div className="offer-box mt-8">
          Offer sent: <strong>{inr(req.counter_offer)}</strong> — {req.offer_reason}. Waiting for seller&apos;s response.
        </div>
      )}
      {req.status === "Rejected" && req.offer_reason && (
        <div className="notice mt-8">{req.offer_reason}</div>
      )}

      {canAct && (
        <div className="action-btn-row">
          <button
            type="button"
            className="btn btn-emerald btn-sm"
            disabled={busy}
            onClick={() => setOpenPanel(openPanel === "approve" ? null : "approve")}
          >
            <CheckIcon size={15} /> Approve &amp; Publish Live
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            disabled={busy}
            onClick={() => setOpenPanel(openPanel === "counter" ? null : "counter")}
          >
            Counter-Offer
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            disabled={busy}
            onClick={() => setOpenPanel(openPanel === "hold" ? null : "hold")}
          >
            On Hold
          </button>
          <button
            type="button"
            className="btn btn-danger-ghost btn-sm"
            disabled={busy}
            onClick={() => setOpenPanel(openPanel === "reject" ? null : "reject")}
          >
            Reject
          </button>
        </div>
      )}

      {isApprovedStage && (
        <div className="offer-box approved mt-8">
          <div style={{ fontSize: 12.5, marginBottom: 8 }}>
            <strong>Live on Catalog</strong> ({bookInfo?.book_code || "Published"}) ·{" "}
            {req.status === "Approved - Wallet Credited"
              ? `${inr(req.payout)} already credited to trusted buyer's wallet. Pick up book during delivery.`
              : req.payout_mode === "split"
                ? `Settle ${inr(req.payout_cash || 0)} Cash/UPI + ${inr(req.payout_wallet || 0)} ReShift Wallet when picked up.`
                : `Settle ${inr(req.payout)} via ${req.payout_mode === "wallet" ? "ReShift Wallet" : "Hand-to-Hand Cash / UPI"} when picked up.`}
          </div>
          <div className="action-btn-row" style={{ marginTop: 0 }}>
            <button
              type="button"
              className="btn btn-emerald btn-sm"
              disabled={busy}
              onClick={settlePickup}
            >
              <CheckIcon size={15} />{" "}
              {req.status === "Approved - Wallet Credited"
                ? "Confirm Book Picked Up"
                : req.payout_mode === "split"
                  ? "Mark Picked Up (Split Cash + Wallet)"
                  : req.payout_mode === "wallet"
                    ? "Mark Picked Up & Credit Wallet"
                    : "Mark Picked Up (Cash/UPI Paid)"}
            </button>
            <button
              type="button"
              className="btn btn-danger-ghost btn-sm"
              disabled={busy}
              onClick={cancelAndHideFromCatalog}
            >
              Remove from Catalog / Cancel
            </button>
          </div>
        </div>
      )}

      {canAct && (
        <a
          className="amazon-link"
          href={`https://www.amazon.in/s?k=${encodeURIComponent(`${req.title} ${req.author}`)}`}
          target="_blank"
          rel="noopener noreferrer"
        >
          Check Live MRP ↗
        </a>
      )}

      {openPanel === "approve" && canAct && (
        <ApprovePublishEditor req={req} onDone={() => { setOpenPanel(null); onRefresh(); }} />
      )}

      {openPanel === "counter" && canAct && (
        <CounterEditor req={req} sellerMobile={seller?.mobile} refMrp={refMrp} onDone={() => { setOpenPanel(null); onRefresh(); }} />
      )}

      {openPanel === "hold" && canAct && (
        <div className="offer-editor fade-in">
          <h4>Put On Hold</h4>
          <ReasonChips options={HOLD_REASONS} value={note} onPick={setNote} />
          <textarea className="mt-8" value={note} onChange={(e) => setNote(e.target.value)}
            placeholder="Message the seller… (also pre-fills WhatsApp)" />
          <div className="action-btn-row">
            <button className="btn btn-ghost btn-sm" disabled={busy || !note.trim()}
              onClick={() => updateStatus({ status: "On Hold - Action Needed", admin_note: note.trim(), offered_at: new Date().toISOString() }, "Request put on hold")}>
              Save Hold Note
            </button>
            {waNumber && note.trim() && (
              <a className="btn btn-emerald btn-sm" href={`https://wa.me/${waNumber}?text=${waText}`} target="_blank" rel="noopener noreferrer">
                <ChatIcon size={15} /> WhatsApp Seller
              </a>
            )}
          </div>
        </div>
      )}

      {openPanel === "reject" && canAct && (
        <div className="offer-editor fade-in">
          <h4>Reject Request</h4>
          <ReasonChips options={REJECT_REASONS} value={note} onPick={setNote} />
          <textarea className="mt-8" value={note} onChange={(e) => setNote(e.target.value)}
            placeholder="Or type a custom reason…" />
          <div className="action-btn-row">
            <button className="btn btn-danger-ghost btn-sm" disabled={busy || !note.trim()}
              onClick={() => updateStatus({ status: "Rejected", offer_reason: note.trim(), offered_at: new Date().toISOString() }, "Request rejected")}>
              Confirm Rejection
            </button>
          </div>
        </div>
      )}

      {zoom !== null && (
        <ImageZoom
          images={photos.map((p) => p.src)}
          index={zoom}
          caption={`${req.title} — ${photos[zoom]?.label || "inspection photo"}`}
          onClose={() => setZoom(null)}
        />
      )}
    </div>
  );
}

export default function AdminSellRequests({ demoData = null, onCountChange }) {
  const [requests, setRequests] = useState(null);
  const [sellers, setSellers] = useState({});
  const [rolesMap, setRolesMap] = useState({});
  const [addresses, setAddresses] = useState({});
  const [booksMap, setBooksMap] = useState({});
  const [filter, setFilter] = useState("All");

  const load = async () => {
    if (demoData) {
      setRequests(demoData.requests);
      setSellers(demoData.sellers);
      setAddresses(demoData.addresses);
      onCountChange?.(demoData.requests.filter((r) => r.status === "Pending Review").length);
      return;
    }
    const { data: reqs } = await supabase
      .from("sell_requests")
      .select("*")
      .order("created_at", { ascending: false });
    setRequests(reqs || []);
    onCountChange?.((reqs || []).filter((r) => r.status === "Pending Review").length);

    if (reqs?.length) {
      const ids = [...new Set(reqs.map((r) => r.user_id))];
      const bookIds = reqs.map((r) => r.published_book_id).filter(Boolean);

      const [{ data: profs }, { data: addrs }, { data: bks }, { data: buyerOrds }] = await Promise.all([
        supabase.from("profiles").select("id, user_code, full_name, mobile, email").in("id", ids),
        supabase.from("addresses").select("*").in("user_id", ids),
        bookIds.length
          ? supabase.from("books").select("id, book_code, resell_count, history_log").in("id", bookIds)
          : Promise.resolve({ data: [] }),
        supabase.from("orders").select("user_id").in("user_id", ids),
      ]);

      const sMap = {};
      (profs || []).forEach((p) => (sMap[p.id] = p));
      const aMap = {};
      (addrs || []).forEach((a) => {
        if (!aMap[a.user_id]) aMap[a.user_id] = a;
      });
      const bMap = {};
      (bks || []).forEach((b) => (bMap[b.id] = b));

      const buyerSet = new Set((buyerOrds || []).map((o) => o.user_id));
      const rMap = {};
      ids.forEach((uid) => {
        rMap[uid] = buyerSet.has(uid) ? "Buyer & Seller" : "Seller";
      });

      setSellers(sMap);
      setAddresses(aMap);
      setBooksMap(bMap);
      setRolesMap(rMap);
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const filters = [
    "All",
    "Pending Review",
    "Approved - Ready for Pickup",
    "Approved - Wallet Credited",
    "Counter-Offer Received",
    "On Hold - Action Needed",
    "Picked Up & Credited",
    "Rejected",
  ];
  const shown = (requests || []).filter((r) => filter === "All" || r.status === filter);

  return (
    <div className="panel mt-14">
      <h3 className="panel-title">Sell Requests Review Console</h3>
      <div className="pill-row" style={{ paddingTop: 0 }}>
        {filters.map((f) => {
          const n = f === "All" ? (requests || []).length : (requests || []).filter((r) => r.status === f).length;
          return (
            <button key={f} className={`pill ${filter === f ? "active" : ""}`} onClick={() => setFilter(f)}>
              {f}{n ? ` (${n})` : ""}
            </button>
          );
        })}
      </div>

      {requests === null ? (
        <div className="empty"><p>Loading requests…</p></div>
      ) : shown.length === 0 ? (
        <div className="empty">
          <div className="empty-icon"><CheckIcon size={24} /></div>
          <div className="empty-title">Nothing here</div>
          <p>No sell requests match this filter.</p>
        </div>
      ) : (
        shown.map((r) => (
          <RequestCard
            key={r.id}
            req={r}
            seller={sellers[r.user_id]}
            roleLabel={rolesMap[r.user_id]}
            address={addresses[r.user_id]}
            bookInfo={booksMap[r.published_book_id]}
            onRefresh={load}
          />
        ))
      )}
    </div>
  );
}
