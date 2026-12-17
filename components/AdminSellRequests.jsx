"use client";

import { useEffect, useState } from "react";
import { supabase, STORAGE_BUCKET } from "@/lib/supabase";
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
import {
  buildWaLink,
  buildBooksApprovedMessage,
  buildPickupUpdateMessage,
  buildPickupCompletedMessage,
  parseSrNote,
  stripSrMeta,
  encodeSrNote,
} from "@/lib/notifications";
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

// Server-side Studio Cover Generator + Supabase Upload
async function polishCoverAndUpload(imageUrl, requestId) {
  if (!imageUrl) return { url: null, enhanced: false };
  try {
    const aiRes = await fetch("/api/studio-cover", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ imageUrl, requestId, returnBase64: true }),
    });

    const aiJson = await aiRes.json();
    if (!aiRes.ok || !aiJson?.b64_json) {
      return { url: imageUrl, enhanced: false };
    }

    const byteChars = atob(aiJson.b64_json);
    const byteNums = new Array(byteChars.length);
    for (let i = 0; i < byteChars.length; i++) byteNums[i] = byteChars.charCodeAt(i);
    const studioBlob = new Blob([new Uint8Array(byteNums)], { type: "image/jpeg" });

    const filePath = `catalog-polished/${requestId || "book"}-${Date.now()}.jpg`;
    const { error: upErr } = await supabase.storage
      .from(STORAGE_BUCKET)
      .upload(filePath, studioBlob, { contentType: "image/jpeg", upsert: true });
    if (upErr) return { url: imageUrl, enhanced: false };

    const { data: pub } = supabase.storage.from(STORAGE_BUCKET).getPublicUrl(filePath);
    return { url: pub.publicUrl, enhanced: true };
  } catch {
    return { url: imageUrl, enhanced: false };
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
          {busy ? "Generating Studio Cover…" : "Save & Publish Live"}
        </button>
      </div>
    </div>
  );
}

