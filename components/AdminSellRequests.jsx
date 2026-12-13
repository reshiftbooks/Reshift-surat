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

// Fetches image as Blob first to bypass CORS canvas tainting, applies clean
// studio frame + slight brightness/contrast polish while keeping real book marks intact.
async function polishCoverAndUpload(imageUrl, requestId) {
  if (!imageUrl) return null;
  try {
    const res = await fetch(imageUrl, { mode: "cors" });
    if (!res.ok) throw new Error("Fetch failed");
    const srcBlob = await res.blob();
    const objectUrl = URL.createObjectURL(srcBlob);

    const polishedBlob = await new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        try {
          const W = 600;
          const H = 840;
          const canvas = document.createElement("canvas");
          canvas.width = W;
          canvas.height = H;
          const ctx = canvas.getContext("2d");

          const grad = ctx.createLinearGradient(0, 0, 0, H);
          grad.addColorStop(0, "#f6f8f7");
          grad.addColorStop(1, "#e6ece9");
          ctx.fillStyle = grad;
          ctx.fillRect(0, 0, W, H);

          const padX = 48;
          const padY = 54;
          const maxW = W - padX * 2;
          const maxH = H - padY * 2;
          const scale = Math.min(maxW / img.width, maxH / img.height);
          const drawW = Math.round(img.width * scale);
          const drawH = Math.round(img.height * scale);
          const dx = Math.round((W - drawW) / 2);
          const dy = Math.round((H - drawH) / 2);

          ctx.save();
          ctx.shadowColor = "rgba(15, 23, 20, 0.18)";
          ctx.shadowBlur = 22;
          ctx.shadowOffsetX = 0;
          ctx.shadowOffsetY = 10;
          ctx.filter = "contrast(1.05) brightness(1.03)";
          ctx.drawImage(img, dx, dy, drawW, drawH);
          ctx.restore();

          URL.revokeObjectURL(objectUrl);
          canvas.toBlob(
            (b) => (b ? resolve(b) : reject(new Error("Canvas export failed"))),
            "image/jpeg",
            0.92
          );
        } catch (err) {
          URL.revokeObjectURL(objectUrl);
          reject(err);
        }
      };
      img.onerror = () => {
        URL.revokeObjectURL(objectUrl);
        reject(new Error("Image decode failed"));
      };
      img.src = objectUrl;
    });

    const filePath = `catalog-polished/${requestId}-${Date.now()}.jpg`;
    const { error: upErr } = await supabase.storage
      .from("sell-submissions")
      .upload(filePath, polishedBlob, { contentType: "image/jpeg", upsert: true });

    if (upErr) throw upErr;
    const { data: pub } = supabase.storage.from("sell-submissions").getPublicUrl(filePath);
    return pub?.publicUrl || imageUrl;
  } catch {
    // Seamless fallback to seller's crisp front photo if storage/CORS blocks
    return imageUrl;
  }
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

