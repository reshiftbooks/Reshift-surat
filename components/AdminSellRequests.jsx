"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import {
  inr,
  SELL_TIERS,
  CATALOG_SELL_PCT,
  calcPayout,
  calcCatalogPrice,
  calcBuybackWallet,
  estimateAmazonPrice,
  smartRound,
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
  "Adjusted to live Amazon market price",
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

function buildWaLink(mobile, text) {
  const clean = (mobile || "").replace(/\D/g, "").slice(-10);
  if (clean.length !== 10) return null;
  return `https://api.whatsapp.com/send?phone=91${clean}&text=${encodeURIComponent(text)}`;
}

// Non-destructive studio framing: preserves every mark, fold, and detail on the
// physical book cover 100% untouched while straightening framing & studio backdrop.
async function polishCoverAndUpload(imageUrl, requestId) {
  const blob = await new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      try {
        const W = 600;
        const H = 840;
        const canvas = document.createElement("canvas");
        canvas.width = W;
        canvas.height = H;
        const ctx = canvas.getContext("2d");

        const grad = ctx.createLinearGradient(0, 0, 0, H);
        grad.addColorStop(0, "#f5f7f6");
        grad.addColorStop(1, "#e5ebe8");
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, W, H);

        const padX = 52;
        const padY = 58;
        const maxW = W - padX * 2;
        const maxH = H - padY * 2;
        const scale = Math.min(maxW / img.width, maxH / img.height);
        const drawW = Math.round(img.width * scale);
        const drawH = Math.round(img.height * scale);
        const dx = Math.round((W - drawW) / 2);
        const dy = Math.round((H - drawH) / 2);

        ctx.save();
        ctx.shadowColor = "rgba(15, 23, 20, 0.18)";
        ctx.shadowBlur = 24;
        ctx.shadowOffsetX = 0;
        ctx.shadowOffsetY = 12;
        ctx.filter = "contrast(1.04) brightness(1.02)";
        ctx.drawImage(img, dx, dy, drawW, drawH);
        ctx.restore();

        canvas.toBlob(
          (b) => (b ? resolve(b) : reject(new Error("Export failed"))),
          "image/jpeg",
          0.92
        );
      } catch (e) {
        reject(e);
      }
    };
    img.onerror = () => reject(new Error("Image load failed"));
    img.src = imageUrl;
  });

  // Upload into existing `sell-submissions` bucket so public URL works permanently everywhere
  const filePath = `catalog-polished/${requestId}-${Date.now()}.jpg`;
  const { error: upErr } = await supabase.storage
    .from("sell-submissions")
    .upload(filePath, blob, { contentType: "image/jpeg", upsert: true });

  if (upErr) throw upErr;
  const { data: pub } = supabase.storage.from("sell-submissions").getPublicUrl(filePath);
  if (!pub?.publicUrl) throw new Error("No public URL returned");
  return pub.publicUrl;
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
  const rawMrp = Number(req.verified_mrp || (req.mrp_not_printed ? 0 : req.printed_mrp || 0));
  const [amazonPrice, setAmazonPrice] = useState(
    rawMrp ? String(estimateAmazonPrice(rawMrp, req.language || "English")) : ""
  );
  const [verifiedMrp, setVerifiedMrp] = useState(rawMrp ? String(rawMrp) : "");
  const [custom, setCustom] = useState("");
  const [useCustom, setUseCustom] = useState(false);
  const [reason, setReason] = useState("");
  const [customReason, setCustomReason] = useState("");
  const [busy, setBusy] = useState(false);

  const tier = SELL_TIERS.find((t) => t.id === req.condition_grade) || SELL_TIERS[1];
  const autoPayout = calcPayout(amazonPrice || 0, req.condition_grade);
  const finalPayout = useCustom && Number(custom) > 0 ? smartRound(Number(custom)) : autoPayout;

  const submit = async () => {
    if (!finalPayout || finalPayout <= 0) {
      pushToast("Enter live Amazon price or a custom payout", "error");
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
        reference_mrp: amazonPrice ? Number(amazonPrice) : (refMrp ?? null),
        offered_at: new Date().toISOString(),
      })
      .eq("id", req.id);
    setBusy(false);
    if (error) {
      pushToast(error.message, "error");
      return;
    }
    pushToast(`Counter-offer of ${inr(finalPayout)} sent in app`, "success");
    onDone();
  };

  return (
    <div className="offer-editor fade-in">
      <h4>Counter-Offer Builder (Amazon Price Base)</h4>
      <div className="field-row">
        <div className="field" style={{ marginBottom: 10 }}>
          <label htmlFor={`amz-${req.id}`}>Live Amazon Price (₹)</label>
          <input
            id={`amz-${req.id}`}
            value={amazonPrice}
            onChange={(e) => setAmazonPrice(e.target.value.replace(/[^0-9]/g, ""))}
            inputMode="numeric"
            placeholder="e.g. 274"
          />
          <div className="hint">Auto-calculates {tier.pct}% {req.condition_grade} payout</div>
        </div>
        <div className="field" style={{ marginBottom: 10 }}>
          <label htmlFor={`vpay-${req.id}`}>Auto Payout ({tier.pct}%)</label>
          <input id={`vpay-${req.id}`} value={inr(autoPayout)} disabled />
        </div>
      </div>
      <div className="field" style={{ marginBottom: 10 }}>
        <label htmlFor={`vmrp-${req.id}`}>Printed MRP on Book (₹ — for % OFF badge)</label>
        <input
          id={`vmrp-${req.id}`}
          value={verifiedMrp}
          onChange={(e) => setVerifiedMrp(e.target.value.replace(/[^0-9]/g, ""))}
          inputMode="numeric"
          placeholder="e.g. 399"
        />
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
            placeholder="e.g. 90"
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
  const [polishedCover, setPolishedCover] = useState(null);
  const [coverChoice, setCoverChoice] = useState("polished");
  const [fetching, setFetching] = useState(false);
  const [polishing, setPolishing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [zoom, setZoom] = useState(false);

  const [isBuyback, setIsBuyback] = useState(Boolean(req.is_buyback));
  const [payoutType, setPayoutType] = useState(req.is_buyback ? "wallet" : "cash");
  const [instantCredit, setInstantCredit] = useState(false);

  const mrpBase = Number(req.verified_mrp || req.printed_mrp || 0);
  const initialAmazon = Number(req.reference_mrp || 0) || (mrpBase ? estimateAmazonPrice(mrpBase, req.language || "English") : 0);
  const [amazonLive, setAmazonLive] = useState(initialAmazon ? String(initialAmazon) : "");
  const [price, setPrice] = useState(initialAmazon ? String(calcCatalogPrice(initialAmazon)) : "");

  const defaultBuybackPayout = calcBuybackWallet(Number(price) || calcCatalogPrice(initialAmazon), req.condition_grade);
  const defaultCashPayout = Number(req.payout || calcPayout(initialAmazon, req.condition_grade) || 0);
  const initialTotal = req.is_buyback ? defaultBuybackPayout : defaultCashPayout;

  const [finalPayout, setFinalPayout] = useState(String(initialTotal));
  const [splitCash, setSplitCash] = useState(String(defaultCashPayout));
  const [splitWallet, setSplitWallet] = useState("25");

  const [language, setLanguage] = useState(
    LANGUAGES.includes(req.language) ? req.language : "English"
  );
  const [cats, setCats] = useState(() => {
    const base = Array.isArray(req.categories) ? req.categories.filter((c) => BOOK_CATEGORIES.includes(c)) : [];
    if (req.category && !base.includes(req.category)) base.push(req.category);
    return base.length ? base : ["Self-Help"];
  });

  // Automatically polish seller's front cover as soon as Approve panel opens
  useEffect(() => {
    if (!req.photo_front || polishedCover) return;
    let alive = true;
    setPolishing(true);
    polishCoverAndUpload(req.photo_front, req.id)
      .then((url) => {
        if (alive) {
          setPolishedCover(url);
          setCoverChoice("polished");
        }
      })
      .catch(() => {
        if (alive) setCoverChoice("seller");
      })
      .finally(() => {
        if (alive) setPolishing(false);
      });
    return () => {
      alive = false;
    };
  }, [req.photo_front, req.id, polishedCover]);

  const handleAmazonChange = (rawVal) => {
    const clean = rawVal.replace(/[^0-9]/g, "");
    setAmazonLive(clean);
    const num = Number(clean);
    if (num > 0) {
      const newSell = calcCatalogPrice(num);
      const newCash = calcPayout(num, req.condition_grade);
      setPrice(String(newSell));
      if (payoutType === "wallet") {
        setFinalPayout(String(calcBuybackWallet(newSell, req.condition_grade)));
      } else if (payoutType === "cash") {
        setFinalPayout(String(newCash));
      } else {
        setSplitCash(String(newCash));
      }
    }
  };

  const handlePayoutModeChange = (mode) => {
    setPayoutType(mode);
    const amzNum = Number(amazonLive) || initialAmazon;
    if (mode === "wallet") {
      setIsBuyback(true);
      const val = calcBuybackWallet(Number(price) || calcCatalogPrice(amzNum), req.condition_grade);
      setFinalPayout(String(val));
    } else if (mode === "cash") {
      setIsBuyback(false);
      setInstantCredit(false);
      const val = calcPayout(amzNum, req.condition_grade) || defaultCashPayout;
      setFinalPayout(String(val));
    } else {
      // Split = Full Cash Payout + Extra ₹25 Wallet Loyalty Bonus
      setIsBuyback(false);
      setInstantCredit(false);
      const c = calcPayout(amzNum, req.condition_grade) || defaultCashPayout;
      const w = 25;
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
      const langTerm = language !== "English" ? ` ${language}` : "";
      const q = `intitle:${encodeURIComponent(req.title + langTerm)}+inauthor:${encodeURIComponent(req.author)}`;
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
      pushToast("Official cover fetched", "success");
    } catch {
      pushToast("Could not fetch cover — keep studio/original cover", "error");
    } finally {
      setFetching(false);
    }
  };

  const finalCover =
    coverChoice === "polished" && polishedCover
      ? polishedCover
      : coverChoice === "fetched" && fetchedCover
        ? fetchedCover
        : req.photo_front;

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
    try {
      const sellingPriceNum = Number(price);
      const mrpNum = mrpBase || Number(amazonLive) || sellingPriceNum;
      let publishedBookId = req.published_book_id || null;
      let publishedBookCode = null;

      // 1. Try RPC first
      const { data: rpcCode, error: rpcErr } = await supabase.rpc("publish_approved_book", {
        p_request_id: req.id,
        p_cover_url: finalCover,
        p_actual_photos: photos,
        p_selling_price: sellingPriceNum,
        p_verified_mrp: mrpNum,
        p_language: language,
        p_categories: cats,
        p_is_buyback: isBuyback,
        p_payout_mode: payoutType,
        p_final_payout: effectiveTotalPayout,
        p_prev_book_code: req.previous_book_code || null,
        p_instant_credit: payoutType === "wallet" && instantCredit,
      });

      if (!rpcErr && rpcCode) {
        publishedBookCode = rpcCode;
        const { data: srRow } = await supabase
          .from("sell_requests")
          .select("published_book_id")
          .eq("id", req.id)
          .single();
        publishedBookId = srRow?.published_book_id || publishedBookId;
      }

      // 2. If RPC succeeded, force status = "Available" & update cover/price so it shows in Browse immediately
      if (publishedBookId) {
        const { error: updErr } = await supabase
          .from("books")
          .update({
            status: "Available",
            cover_url: finalCover,
            actual_photos: photos,
            selling_price: sellingPriceNum,
            printed_mrp: mrpNum,
            language,
            category: cats[0] || "Self-Help",
            categories: cats,
          })
          .eq("id", publishedBookId);
        if (updErr) publishedBookId = null; // trigger direct insert fallback below
      }

      // 3. Direct insert into `books` if RPC didn't create a live Available book
      if (!publishedBookId) {
        const { data: insertedBook, error: insErr } = await supabase
          .from("books")
          .insert({
            title: req.title.trim(),
            author: req.author.trim(),
            category: cats[0] || "Self-Help",
            categories: cats,
            language,
            printed_mrp: mrpNum,
            selling_price: sellingPriceNum,
            condition_grade: req.condition_grade,
            condition_notes: req.notes || null,
            status: "Available",
            cover_url: finalCover,
            actual_photos: photos,
          })
          .select("id, book_code")
          .single();

        if (insErr) throw insErr;
        publishedBookId = insertedBook.id;
        publishedBookCode = insertedBook.book_code;

        if (payoutType === "wallet" && instantCredit && effectiveTotalPayout > 0) {
          const { data: prof } = await supabase
            .from("profiles")
            .select("wallet_balance")
            .eq("id", req.user_id)
            .single();
          await supabase
            .from("profiles")
            .update({ wallet_balance: Number(prof?.wallet_balance || 0) + effectiveTotalPayout })
            .eq("id", req.user_id);
        }
      }

      // 4. Update sell_request status & split breakdown
      const nextStatus =
        payoutType === "wallet" && instantCredit
          ? "Approved - Wallet Credited"
          : "Approved - Ready for Pickup";

      await supabase
        .from("sell_requests")
        .update({
          status: nextStatus,
          published_book_id: publishedBookId,
          verified_mrp: mrpNum,
          reference_mrp: Number(amazonLive) || null,
          payout_mode: payoutType,
          payout: effectiveTotalPayout,
          payout_cash:
            payoutType === "cash"
              ? effectiveTotalPayout
              : payoutType === "split"
                ? Number(splitCash || 0)
                : 0,
          payout_wallet:
            payoutType === "wallet"
              ? effectiveTotalPayout
              : payoutType === "split"
                ? Number(splitWallet || 0)
                : 0,
        })
        .eq("id", req.id);

      pushToast(
        `Live on Catalog immediately (${publishedBookCode || "Available"})!`,
        "success"
      );
      onDone();
    } catch (err) {
      pushToast(err.message || "Could not publish book", "error");
    } finally {
      setBusy(false);
    }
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
            className={`chip-btn ${payoutType === "split" ? "active" : ""}`}
            onClick={() => handlePayoutModeChange("split")}
          >
            Cash + Wallet Bonus
          </button>
          <button
            type="button"
            className={`chip-btn ${payoutType === "wallet" ? "active" : ""}`}
            onClick={() => handlePayoutModeChange("wallet")}
          >
            100% Wallet (Buyback)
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
              ★ Instant Credit Now (Trusted Buyer)
            </button>
          </div>
        </div>
      )}

      <div className="cover-fetch-row">
        <div className="cover-preview" onClick={() => setZoom(true)}>
          {finalCover ? <img src={finalCover} alt="Selected cover" /> : <UploadIcon size={22} />}
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 11.5, color: "var(--emerald-deep)", fontWeight: 650, marginBottom: 6 }}>
            {polishing
              ? "Auto-framing studio cover…"
              : polishedCover
                ? "✓ Studio Frame Polish Ready (Real condition preserved)"
                : "Using seller's front cover"}
          </div>
          <div className="cover-toggle">
            <button
              type="button"
              className={`chip-btn ${coverChoice === "polished" ? "active" : ""}`}
              disabled={!polishedCover}
              onClick={() => setCoverChoice("polished")}
            >
              Studio Polished
            </button>
            <button
              type="button"
              className={`chip-btn ${coverChoice === "seller" ? "active" : ""}`}
              onClick={() => setCoverChoice("seller")}
            >
              Original Front
            </button>
            <button
              type="button"
              className={`chip-btn ${coverChoice === "fetched" ? "active" : ""}`}
              disabled={!fetchedCover}
              onClick={() => setCoverChoice("fetched")}
            >
              Official Cover
            </button>
            <button type="button" className="btn btn-ghost btn-sm" disabled={fetching} onClick={fetchCover}>
              {fetching ? "…" : "Fetch Official"}
            </button>
          </div>
        </div>
      </div>

      <div className="field mt-14">
        <label htmlFor={`amz-live-${req.id}`}>Live Amazon Price (₹ — Auto-Sets 63% Sell &amp; 30%/24%/18% Payout)</label>
        <input
          id={`amz-live-${req.id}`}
          value={amazonLive}
          onChange={(e) => handleAmazonChange(e.target.value)}
          inputMode="numeric"
          placeholder="e.g. 274"
        />
      </div>

      <div className="field-row">
        <div className="field">
          <label htmlFor={`sp-${req.id}`}>Catalog Selling Price (₹)</label>
          <input
            id={`sp-${req.id}`}
            value={price}
            onChange={(e) => setPrice(e.target.value.replace(/[^0-9]/g, ""))}
            inputMode="numeric"
            placeholder="e.g. 175"
          />
          {Number(amazonLive) > 0 && (
            <div className="hint">
              {CATALOG_SELL_PCT}% of Amazon {inr(amazonLive)} ≈ {inr(calcCatalogPrice(amazonLive))} (37% OFF Amazon)
            </div>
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
          </div>
        ) : (
          <div className="field">
            <label>Total Offer (Cash + Wallet)</label>
            <input value={inr(effectiveTotalPayout)} disabled />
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
              placeholder="e.g. 80"
            />
          </div>
          <div className="field">
            <label htmlFor={`sw-${req.id}`}>Extra Wallet Bonus (₹ — Credited at Pickup)</label>
            <input
              id={`sw-${req.id}`}
              value={splitWallet}
              onChange={(e) => setSplitWallet(e.target.value.replace(/[^0-9]/g, ""))}
              inputMode="numeric"
              placeholder="e.g. 25"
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

      <div className="action-btn-row">
        <button type="button" className="btn btn-emerald btn-sm" disabled={busy || polishing} onClick={confirmPublish}>
          {busy ? "Publishing…" : polishing ? "Preparing Cover…" : "Approve & Publish Live"}
        </button>
      </div>

      {zoom && (
        <ImageZoom images={[finalCover]} caption="Selected cover" onClose={() => setZoom(false)} />
      )}
    </div>
  );
}

