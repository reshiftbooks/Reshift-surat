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
  CloseIcon,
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
  "Picked Up & Credited": { cls: "credited" },
  "Rejected": { cls: "rejected" },
};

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

function PickupEditor({ req, onDone }) {
  const { pushToast } = useApp();
  const [fetchedCover, setFetchedCover] = useState(null);
  const [coverChoice, setCoverChoice] = useState("seller"); // 'fetched' | 'seller'
  const [fetching, setFetching] = useState(false);
  const [busy, setBusy] = useState(false);
  const [zoom, setZoom] = useState(false);
  const [language, setLanguage] = useState(
    LANGUAGES.includes(req.language) ? req.language : "English"
  );
  const [cats, setCats] = useState(() => {
    const base = Array.isArray(req.categories) ? req.categories.filter((c) => BOOK_CATEGORIES.includes(c)) : [];
    if (req.category && !base.includes(req.category)) base.push(req.category);
    return base.length ? base : ["Self-Help"];
  });

  const toggleCat = (c) =>
    setCats((prev) =>
      prev.includes(c)
        ? prev.length > 1
          ? prev.filter((x) => x !== c)
          : prev
        : [...prev, c]
    );

  const mrpBase = Number(req.verified_mrp || req.printed_mrp || 0);
  const [price, setPrice] = useState(mrpBase ? String(round5(mrpBase * 0.55)) : "");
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

  const confirm = async () => {
    if (!finalCover) {
      pushToast("A cover image is required before publishing", "error");
      return;
    }
    if (!price || Number(price) <= 0) {
      pushToast("Enter the suggested selling price", "error");
      return;
    }
    setBusy(true);
    const { data, error } = await supabase.rpc("confirm_pickup_and_credit", {
      p_request_id: req.id,
      p_cover_url: finalCover,
      p_actual_photos: photos,
      p_selling_price: Number(price),
      p_verified_mrp: mrpBase || null,
      p_language: language,
      p_categories: cats,
    });
    setBusy(false);
    if (error) {
      pushToast(error.message, "error");
      return;
    }
    pushToast(`Published as ${data} — payout credited to seller's wallet`, "success");
    onDone();
  };

  return (
    <div className="offer-editor fade-in">
      <h4>Confirm Pickup &amp; Publish</h4>
      <div className="cover-fetch-row">
        <div className="cover-preview" onClick={() => zoom && setZoom(true)}>
          {finalCover ? <img src={finalCover} alt="Selected cover" /> : <UploadIcon size={22} />}
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <button className="btn btn-ghost btn-sm" disabled={fetching} onClick={fetchCover}>
            {fetching ? "Fetching…" : "Fetch Clean Cover"}
          </button>
          <div className="hint mt-8">
            Pulls the official studio cover from the free Google Books API.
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
      <div className="field mt-14">
        <label htmlFor={`sp-${req.id}`}>Suggested Selling Price (₹) — ~55% of verified MRP</label>
        <input
          id={`sp-${req.id}`}
          value={price}
          onChange={(e) => setPrice(e.target.value.replace(/[^0-9]/g, ""))}
          inputMode="numeric"
          placeholder="e.g. 219"
        />
        {mrpBase > 0 && (
          <div className="hint">Verified MRP {inr(mrpBase)} → 55% ≈ {inr(round5(mrpBase * 0.55))}</div>
        )}
      </div>

      {/* language + auto-category carry-over with 1-tap overrides */}
      <div className="field">
        <label>Language (goes live on the catalog)</label>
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
        <label>Auto-detected Categories — tap to override</label>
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
          Confirming will: mark this request <strong>Picked Up &amp; Credited</strong>, credit{" "}
          <strong>{inr(req.payout || 0)}</strong> to the seller&apos;s wallet, and publish the
          book live with the next sequential book code.
        </span>
      </div>
      <div className="action-btn-row">
        <button className="btn btn-emerald btn-sm" disabled={busy} onClick={confirm}>
          {busy ? "Processing…" : "Confirm Pickup & Credit Wallet"}
        </button>
      </div>
      {zoom && (
        <ImageZoom images={[finalCover]} caption="Selected cover" onClose={() => setZoom(false)} />
      )}
    </div>
  );
}