function RequestCard({ req, seller, sellerApprovedList, roleLabel, address, bookInfo, onRefresh, onUpdateMeta }) {
  const { pushToast } = useApp();
  const [zoom, setZoom] = useState(null);
  const [openPanel, setOpenPanel] = useState(null);
  const [showHistory, setShowHistory] = useState(false);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [refMrp, setRefMrp] = useState(null);
  const [pickupDay, setPickupDay] = useState("tomorrow");
  const [extraPickupIds, setExtraPickupIds] = useState([]);
  const [showPickupPicker, setShowPickupPicker] = useState(false);

  const canAct = req.status === "Pending Review" || req.status === "On Hold - Action Needed";
  const isApprovedStage =
    req.status === "Approved - Ready for Pickup" || req.status === "Approved - Wallet Credited";
  const isPickedUpStage = req.status === "Picked Up & Credited";
  const { text: cleanAdminNote, meta: srMeta } = parseSrNote(req.admin_note);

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

  const oneClickApproveAndPublish = async (customOverride = null) => {
    if (busy) return;
    setBusy(true);
    pushToast("Generating studio cover & publishing to Catalog…", "info");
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

      const studio = await polishCoverAndUpload(req.photo_front, req.id);
      const finalCover = studio.url || req.photo_front;

      let publishedBookId = req.published_book_id || null;
      let publishedBookCode = null;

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
      if (studio.enhanced) {
        pushToast(
          `Studio Cover Ready & Live in Catalog (${publishedBookCode || "Available"}) at ${inr(sellingPriceNum)}!`,
          "success"
        );
      } else {
        pushToast(
          `Live in Catalog with original cover (use Inventory → Edit → Polish Cover anytime)`,
          "info"
        );
      }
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

  const otherApprovedBooks = (sellerApprovedList || []).filter((x) => x.id !== req.id);
  const pickupBooks = [
    req,
    ...otherApprovedBooks.filter((x) => extraPickupIds.includes(x.id)),
  ];

  const pickupWaUrl = buildWaLink(
    seller?.mobile,
    buildPickupUpdateMessage(pickupBooks, seller?.full_name, pickupDay)
  );

  const completedWaUrl = buildWaLink(
    seller?.mobile,
    buildPickupCompletedMessage(seller?.full_name)
  );

  const generalWaUrl = buildWaLink(
    seller?.mobile,
    `Hi ${seller?.full_name || "there"}! Regarding your ReShift listing "${req.title}": ${note || cleanAdminNote || ""} — ReShift Team`
  );

  const toggleExtraPickup = (id) => {
    setExtraPickupIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleMarkPickupSent = () => {
    const nowIso = new Date().toISOString();
    onUpdateMeta?.(
      pickupBooks.map((b) => b.id),
      { pickup_sent_at: nowIso, pickup_day: pickupDay }
    );
  };

  const handleMarkCompletedSent = () => {
    const nowIso = new Date().toISOString();
    onUpdateMeta?.([req.id], { pickup_completed_sent_at: nowIso });
  };

  const historyList = Array.isArray(bookInfo?.history_log) ? bookInfo.history_log : [];
  const amazonQuery = `${req.title} ${req.author}${req.language && req.language !== "English" ? ` ${req.language} book` : ""}`;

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
            {(isApprovedStage ? pickupWaUrl : isPickedUpStage ? completedWaUrl : generalWaUrl) && (
              <a
                className="mini-btn"
                href={isApprovedStage ? pickupWaUrl : isPickedUpStage ? completedWaUrl : generalWaUrl}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="WhatsApp seller"
                title="WhatsApp"
                onClick={() => {
                  if (isApprovedStage) handleMarkPickupSent();
                  else if (isPickedUpStage) handleMarkCompletedSent();
                }}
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
            <CheckIcon size={15} /> {busy ? "Generating Studio Cover…" : "Approve & Publish Live"}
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
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap", marginBottom: 8 }}>
            <div style={{ fontSize: 12.5 }}>
              <strong>Live on Catalog</strong> ({bookInfo?.book_code || "Published"}) ·{" "}
              {req.status === "Approved - Wallet Credited"
                ? `${inr(req.payout)} credited to wallet.`
                : `Settle ${inr(req.payout)} via ${req.payout_mode === "wallet" || req.is_buyback ? "ReShift Wallet" : "Cash / UPI"} at pickup.`}
            </div>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              {bookInfo?.status === "Sold" && (
                <span className="chip emerald" style={{ fontSize: 10.5 }}>Buyer Ordered</span>
              )}
              {srMeta.approved_batch && (
                <span className="chip emerald" style={{ fontSize: 10.5 }}>✓ Approval Sent</span>
              )}
              {srMeta.pickup_sent_at && (
                <span className="chip emerald" style={{ fontSize: 10.5 }}>
                  ✓ Pickup Sent ({srMeta.pickup_day === "today" ? "Today" : "Tomorrow"})
                </span>
              )}
            </div>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap", marginBottom: 8 }}>
            <span className="muted" style={{ fontSize: 11.5, fontWeight: 600 }}>Pickup day:</span>
            <button
              type="button"
              className={`chip-btn ${pickupDay === "tomorrow" ? "active" : ""}`}
              onClick={() => setPickupDay("tomorrow")}
            >
              Tomorrow
            </button>
            <button
              type="button"
              className={`chip-btn ${pickupDay === "today" ? "active" : ""}`}
              onClick={() => setPickupDay("today")}
            >
              Today
            </button>
            {otherApprovedBooks.length > 0 && (
              <button
                type="button"
                className="manual-link"
                style={{ marginLeft: "auto", fontSize: 11.5 }}
                onClick={() => setShowPickupPicker((v) => !v)}
              >
                {showPickupPicker
                  ? "Hide other books ▲"
                  : `+ Include more books (${extraPickupIds.length} added)`}
              </button>
            )}
          </div>

          {showPickupPicker && otherApprovedBooks.length > 0 && (
            <div style={{ marginBottom: 10, padding: "8px 10px", borderRadius: 10, border: "1px solid var(--line)", background: "var(--card)" }}>
              <div className="muted" style={{ fontSize: 11, marginBottom: 4 }}>
                Include only books for this pickup trip:
              </div>
              {otherApprovedBooks.map((ob) => (
                <label key={ob.id} className="check-row" style={{ padding: "4px 0", fontSize: 12.5 }}>
                  <input
                    type="checkbox"
                    checked={extraPickupIds.includes(ob.id)}
                    onChange={() => toggleExtraPickup(ob.id)}
                  />
                  <span>
                    {ob.title} — <strong>{inr(ob.payout)}</strong>
                  </span>
                </label>
              ))}
            </div>
          )}

          <div className="action-btn-row" style={{ marginTop: 0 }}>
            {pickupWaUrl && (
              <a
                className={`btn btn-sm ${srMeta.pickup_sent_at ? "btn-ghost" : "btn-emerald"}`}
                href={pickupWaUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={handleMarkPickupSent}
              >
                <ChatIcon size={14} />
                {srMeta.pickup_sent_at
                  ? `✓ Sent Pickup (${pickupDay === "today" ? "Today" : "Tomorrow"}) · Resend`
                  : `Out for Pickup (${pickupDay === "today" ? "Today" : "Tomorrow"})${pickupBooks.length > 1 ? ` · ${pickupBooks.length}` : ""}`}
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

      {isPickedUpStage && (
        <div
          className="offer-box mt-8"
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 8,
            flexWrap: "wrap",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap", fontSize: 12.5 }}>
            <strong>Pickup Completed</strong>
            {srMeta.pickup_completed_sent_at && (
              <span className="chip emerald" style={{ fontSize: 10.5 }}>✓ Sent</span>
            )}
          </div>
          {completedWaUrl && (
            <a
              className={`btn btn-sm ${srMeta.pickup_completed_sent_at ? "btn-ghost" : "btn-emerald"}`}
              href={completedWaUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={handleMarkCompletedSent}
            >
              <ChatIcon size={14} />
              {srMeta.pickup_completed_sent_at
                ? "✓ Sent Pickup Completed · Resend"
                : "Send Pickup Completed"}
            </a>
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
              onClick={() => updateStatus({ status: "On Hold - Action Needed", admin_note: encodeSrNote(note.trim(), {}, req.admin_note), offered_at: new Date().toISOString() }, "Request put on hold")}>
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
  const { pushToast } = useApp();
  const [requests, setRequests] = useState(null);
  const [sellers, setSellers] = useState({});
  const [rolesMap, setRolesMap] = useState({});
  const [addresses, setAddresses] = useState({});
  const [booksMap, setBooksMap] = useState({});
  const [filter, setFilter] = useState("All");
  const [batchBusySeller, setBatchBusySeller] = useState(null);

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

  const updateMetaForRequests = async (reqIds, metaPatch) => {
    const targetIds = new Set(reqIds || []);
    if (!targetIds.size) return;
    const targets = (requests || []).filter((r) => targetIds.has(r.id));
    if (!targets.length) return;

    const updates = targets.map((r) => ({
      id: r.id,
      admin_note: encodeSrNote(undefined, metaPatch, r.admin_note),
    }));

    setRequests((prev) =>
      (prev || []).map((r) => {
        const hit = updates.find((u) => u.id === r.id);
        return hit ? { ...r, admin_note: hit.admin_note } : r;
      })
    );

    await Promise.all(
      updates.map((u) =>
        supabase
          .from("sell_requests")
          .update({ admin_note: u.admin_note })
          .eq("id", u.id)
      )
    );

    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("reshift:notifications-updated"));
    }
  };

  const sendBatchApproval = async (sellerId, batchBooks) => {
    if (!batchBooks?.length || batchBusySeller) return;
    setBatchBusySeller(sellerId);
    const batchId = `batch-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const approvedAt = new Date().toISOString();
    try {
      await updateMetaForRequests(
        batchBooks.map((b) => b.id),
        { approved_batch: batchId, approved_at: approvedAt }
      );
      pushToast(
        `Batch approval marked & sent for ${batchBooks.length} book${batchBooks.length > 1 ? "s" : ""}`,
        "success"
      );
    } finally {
      setBatchBusySeller(null);
    }
  };

  const approvedBySeller = {};
  const unnotifiedApprovedBySeller = {};
  (requests || []).forEach((r) => {
    if (r.status === "Approved - Ready for Pickup" || r.status === "Approved - Wallet Credited") {
      if (!approvedBySeller[r.user_id]) approvedBySeller[r.user_id] = [];
      approvedBySeller[r.user_id].push(r);
      const { meta } = parseSrNote(r.admin_note);
      if (!meta.approved_batch) {
        if (!unnotifiedApprovedBySeller[r.user_id]) unnotifiedApprovedBySeller[r.user_id] = [];
        unnotifiedApprovedBySeller[r.user_id].push(r);
      }
    }
  });

  const pendingApprovalBatches = Object.entries(unnotifiedApprovedBySeller);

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

      {pendingApprovalBatches.length > 0 && (
        <div
          className="notice mb-14"
          style={{
            flexDirection: "column",
            alignItems: "stretch",
            gap: 10,
            background: "var(--emerald-soft)",
            borderColor: "var(--emerald-line)",
            color: "var(--ink)",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
            <strong style={{ fontSize: 13.5, color: "var(--emerald-deep)" }}>
              Batch Approval Ready (Newly Approved Books Only)
            </strong>
            <span className="chip emerald" style={{ fontSize: 11 }}>
              {pendingApprovalBatches.length} seller{pendingApprovalBatches.length > 1 ? "s" : ""}
            </span>
          </div>
          {pendingApprovalBatches.map(([sellerId, batchBooks]) => {
            const s = sellers[sellerId];
            const waUrl = buildWaLink(
              s?.mobile,
              buildBooksApprovedMessage(batchBooks, s?.full_name)
            );
            return (
              <div
                key={sellerId}
                style={{
                  background: "var(--card)",
                  border: "1px solid var(--line)",
                  borderRadius: 10,
                  padding: "10px 12px",
                  display: "flex",
                  flexDirection: "column",
                  gap: 8,
                }}
              >
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
                  <div>
                    <strong style={{ fontSize: 13 }}>{s?.full_name || "Seller"}</strong>{" "}
                    <span className="user-code-badge">{s?.user_code || "USR-…"}</span>
                    <div className="meta-line">
                      {batchBooks.length} newly approved book{batchBooks.length > 1 ? "s" : ""} (not yet notified)
                    </div>
                  </div>
                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                    {waUrl ? (
                      <a
                        href={waUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="btn btn-emerald btn-sm"
                        onClick={() => sendBatchApproval(sellerId, batchBooks)}
                      >
                        <ChatIcon size={14} /> Send Batch (WhatsApp + Bell)
                      </a>
                    ) : (
                      <button
                        type="button"
                        className="btn btn-emerald btn-sm"
                        disabled={batchBusySeller === sellerId}
                        onClick={() => sendBatchApproval(sellerId, batchBooks)}
                      >
                        Send In-App Bell ({batchBooks.length})
                      </button>
                    )}
                  </div>
                </div>
                <div style={{ fontSize: 12, color: "var(--ink-soft)", lineHeight: 1.45 }}>
                  {batchBooks.map((b) => (
                    <div key={b.id}>
                      • {b.title} — Payout: <strong>{inr(b.payout || 0)}</strong>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}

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
            onUpdateMeta={updateMetaForRequests}
          />
        ))
      )}
    </div>
  );
}