function RequestCard({ req, seller, sellerApprovedList, roleLabel, address, bookInfo, onRefresh }) {
  const { pushToast } = useApp();
  const [zoom, setZoom] = useState(null);
  const [openPanel, setOpenPanel] = useState(null);
  const [showHistory, setShowHistory] = useState(false);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [refMrp, setRefMrp] = useState(null);

  const totalPay = Number(req.payout || 0);
  const [pickupCash, setPickupCash] = useState(
    String(req.payout_mode === "split" ? Number(req.payout_cash || 0) : req.payout_mode === "wallet" ? 0 : totalPay)
  );
  const [pickupWallet, setPickupWallet] = useState(
    String(req.payout_mode === "split" ? Number(req.payout_wallet || 0) : req.payout_mode === "wallet" ? totalPay : 0)
  );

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

  const forceMakeLiveNow = async () => {
    setBusy(true);
    try {
      if (req.published_book_id) {
        const { error } = await supabase
          .from("books")
          .update({ status: "Available" })
          .eq("id", req.published_book_id);
        if (error) throw error;
        pushToast("Book is now Available in Catalog!", "success");
        onRefresh();
      } else {
        pushToast("Open Approve panel to publish", "info");
      }
    } catch (err) {
      pushToast(err.message || "Could not update book status", "error");
    } finally {
      setBusy(false);
    }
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

  const settlePickup = async (customCash = null, customWallet = null) => {
    setBusy(true);
    try {
      const alreadyCredited = req.status === "Approved - Wallet Credited";
      const cashToPay =
        customCash !== null
          ? Number(customCash)
          : req.payout_mode === "split"
            ? Number(req.payout_cash || 0)
            : req.payout_mode === "wallet"
              ? 0
              : Number(req.payout || 0);

      const walletToCredit =
        customWallet !== null
          ? Number(customWallet)
          : req.payout_mode === "split"
            ? Number(req.payout_wallet || 0)
            : req.payout_mode === "wallet"
              ? Number(req.payout || 0)
              : 0;

      if (walletToCredit > 0 && !alreadyCredited) {
        const { data: prof } = await supabase
          .from("profiles")
          .select("wallet_balance")
          .eq("id", req.user_id)
          .single();
        const newBal = Number(prof?.wallet_balance || 0) + walletToCredit;
        await supabase
          .from("profiles")
          .update({ wallet_balance: newBal })
          .eq("id", req.user_id);
      }

      const finalMode =
        cashToPay > 0 && walletToCredit > 0
          ? "split"
          : walletToCredit > 0
            ? "wallet"
            : "cash";

      const msg =
        finalMode === "split"
          ? `Picked up! ${inr(cashToPay)} Cash/UPI + ${inr(walletToCredit)} added to wallet`
          : finalMode === "wallet"
            ? alreadyCredited
              ? "Pickup confirmed"
              : `Picked up & ${inr(walletToCredit)} added to wallet`
            : `Picked up & ${inr(cashToPay)} settled via Cash/UPI`;

      await updateStatus(
        {
          status: "Picked Up & Credited",
          payout_mode: finalMode,
          payout: cashToPay + walletToCredit,
          payout_cash: cashToPay,
          payout_wallet: walletToCredit,
        },
        msg
      );
    } finally {
      setBusy(false);
    }
  };

  const approvedBooks = sellerApprovedList?.length ? sellerApprovedList : [req];
  const totalApprovedPayout = approvedBooks.reduce((s, r) => s + Number(r.payout || 0), 0);
  const pickupBooksLines = approvedBooks
    .map((b) => `• *${b.title}* (${inr(b.payout)})`)
    .join("\n");

  const combinedPickupWaUrl = buildWaLink(
    seller?.mobile,
    `Hi ${seller?.full_name || "there"}!\n\n` +
      `Your ReShift pickup for ${approvedBooks.length === 1 ? "this book" : `these ${approvedBooks.length} books`} is scheduled for *TODAY*:\n` +
      `${pickupBooksLines}\n\n` +
      `Total Payout: *${inr(totalApprovedPayout)}*\n` +
      `Address: ${address?.house || ""}, ${address?.area || "Surat"}\n\n` +
      `Please keep the book(s) ready. Let us know if you won't be home.\n` +
      `— *ReShift Team*`
  );

  const generalWaUrl = buildWaLink(
    seller?.mobile,
    `Hi ${seller?.full_name || "there"}! Regarding your ReShift listing "${req.title}": ${note || req.admin_note || ""} — ReShift Team`
  );

  const historyList = Array.isArray(bookInfo?.history_log) ? bookInfo.history_log : [];
  const amazonQuery = `${req.title} ${req.author}${req.language && req.language !== "English" ? ` ${req.language} book` : ""}`;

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
            <strong>ReShift Buyback</strong>
            {req.previous_book_code ? ` (${req.previous_book_code})` : ""}
            {req.previous_condition ? ` · Bought as: ${req.previous_condition}` : ""}
            {" — "}Wallet Credit Mode
          </span>
        </div>
      )}

      {canAct && mrpMismatch && (
        <div className="mrp-flag mt-8">
          MRP Mismatch: Listed {inr(req.printed_mrp)} vs Ref ~{inr(refMrp)}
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
            {generalWaUrl && (
              <a
                className="mini-btn"
                href={isApprovedStage && combinedPickupWaUrl ? combinedPickupWaUrl : generalWaUrl}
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
            {showHistory ? "Hide Resell History ▲" : `View Resell History (${historyList.length}) ▼`}
          </button>
          {showHistory && (
            <div className="notice mt-8" style={{ flexDirection: "column", alignItems: "flex-start", gap: 6 }}>
              {historyList.map((h, idx) => (
                <div key={idx} style={{ fontSize: 12 }}>
                  <strong>Cycle #{h.cycle} ({h.book_code}):</strong> {h.seller_name} · {h.condition} · {inr(h.payout)} · {new Date(h.date).toLocaleDateString("en-IN")}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {req.status === "Counter-Offer Received" && (
        <div className="offer-box mt-8">
          Offer sent: <strong>{inr(req.counter_offer)}</strong> — {req.offer_reason}.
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
              ? `${inr(req.payout)} credited to wallet. Pick up book today.`
              : `Settle ${inr(req.payout)} via ${
                  req.payout_mode === "split"
                    ? `${inr(req.payout_cash || 0)} Cash + ${inr(req.payout_wallet || 0)} Wallet`
                    : req.payout_mode === "wallet"
                      ? "ReShift Wallet"
                      : "Cash / UPI"
                } at pickup.`}
          </div>
          <div className="action-btn-row" style={{ marginTop: 0 }}>
            {combinedPickupWaUrl && (
              <a
                className="btn btn-ghost btn-sm"
                href={combinedPickupWaUrl}
                target="_blank"
                rel="noopener noreferrer"
              >
                <ChatIcon size={14} /> Today Pickup Alert ({approvedBooks.length})
              </a>
            )}
            <button
              type="button"
              className="btn btn-emerald btn-sm"
              disabled={busy}
              onClick={() => settlePickup()}
            >
              <CheckIcon size={15} /> Mark Picked Up
            </button>
            {bookInfo?.status && bookInfo.status !== "Available" && (
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                disabled={busy}
                onClick={forceMakeLiveNow}
              >
                Sync Live Now
              </button>
            )}
            {req.status !== "Approved - Wallet Credited" && totalPay > 0 && (
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                disabled={busy}
                onClick={() => setOpenPanel(openPanel === "split_pickup" ? null : "split_pickup")}
              >
                Split Cash + Wallet
              </button>
            )}
            <button
              type="button"
              className="btn btn-danger-ghost btn-sm"
              disabled={busy}
              onClick={cancelAndHideFromCatalog}
            >
              Cancel
            </button>
          </div>

          {openPanel === "split_pickup" && (
            <div className="offer-editor fade-in" style={{ marginTop: 10 }}>
              <h4>On-Spot Split Settlement (Total: {inr(totalPay)})</h4>
              <div className="field-row">
                <div className="field" style={{ marginBottom: 8 }}>
                  <label>Cash / UPI Given (₹)</label>
                  <input
                    value={pickupCash}
                    inputMode="numeric"
                    onChange={(e) => {
                      const val = Math.min(totalPay, Number(e.target.value.replace(/[^0-9]/g, "") || 0));
                      setPickupCash(String(val));
                      setPickupWallet(String(Math.max(0, totalPay - val)));
                    }}
                  />
                </div>
                <div className="field" style={{ marginBottom: 8 }}>
                  <label>Remaining to Wallet (₹)</label>
                  <input
                    value={pickupWallet}
                    inputMode="numeric"
                    onChange={(e) => {
                      const val = Math.min(totalPay, Number(e.target.value.replace(/[^0-9]/g, "") || 0));
                      setPickupWallet(String(val));
                      setPickupCash(String(Math.max(0, totalPay - val)));
                    }}
                  />
                </div>
              </div>
              <button
                type="button"
                className="btn btn-emerald btn-sm"
                disabled={busy}
                onClick={() => settlePickup(Number(pickupCash || 0), Number(pickupWallet || 0))}
              >
                Confirm Picked Up ({inr(pickupCash)} Cash + {inr(pickupWallet)} Wallet)
              </button>
            </div>
          )}
        </div>
      )}

      {canAct && (
        <div style={{ display: "flex", gap: 14, flexWrap: "wrap", alignItems: "center", marginTop: 10 }}>
          <a
            className="amazon-link"
            style={{ marginTop: 0 }}
            href={`https://www.amazon.in/s?k=${encodeURIComponent(amazonQuery)}`}
            target="_blank"
            rel="noopener noreferrer"
          >
            Check Amazon Price ({req.language || "English"}) ↗
          </a>
          {req.photo_front && (
            <a
              className="amazon-link"
              style={{ marginTop: 0 }}
              href={`https://lens.google.com/uploadbyurl?url=${encodeURIComponent(req.photo_front)}`}
              target="_blank"
              rel="noopener noreferrer"
            >
              Match Cover via Lens ↗
            </a>
          )}
        </div>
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
            placeholder="Message the seller…" />
          <div className="action-btn-row">
            <button className="btn btn-ghost btn-sm" disabled={busy || !note.trim()}
              onClick={() => updateStatus({ status: "On Hold - Action Needed", admin_note: note.trim(), offered_at: new Date().toISOString() }, "Request put on hold")}>
              Save Hold Note
            </button>
            {generalWaUrl && note.trim() && (
              <a className="btn btn-emerald btn-sm" href={generalWaUrl} target="_blank" rel="noopener noreferrer">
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
          ? supabase.from("books").select("id, book_code, status, resell_count, history_log").in("id", bookIds)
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

  const approvedBySeller = {};
  (requests || []).forEach((r) => {
    if (r.status === "Approved - Ready for Pickup" || r.status === "Approved - Wallet Credited") {
      if (!approvedBySeller[r.user_id]) approvedBySeller[r.user_id] = [];
      approvedBySeller[r.user_id].push(r);
    }
  });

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
            sellerApprovedList={approvedBySeller[r.user_id]}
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