function RequestCard({ req, seller, address, onRefresh }) {
  const { pushToast } = useApp();
  const [zoom, setZoom] = useState(null);
  const [openPanel, setOpenPanel] = useState(null); // 'counter' | 'hold' | 'reject' | 'pickup'
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [refMrp, setRefMrp] = useState(null);

  const canAct = req.status === "Pending Review" || req.status === "On Hold - Action Needed";

  // reference market MRP for the red-flag check (auto-fetched for open cards)
  useEffect(() => {
    if (!canAct || refMrp !== null) return;
    let alive = true;
    fetchReferenceMrp(req.title, req.author).then((v) => {
      if (alive && v) setRefMrp(v);
    });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canAct, req.title, req.author]);

  const mrpMismatch =
    refMrp &&
    !req.mrp_not_printed &&
    Number(req.printed_mrp) > 0 &&
    Number(req.printed_mrp) > refMrp * 1.15;

  const photos = [
    { key: "front", label: "Front", src: req.photo_front },
    { key: "back", label: "Back", src: req.photo_back },
    { key: "side", label: "Side", src: req.photo_side },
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

  const waNumber = seller?.mobile ? `91${seller.mobile.replace(/\D/g, "").slice(-10)}` : null;
  const waText = encodeURIComponent(
    `Hi ${seller?.full_name || "there"}! Regarding your ReShift listing "${req.title}": ${note || req.admin_note || ""} — ReShift Team`
  );

  return (
    <div className="req-card">
      <div className="listing-head">
        <div style={{ minWidth: 0 }}>
          <div className="inv-title">{req.title}</div>
          <div className="inv-author">
            {req.author} · {req.language || "English"} · {req.condition_grade}
            {(Array.isArray(req.categories) && req.categories.length) ? ` · ${req.categories.join(", ")}` : ""}
          </div>
        </div>
        <StatusBadge status={req.status} />
      </div>

      {/* auto MRP red-flag */}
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

      {/* seller block */}
      <div className="seller-box">
        <div className="seller-row">
          <div className="avatar" style={{ width: 40, height: 40, fontSize: 16 }}>
            {(seller?.full_name || "U").charAt(0).toUpperCase()}
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <strong style={{ fontSize: 14 }}>{seller?.full_name || "Unknown seller"}</strong>
              <span className="user-code-badge">{seller?.user_code || "USR-…"}</span>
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

      {/* photos */}
      <div className="photo-strip">
        {photos.map((p) => (
          <button key={p.key} className="photo-thumb" onClick={() => setZoom(photos.indexOf(p))} aria-label={`View ${p.label} photo`}>
            <img src={p.src} alt={`${p.label} photo`} loading="lazy" />
            <span className="photo-tag">{p.label}</span>
          </button>
        ))}
      </div>

      {/* details */}
      <div className="listing-amounts">
        <span>
          Seller MRP:{" "}
          {req.mrp_not_printed ? (
            <span className="chip" style={{ padding: "2px 8px", fontSize: 11 }}>MRP Not Printed</span>
          ) : (
            <strong>{inr(req.printed_mrp)}</strong>
          )}
        </span>
        <span>Auto Payout: <strong style={{ color: "var(--emerald-deep)" }}>{req.payout ? inr(req.payout) : "—"}</strong></span>
        <span>
          Submitted: {new Date(req.created_at).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}
        </span>
      </div>
      {req.notes && <div className="req-notes">Seller notes: {req.notes}</div>}
      {req.status === "Counter-Offer Received" && (
        <div className="offer-box mt-8">
          Offer sent: <strong>{inr(req.counter_offer)}</strong> — {req.offer_reason}. Waiting for seller&apos;s response.
        </div>
      )}
      {req.status === "Rejected" && req.offer_reason && (
        <div className="notice mt-8">{req.offer_reason}</div>
      )}

      {/* actions */}
      {canAct && (
        <div className="action-btn-row">
          <button className="btn btn-emerald btn-sm" disabled={busy}
            onClick={() => updateStatus({ status: "Approved - Ready for Pickup", reference_mrp: refMrp, offered_at: new Date().toISOString() }, `${req.title} approved for pickup`)}>
            <CheckIcon size={15} /> Approve
          </button>
          <button className="btn btn-ghost btn-sm" disabled={busy} onClick={() => setOpenPanel(openPanel === "counter" ? null : "counter")}>
            Counter-Offer
          </button>
          <button className="btn btn-ghost btn-sm" disabled={busy} onClick={() => setOpenPanel(openPanel === "hold" ? null : "hold")}>
            On Hold
          </button>
          <button className="btn btn-danger-ghost btn-sm" disabled={busy} onClick={() => setOpenPanel(openPanel === "reject" ? null : "reject")}>
            Reject
          </button>
        </div>
      )}

      {/* amazon MRP check */}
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

      {openPanel === "counter" && canAct && (
        <CounterEditor req={req} sellerMobile={seller?.mobile} onDone={() => { setOpenPanel(null); onRefresh(); }} />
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

      {req.status === "Approved - Ready for Pickup" && (
        <PickupEditor req={req} onDone={onRefresh} />
      )}

      {zoom !== null && (
        <ImageZoom
          images={photos.map((p) => p.src)}
          index={zoom}
          caption={`${req.title} — inspection photos`}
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
  const [addresses, setAddresses] = useState({});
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
      const { data: profs } = await supabase
        .from("profiles")
        .select("id, user_code, full_name, mobile, email")
        .in("id", ids);
      const { data: addrs } = await supabase
        .from("addresses")
        .select("*")
        .in("user_id", ids);
      const sMap = {};
      (profs || []).forEach((p) => (sMap[p.id] = p));
      const aMap = {};
      (addrs || []).forEach((a) => {
        if (!aMap[a.user_id]) aMap[a.user_id] = a; // first saved
      });
      setSellers(sMap);
      setAddresses(aMap);
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const filters = ["All", "Pending Review", "Counter-Offer Received", "Approved - Ready for Pickup", "On Hold - Action Needed", "Picked Up & Credited", "Rejected"];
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
            address={addresses[r.user_id]}
            onRefresh={load}
          />
        ))
      )}
    </div>
  );
}