function CounterEditor({ req, refMrp, onDone }) {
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
        <label htmlFor={`vmrp-${req.id}`}>Printed MRP on Book (₹)</label>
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

// Optional lightweight editor ONLY if admin ever wants to override price/language before approving
function OptionalOverrideEditor({ req, onPublish, busy }) {
  const mrpBase = Number(req.verified_mrp || req.printed_mrp || 0);
  const initialAmazon = Number(req.reference_mrp || 0) || (mrpBase ? estimateAmazonPrice(mrpBase, req.language || "English") : 0);

  const [amazonLive, setAmazonLive] = useState(initialAmazon ? String(initialAmazon) : "");
  const [price, setPrice] = useState(initialAmazon ? String(calcCatalogPrice(initialAmazon)) : "");
  const [finalPayout, setFinalPayout] = useState(
    String(
      req.is_buyback
        ? calcBuybackWallet(calcCatalogPrice(initialAmazon), req.condition_grade)
        : Number(req.payout || calcPayout(initialAmazon, req.condition_grade) || 0)
    )
  );
  const [language, setLanguage] = useState(
    LANGUAGES.includes(req.language) ? req.language : "English"
  );
  const [cats, setCats] = useState(() => {
    const base = Array.isArray(req.categories) ? req.categories.filter((c) => BOOK_CATEGORIES.includes(c)) : [];
    if (req.category && !base.includes(req.category)) base.push(req.category);
    return base.length ? base : ["Self-Help"];
  });

  const handleAmazonChange = (rawVal) => {
    const clean = rawVal.replace(/[^0-9]/g, "");
    setAmazonLive(clean);
    const num = Number(clean);
    if (num > 0) {
      const newSell = calcCatalogPrice(num);
      setPrice(String(newSell));
      setFinalPayout(
        String(
          req.is_buyback
            ? calcBuybackWallet(newSell, req.condition_grade)
            : calcPayout(num, req.condition_grade)
        )
      );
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

  return (
    <div className="offer-editor fade-in">
      <h4>Custom Price / Category Override</h4>
      <div className="field-row">
        <div className="field">
          <label>Live Amazon Price (₹)</label>
          <input
            value={amazonLive}
            onChange={(e) => handleAmazonChange(e.target.value)}
            inputMode="numeric"
            placeholder="e.g. 280"
          />
        </div>
        <div className="field">
          <label>Catalog Selling Price (₹)</label>
          <input
            value={price}
            onChange={(e) => setPrice(e.target.value.replace(/[^0-9]/g, ""))}
            inputMode="numeric"
          />
          {Number(amazonLive) > 0 && (
            <div className="hint">{CATALOG_SELL_PCT}% of Amazon ≈ {inr(calcCatalogPrice(amazonLive))}</div>
          )}
        </div>
      </div>

      <div className="field">
        <label>Seller Payout (₹)</label>
        <input
          value={finalPayout}
          onChange={(e) => setFinalPayout(e.target.value.replace(/[^0-9]/g, ""))}
          inputMode="numeric"
        />
      </div>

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
        <button
          type="button"
          className="btn btn-emerald btn-sm"
          disabled={busy}
          onClick={() =>
            onPublish({
              amazonLive: Number(amazonLive) || initialAmazon,
              sellingPrice: Number(price) || calcCatalogPrice(initialAmazon),
              payoutAmount: Number(finalPayout) || 0,
              language,
              cats,
            })
          }
        >
          {busy ? "Publishing…" : "Save & Publish Live"}
        </button>
      </div>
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

  // ONE-CLICK APPROVE & AUTO-POLISH COVER TO LIVE CATALOG
  const oneClickApproveAndPublish = async (customOverride = null) => {
    if (busy) return;
    setBusy(true);
    try {
      const mrpBase = Number(req.verified_mrp || req.printed_mrp || 0);
      const estAmazon =
        customOverride?.amazonLive ||
        Number(req.reference_mrp || 0) ||
        (mrpBase ? estimateAmazonPrice(mrpBase, req.language || "English") : 250);

      const sellingPriceNum = customOverride?.sellingPrice || calcCatalogPrice(estAmazon);
      const mrpNum = mrpBase || estAmazon || sellingPriceNum;
      const language = customOverride?.language || (LANGUAGES.includes(req.language) ? req.language : "English");
      const cats =
        customOverride?.cats ||
        (Array.isArray(req.categories) && req.categories.length
          ? req.categories
          : req.category
            ? [req.category]
            : ["Self-Help"]);

      const payoutType = req.is_buyback ? "wallet" : "cash";
      const effectivePayout =
        customOverride?.payoutAmount !== undefined
          ? customOverride.payoutAmount
          : req.is_buyback
            ? calcBuybackWallet(sellingPriceNum, req.condition_grade)
            : Number(req.payout || calcPayout(estAmazon, req.condition_grade) || 0);

      // 1. Auto-polish front cover in studio frame
      const polishedCoverUrl = await polishCoverAndUpload(req.photo_front, req.id);
      const finalCover = polishedCoverUrl || req.photo_front;

      let publishedBookId = req.published_book_id || null;
      let publishedBookCode = null;

      // 2. Call RPC if available
      const { data: rpcCode, error: rpcErr } = await supabase.rpc("publish_approved_book", {
        p_request_id: req.id,
        p_cover_url: finalCover,
        p_actual_photos: photos.map((p) => p.src),
        p_selling_price: sellingPriceNum,
        p_verified_mrp: mrpNum,
        p_language: language,
        p_categories: cats,
        p_is_buyback: Boolean(req.is_buyback),
        p_payout_mode: payoutType,
        p_final_payout: effectivePayout,
        p_prev_book_code: req.previous_book_code || null,
        p_instant_credit: false,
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

      // 3. Force status = "Available" & update cover/price in books table
      if (publishedBookId) {
        const { error: updErr } = await supabase
          .from("books")
          .update({
            status: "Available",
            cover_url: finalCover,
            actual_photos: photos.map((p) => p.src),
            selling_price: sellingPriceNum,
            printed_mrp: mrpNum,
            language,
            category: cats[0] || "Self-Help",
            categories: cats,
          })
          .eq("id", publishedBookId);
        if (updErr) publishedBookId = null;
      }

      // 4. Direct insert fallback so it ALWAYS goes live in Catalog immediately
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
            actual_photos: photos.map((p) => p.src),
          })
          .select("id, book_code")
          .single();

        if (insErr) throw insErr;
        publishedBookId = insertedBook.id;
        publishedBookCode = insertedBook.book_code;
      }

      // 5. Mark sell request Approved & linked
      await supabase
        .from("sell_requests")
        .update({
          status: "Approved - Ready for Pickup",
          published_book_id: publishedBookId,
          verified_mrp: mrpNum,
          reference_mrp: estAmazon,
          payout_mode: payoutType,
          payout: effectivePayout,
        })
        .eq("id", req.id);

      setOpenPanel(null);
      pushToast(
        `Approved & Live in Catalog (${publishedBookCode || "Available"}) at ${inr(sellingPriceNum)}!`,
        "success"
      );
      onRefresh();
    } catch (err) {
      pushToast(err.message || "Could not approve book", "error");
    } finally {
      setBusy(false);
    }
  };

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
      const isWallet = req.payout_mode === "wallet" || req.is_buyback;
      const amt = Number(req.payout || 0);

      if (isWallet && amt > 0 && !alreadyCredited) {
        const { data: prof } = await supabase
          .from("profiles")
          .select("wallet_balance")
          .eq("id", req.user_id)
          .single();
        const newBal = Number(prof?.wallet_balance || 0) + amt;
        await supabase
          .from("profiles")
          .update({ wallet_balance: newBal })
          .eq("id", req.user_id);
      }

      await updateStatus(
        { status: "Picked Up & Credited" },
        isWallet
          ? alreadyCredited
            ? "Pickup confirmed"
            : `Picked up & ${inr(amt)} added to wallet`
          : `Picked up & ${inr(amt)} settled via Cash/UPI`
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

  // Preview auto-calculated selling price right on the card
  const mrpBase = Number(req.verified_mrp || req.printed_mrp || 0);
  const estAmazon = Number(req.reference_mrp || 0) || (mrpBase ? estimateAmazonPrice(mrpBase, req.language || "English") : 0);
  const autoCatalogPrice = estAmazon ? calcCatalogPrice(estAmazon) : 0;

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
          MRP:{" "}
          {req.mrp_not_printed ? (
            <span className="chip" style={{ padding: "2px 8px", fontSize: 11 }}>Not Printed</span>
          ) : (
            <strong>{inr(req.printed_mrp)}</strong>
          )}
        </span>
        <span>
          Payout ({req.payout_mode === "wallet" || req.is_buyback ? "Wallet" : "Cash/UPI"}):{" "}
          <strong style={{ color: "var(--emerald-deep)" }}>{req.payout ? inr(req.payout) : "—"}</strong>
        </span>
        {autoCatalogPrice > 0 && (
          <span>
            Catalog Price: <strong>{inr(autoCatalogPrice)}</strong>
          </span>
        )}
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
            onClick={() => oneClickApproveAndPublish()}
          >
            <CheckIcon size={15} /> {busy ? "Publishing…" : "Approve & Publish Live"}
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            disabled={busy}
            onClick={() => setOpenPanel(openPanel === "override" ? null : "override")}
          >
            Edit Price/Tag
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
              : `Settle ${inr(req.payout)} via ${req.payout_mode === "wallet" || req.is_buyback ? "ReShift Wallet" : "Cash / UPI"} at pickup.`}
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
              onClick={settlePickup}
            >
              <CheckIcon size={15} /> Mark Picked Up
            </button>
            <button
              type="button"
              className="btn btn-danger-ghost btn-sm"
              disabled={busy}
              onClick={cancelAndHideFromCatalog}
            >
              Cancel
            </button>
          </div>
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

      {openPanel === "override" && canAct && (
        <OptionalOverrideEditor
          req={req}
          busy={busy}
          onPublish={(vals) => oneClickApproveAndPublish(vals)}
        />
      )}

      {openPanel === "counter" && canAct && (
        <CounterEditor req={req} refMrp={refMrp} onDone={() => { setOpenPanel(null); onRefresh(); }} />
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
