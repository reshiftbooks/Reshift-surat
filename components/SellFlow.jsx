"use client";

import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { supabase } from "@/lib/supabase";
import {
  LANGUAGES,
  GOOGLE_LANG_CODE,
  SELL_TIERS,
  mapGoogleCategories,
  calcPayout,
  round5,
  inr,
  SURAT_AREAS,
  PINCODE_RE,
} from "@/lib/constants";
import { useApp } from "@/lib/AppContext";
import { CheckIcon, CameraIcon, CloseIcon, SellIcon, SearchIcon } from "./Icons";

const CONFIRM_TEXT =
  "I confirm this is an original readable copy with no torn/missing pages, water stains, or heavy markings.";

const EMPTY_ADDR = { house: "", apartment: "", street: "", area: "Varachha", pincode: "" };

const STATUS_META = {
  "Pending Review": { cls: "pending" },
  "On Hold - Action Needed": { cls: "hold" },
  "Counter-Offer Received": { cls: "counter" },
  "Approved - Ready for Pickup": { cls: "approved" },
  "Approved - Wallet Credited": { cls: "approved" },
  "Picked Up & Credited": { cls: "credited" },
  "Rejected": { cls: "rejected" },
};

const COND_RANK = { Mint: 3, Good: 2, Fair: 1 };

function calcBuybackCredit(sellingPrice, condition = "Good") {
  const sp = Number(sellingPrice || 0);
  if (!sp) return 0;
  const pct = condition === "Mint" ? 0.20 : condition === "Good" ? 0.17 : 0.15;
  return Math.max(15, round5(sp * pct));
}

function GuideFront() {
  return (
    <svg className="guide-svg" viewBox="0 0 76 58" aria-hidden="true">
      <path d="M4 12V6a2 2 0 0 1 2-2h6" />
      <path d="M64 4h6a2 2 0 0 1 2 2v6" />
      <path d="M72 46v6a2 2 0 0 1-2 2h-6" />
      <path d="M12 54H6a2 2 0 0 1-2-2v-6" />
      <rect x="20" y="12" width="36" height="34" rx="2.5" />
      <line x1="30" y1="12" x2="30" y2="46" />
      <line x1="35" y1="22" x2="50" y2="22" />
      <line x1="35" y1="28" x2="47" y2="28" />
      <path d="M14 6l2.5 2.5M62 8l-2.5 2.5" strokeWidth="1.6" />
    </svg>
  );
}

function GuideBack() {
  return (
    <svg className="guide-svg" viewBox="0 0 76 58" aria-hidden="true">
      <rect x="20" y="8" width="36" height="42" rx="2.5" />
      <line x1="30" y1="8" x2="30" y2="50" />
      <rect x="34" y="30" width="18" height="14" rx="1.5" fill="rgba(5,150,105,0.14)" stroke="currentColor" />
      <text x="43" y="27" textAnchor="middle" fontSize="7.5" fontWeight="700" fill="currentColor" stroke="none" fontFamily="inherit">MRP ₹</text>
      <path d="M37 33v8M40 33v8M43 33v8M46 33v8M49 33v8" strokeWidth="1.4" />
    </svg>
  );
}

function GuideSide() {
  return (
    <svg className="guide-svg" viewBox="0 0 76 58" aria-hidden="true">
      <path d="M26 14l26 6v26l-26 6-8-5V19l8-5Z" />
      <path d="M52 20l8-4v26l-8 4" />
      <path d="M26 14l8 5 18-3" strokeWidth="1.6" />
      <path d="M34 19v29" />
      <path d="M22 22l9 2M22 28l9 2M22 34l9 2M22 40l9 2" strokeWidth="1.4" />
      <path d="M40 24l8-2M40 30l8-2M40 36l8-2" strokeWidth="1.4" />
    </svg>
  );
}

const PHOTO_SLOTS = [
  { key: "front", label: "Front Cover", caption: "Place flat in center, good light", Guide: GuideFront },
  { key: "back", label: "Back Cover & MRP", caption: "Show back cover & MRP clearly", Guide: GuideBack },
  { key: "side", label: "Side / Page Edges", caption: "Show page thickness & clean edges", Guide: GuideSide },
];

function StatusBadge({ status }) {
  const meta = STATUS_META[status] || { cls: "pending" };
  return <span className={`sr-badge ${meta.cls}`}>{status}</span>;
}

function LiveCameraModal({ title, onCapture, onClose }) {
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const [camErr, setCamErr] = useState("");
  const [facing, setFacing] = useState("environment");

  useEffect(() => {
    let active = true;
    setCamErr("");
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setCamErr("Live camera is not supported in this browser. Please use the Gallery button.");
      return;
    }

    navigator.mediaDevices
      .getUserMedia({ video: { facingMode: { ideal: facing } }, audio: false })
      .then((stream) => {
        if (!active) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
        }
      })
      .catch(() => {
        if (active) {
          setCamErr("Camera access was blocked or no camera was detected. Please allow camera permission in browser settings or use Gallery.");
        }
      });

    return () => {
      active = false;
      streamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, [facing]);

  const snap = () => {
    const v = videoRef.current;
    if (!v || !v.videoWidth) return;
    const canvas = document.createElement("canvas");
    canvas.width = v.videoWidth;
    canvas.height = v.videoHeight;
    canvas.getContext("2d").drawImage(v, 0, 0);
    canvas.toBlob(
      (blob) => {
        if (!blob) return;
        const file = new File([blob], `camera-${Date.now()}.jpg`, { type: "image/jpeg" });
        streamRef.current?.getTracks().forEach((t) => t.stop());
        onCapture(file);
      },
      "image/jpeg",
      0.88
    );
  };

  return (
    <div className="overlay open" onClick={onClose} style={{ zIndex: 9999 }} role="dialog" aria-modal="true">
      <div className="sheet" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 460, padding: 18 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
          <strong style={{ fontSize: 15.5 }}>Capture: {title}</strong>
          <button type="button" className="sheet-close" style={{ position: "static" }} onClick={onClose} aria-label="Close camera">
            <CloseIcon size={16} />
          </button>
        </div>

        {camErr ? (
          <div className="notice">{camErr}</div>
        ) : (
          <>
            <div style={{ position: "relative", borderRadius: 12, overflow: "hidden", background: "#000" }}>
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                style={{ width: "100%", display: "block", maxHeight: 360, objectFit: "cover" }}
              />
            </div>
            <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setFacing((f) => (f === "environment" ? "user" : "environment"))}
              >
                Flip Camera
              </button>
              <button type="button" className="btn btn-emerald" style={{ flex: 1 }} onClick={snap}>
                <CameraIcon size={16} /> Click Photo
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function PhotoSlot({ label, caption, Guide, file, onPick, onClear }) {
  const galRef = useRef(null);
  const [openCam, setOpenCam] = useState(false);

  return (
    <div className="guide-upload-wrap">
      <div className="upload-zone mini-upload guide-upload" aria-label={`${label} — take photo or upload`}>
        <input ref={galRef} type="file" accept="image/*" onChange={onPick} style={{ display: "none" }} />

        {file ? (
          <>
            <img
              src={URL.createObjectURL(file)}
              alt={`${label} preview`}
              onClick={() => galRef.current?.click()}
              style={{ cursor: "pointer" }}
            />
            <div style={{ fontSize: 11 }}><strong>{label}</strong> — tap button below to change</div>
          </>
        ) : (
          <div
            onClick={() => setOpenCam(true)}
            style={{ cursor: "pointer", width: "100%", display: "flex", flexDirection: "column", alignItems: "center" }}
          >
            <Guide />
            <div className="guide-caption">{caption}</div>
            <div className="guide-label">{label}</div>
          </div>
        )}

        {file && (
          <button
            type="button"
            className="slot-clear"
            onClick={(e) => {
              e.stopPropagation();
              onClear();
            }}
            aria-label={`Remove ${label} photo`}
          >
            <CloseIcon size={13} />
          </button>
        )}
      </div>

      <div style={{ display: "flex", gap: 6, marginTop: 6 }}>
        <button
          type="button"
          className="btn btn-emerald btn-sm"
          style={{ flex: 1, padding: "6px 8px", fontSize: 11.5, display: "flex", alignItems: "center", justifyContent: "center", gap: 4 }}
          onClick={() => setOpenCam(true)}
        >
          <CameraIcon size={13} /> Camera
        </button>
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          style={{ flex: 1, padding: "6px 8px", fontSize: 11.5 }}
          onClick={() => galRef.current?.click()}
        >
          Gallery
        </button>
      </div>

      {openCam && (
        <LiveCameraModal
          title={label}
          onClose={() => setOpenCam(false)}
          onCapture={(capturedFile) => {
            onPick({ target: { files: [capturedFile] } });
            setOpenCam(false);
          }}
        />
      )}
    </div>
  );
}

function ListingRow({ req, onOpen }) {
  const thumb = req.photo_front;
  return (
    <button
      type="button"
      className="listing-row"
      onClick={() => onOpen(req)}
      aria-label={`View listing details for ${req.title}`}
    >
      {thumb ? (
        <img src={thumb} alt="" className="listing-thumb" loading="lazy" />
      ) : (
        <span className="listing-thumb listing-thumb-initial">
          {(req.title || "B").charAt(0).toUpperCase()}
        </span>
      )}
      <span className="listing-main">
        <span className="listing-row-title">{req.title}</span>
        <span className="listing-row-meta">
          {req.author} · {req.condition_grade} · {req.payout_mode === "wallet" ? "Wallet Buyback" : "Cash/UPI"}
        </span>
      </span>
      <span className="listing-right">
        <span className="listing-payout">{req.payout ? inr(req.payout) : "—"}</span>
        <StatusBadge status={req.status} />
      </span>
    </button>
  );
}

const STATUS_HINT = {
  "Pending Review": "Our team is checking your photos and MRP — usually within 24 hours.",
  "On Hold - Action Needed": "We need a small clarification from you before this can be approved.",
  "Counter-Offer Received": "Our team proposed a different payout — accept or decline below.",
  "Approved - Ready for Pickup": "Listed live on ReShift! We will contact you for pickup as soon as an order arrives.",
  "Approved - Wallet Credited": "Wallet credited! Use it on your next order and keep this book ready for pickup.",
  "Picked Up & Credited": "Pickup completed and payout settled.",
  "Rejected": "This submission was declined — see the reason below.",
};

function ListingModal({ req, onClose, onRefresh }) {
  const { pushToast } = useApp();
  const [busy, setBusy] = useState(false);

  const respond = async (accept) => {
    setBusy(true);
    const { error } = await supabase.rpc("respond_to_counter_offer", {
      p_request_id: req.id,
      p_accept: accept,
    });
    setBusy(false);
    if (error) {
      pushToast(error.message, "error");
      return;
    }
    pushToast(accept ? "Offer accepted — listing approved" : "Offer declined", "success");
    onRefresh();
    onClose();
  };

  const photos = [
    { label: "Front Cover", src: req.photo_front },
    { label: "Back Cover", src: req.photo_back },
    { label: "Side / Edges", src: req.photo_side },
  ].filter((p) => p.src);

  const isWallet = req.payout_mode === "wallet" || req.is_buyback;

  return (
    <div
      className="overlay open"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={`Listing ${req.title}`}
    >
      <div className="sheet" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-handle" />
        <button className="sheet-close" onClick={onClose} aria-label="Close listing details">
          <CloseIcon size={17} />
        </button>
        <div className="auth-body">
          <div className="eyebrow">Listing Details</div>
          <h2 className="auth-title" style={{ fontSize: 21 }}>{req.title}</h2>
          <div className="muted" style={{ fontSize: 13, marginTop: -4 }}>
            {req.author} · {req.language}
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 12 }}>
            <StatusBadge status={req.status} />
            {isWallet && <span className="chip emerald" style={{ fontSize: 11 }}>ReShift Buyback</span>}
          </div>
          <p className="muted" style={{ fontSize: 12.5, marginTop: 8 }}>
            {STATUS_HINT[req.status] || ""}
          </p>

          {photos.length > 0 && (
            <div className="photo-strip" style={{ marginTop: 6 }}>
              {photos.map((p, i) => (
                <a key={i} href={p.src} target="_blank" rel="noopener noreferrer" className="photo-thumb">
                  <img src={p.src} alt={p.label} loading="lazy" />
                  <span className="photo-tag">{p.label}</span>
                </a>
              ))}
            </div>
          )}

          <div className="cart-summary" style={{ marginTop: 12 }}>
            <div className="cart-line">
              <span>Seller MRP</span>
              <span>{req.mrp_not_printed ? "Not printed" : inr(req.printed_mrp)}</span>
            </div>
            <div className="cart-line">
              <span>Condition</span>
              <span>{req.condition_grade}</span>
            </div>
            <div className="cart-line">
              <span>Payout Method</span>
              <span>{isWallet ? "ReShift Wallet Credit" : "Hand-to-Hand Cash / UPI"}</span>
            </div>
            <div className="cart-line grand">
              <span>Your Payout</span>
              <span>{req.payout ? inr(req.payout) : "—"}</span>
            </div>
          </div>

          {req.status === "On Hold - Action Needed" && req.admin_note && (
            <div className="notice mt-8">{req.admin_note}</div>
          )}

          {req.status === "Rejected" && req.offer_reason && (
            <div className="notice mt-8">{req.offer_reason}</div>
          )}

          {req.status === "Counter-Offer Received" && (
            <div className="offer-box mt-8">
              <div className="offer-amount">
                New offer: <strong>{inr(req.counter_offer)}</strong>
              </div>
              {req.offer_reason && <div className="offer-reason">{req.offer_reason}</div>}
              <div className="offer-actions">
                <button className="btn btn-emerald btn-sm" disabled={busy} onClick={() => respond(true)}>
                  Accept Offer — {inr(req.counter_offer)}
                </button>
                <button className="btn btn-ghost btn-sm" disabled={busy} onClick={() => respond(false)}>
                  Decline
                </button>
              </div>
            </div>
          )}

          {req.status === "Approved - Wallet Credited" && (
            <div className="offer-box approved mt-8">
              <div style={{ fontSize: 12.5 }}>
                <strong>{inr(req.payout)}</strong> has been credited to your <strong>ReShift Wallet</strong>! Keep the book ready for pickup.
              </div>
            </div>
          )}

          {req.status === "Approved - Ready for Pickup" && (
            <div className="offer-box approved mt-8">
              <div style={{ fontSize: 12.5 }}>
                {isWallet ? (
                  <>Approved at <strong>{inr(req.payout)}</strong>. This credit lands in your <strong>ReShift Wallet</strong> upon pickup.</>
                ) : (
                  <>Approved at <strong>{inr(req.payout)}</strong>. You will receive <strong>{inr(req.payout)} via Cash / UPI hand-to-hand</strong> when our team picks up the book.</>
                )}
              </div>
            </div>
          )}

          {req.status === "Picked Up & Credited" && req.payout && (
            <div className="offer-box credited mt-8">
              <CheckIcon size={15} />
              <span>
                {isWallet
                  ? `${inr(req.payout)} credited to your ReShift Wallet for "${req.title}".`
                  : `${inr(req.payout)} paid via Cash / UPI at pickup for "${req.title}".`}
              </span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default function SellFlow({ demoRequests = null }) {
  const { session, profile, pushToast } = useApp();
  const params = useSearchParams();

  const [form, setForm] = useState({
    title: "",
    author: "",
    language: "English",
    condition_grade: "Mint",
    printed_mrp: "",
    mrp_not_printed: false,
    notes: "",
  });
  const [buybackMeta, setBuybackMeta] = useState(null);
  const [autoCats, setAutoCats] = useState([]);
  const [manualEntry, setManualEntry] = useState(false);

  const [suggestions, setSuggestions] = useState([]);
  const [searching, setSearching] = useState(false);
  const [showSuggest, setShowSuggest] = useState(false);
  const debounceRef = useRef(null);
  const searchReqRef = useRef(0);
  const titleWrapRef = useRef(null);
  const justPickedRef = useRef(false);

  const [photos, setPhotos] = useState({ front: null, back: null, side: null });
  const [tab, setTab] = useState("sell");
  const [detailReq, setDetailReq] = useState(null);
  const [useSavedAddr, setUseSavedAddr] = useState(true);
  const [saveDefaultAddr, setSaveDefaultAddr] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [address, setAddress] = useState(null);
  const [addrForm, setAddrForm] = useState(EMPTY_ADDR);
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [requests, setRequests] = useState(null);

  useEffect(() => {
    const t = params.get("title");
    if (!t) return;
    const isBb = params.get("buyback") === "1";
    const prevCond = params.get("prev_cond") || "Good";
    setForm((f) => ({
      ...f,
      title: t,
      author: params.get("author") || "",
      language: LANGUAGES.includes(params.get("language")) ? params.get("language") : "English",
      printed_mrp: params.get("mrp") || "",
      condition_grade: isBb ? prevCond : "Mint",
    }));
    if (isBb) {
      setBuybackMeta({
        book_code: params.get("book_code") || "",
        prev_cond: prevCond,
        selling_price: Number(params.get("credit") || 0) / 0.17,
      });
    }
    setManualEntry(true);
  }, [params]);

  useEffect(() => {
    if (!session) return;
    supabase
      .from("addresses")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(1)
      .then(({ data }) => {
        const a = data?.[0] || null;
        setAddress(a);
        setUseSavedAddr(true);
        setSaveDefaultAddr(!a);
      });

    if (demoRequests) {
      setRequests(demoRequests);
      return;
    }
    supabase
      .from("sell_requests")
      .select("*")
      .order("created_at", { ascending: false })
      .then(({ data }) => setRequests(data || []));
  }, [session, demoRequests]);

  useEffect(() => {
    const q = form.title.trim();
    if (justPickedRef.current) {
      justPickedRef.current = false;
      return;
    }
    if (manualEntry || q.length < 3) {
      setSuggestions([]);
      setShowSuggest(false);
      setSearching(false);
      return;
    }
    setShowSuggest(true);
    setSearching(true);
    clearTimeout(debounceRef.current);
    const reqId = ++searchReqRef.current;
    debounceRef.current = setTimeout(async () => {
      const settle = (list) => {
        if (searchReqRef.current !== reqId) return;
        setSuggestions(list);
        setSearching(false);
      };
      try {
        let list = [];
        try {
          list = await searchOpenLibrary(q);
        } catch {
          list = [];
        }
        if (list.length < 2) {
          const code = GOOGLE_LANG_CODE[form.language] || "en";
          let g = [];
          try {
            g = await searchGoogleBooks(q, `&langRestrict=${code}`);
          } catch {
            g = [];
          }
          if (g.length < 2) {
            try {
              g = await searchGoogleBooks(q, "");
            } catch {
              g = [];
            }
          }
          const seen = new Set(list.map((i) => `${i.title}|${i.author}`.toLowerCase()));
          list = [...list, ...g.filter((i) => !seen.has(`${i.title}|${i.author}`.toLowerCase()))];
        }
        settle(list.slice(0, 6));
      } catch {
        settle([]);
      }
    }, 350);
    return () => {
      clearTimeout(debounceRef.current);
      searchReqRef.current++;
    };
  }, [form.title, form.language, manualEntry]);

  useEffect(() => {
    const onDoc = (e) => {
      if (titleWrapRef.current && !titleWrapRef.current.contains(e.target)) {
        setShowSuggest(false);
      }
    };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, []);

  const fetchJsonLimited = async (url, ms) => {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), ms);
    try {
      const res = await fetch(url, { signal: ctl.signal });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.json();
    } finally {
      clearTimeout(timer);
    }
  };

  const searchOpenLibrary = async (q) => {
    const fields = "key,title,author_name,cover_i,cover_edition_key,subject";
    const json = await fetchJsonLimited(
      `https://openlibrary.org/search.json?q=${encodeURIComponent(q)}&limit=6&fields=${fields}`,
      3000
    );
    return (json.docs || [])
      .filter((d) => d.title)
      .map((d) => ({
        id: d.key,
        title: d.title,
        author: (d.author_name || []).join(", ") || "",
        thumb: d.cover_i
          ? `https://covers.openlibrary.org/b/id/${d.cover_i}-M.jpg`
          : d.cover_edition_key
            ? `https://covers.openlibrary.org/b/olid/${d.cover_edition_key}-M.jpg`
            : "",
        cats: (d.subject || []).slice(0, 10),
        mrp: null,
      }));
  };

  const searchGoogleBooks = async (q, extra) => {
    const json = await fetchJsonLimited(
      `https://www.googleapis.com/books/v1/volumes?q=${encodeURIComponent(q)}${extra}&maxResults=6`,
      4000
    );
    return (json.items || [])
      .filter((i) => i.volumeInfo?.title)
      .map((i) => ({
        id: i.id,
        title: i.volumeInfo.title,
        author: (i.volumeInfo.authors || []).join(", ") || "",
        thumb:
          (i.volumeInfo.imageLinks?.smallThumbnail ||
            i.volumeInfo.imageLinks?.thumbnail ||
            "")
            .replace("http://", "https://"),
        cats: i.volumeInfo.categories || [],
        mrp:
          i.saleInfo?.listPrice?.currencyCode === "INR"
            ? Math.round(i.saleInfo.listPrice.amount)
            : null,
      }));
  };

  const pickSuggestion = (s) => {
    justPickedRef.current = true;
    const cats = mapGoogleCategories(s.cats, s.title);
    setForm((f) => ({
      ...f,
      title: s.title,
      author: s.author || f.author,
      printed_mrp: s.mrp && !f.mrp_not_printed ? String(s.mrp) : f.printed_mrp,
    }));
    setAutoCats(cats);
    setSuggestions([]);
    setShowSuggest(false);
    setManualEntry(false);
    pushToast(`Auto-detected: ${cats.join(", ")}`, "success");
  };

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const setAddr = (k) => (e) => setAddrForm((a) => ({ ...a, [k]: e.target.value }));

  const effectiveCond =
    buybackMeta?.prev_cond && COND_RANK[form.condition_grade] > COND_RANK[buybackMeta.prev_cond]
      ? buybackMeta.prev_cond
      : form.condition_grade;

  const payout = buybackMeta
    ? calcBuybackCredit(Number(params.get("credit") || 0) / 0.17 || Number(form.printed_mrp) * 0.55, effectiveCond)
    : form.mrp_not_printed
      ? null
      : calcPayout(form.printed_mrp, effectiveCond);

  const tier = SELL_TIERS.find((t) => t.id === effectiveCond) || SELL_TIERS[0];

  const pickPhoto = (key) => (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type || !file.type.startsWith("image/")) return;
    setPhotos((p) => ({ ...p, [key]: file }));
  };

  const validate = () => {
    const errs = {};
    if (!form.title.trim()) errs.title = "Book title is required";
    if (!form.author.trim()) errs.author = "Author name is required";
    if (!form.mrp_not_printed && (!form.printed_mrp || Number(form.printed_mrp) <= 0))
      errs.printed_mrp = "Enter the printed MRP in rupees";
    if (!photos.front || !photos.back || !photos.side)
      errs.photos = "All 3 photos are required — front cover, back cover, and side/page edges";
    if (!confirmed)
      errs.checks = "Please tick the condition confirmation before submitting";
    if (!address || !useSavedAddr) {
      if (!addrForm.house.trim()) errs.house = "House / Flat / Shop No. is required";
      if (!PINCODE_RE.test(addrForm.pincode.trim()))
        errs.pincode = "Enter a valid 6-digit pincode";
    }
    setErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const uploadPhoto = async (file, slot) => {
    const ext = file.name.split(".").pop().toLowerCase();
    const path = `${session.user.id}/${Date.now()}-${slot}.${ext}`;
    const { error } = await supabase.storage
      .from("sell-submissions")
      .upload(path, file, { contentType: file.type, upsert: false });
    if (error) throw error;
    const { data } = supabase.storage.from("sell-submissions").getPublicUrl(path);
    return data.publicUrl;
  };

  const detectBuybackFromOrders = async (titleTrimmed) => {
    if (buybackMeta) {
      return {
        isBuyback: true,
        prevCode: buybackMeta.book_code || null,
        prevCond: buybackMeta.prev_cond || null,
        sellingPrice: Number(params.get("credit") || 0) / 0.17,
      };
    }
    const cleanTitle = titleTrimmed.toLowerCase();
    const { data: userOrders } = await supabase
      .from("orders")
      .select("items, status")
      .eq("user_id", session.user.id)
      .eq("status", "Delivered");

    for (const ord of userOrders || []) {
      const match = (ord.items || []).find(
        (it) => (it.title || "").trim().toLowerCase() === cleanTitle
      );
      if (match) {
        return {
          isBuyback: true,
          prevCode: match.book_code || null,
          prevCond: match.condition_grade || "Good",
          sellingPrice: Number(match.selling_price || 0),
        };
      }
    }

    const mob = (profile?.mobile || "").replace(/\D/g, "").slice(-10);
    if (mob.length === 10) {
      const { data: mobProfiles } = await supabase
        .from("profiles")
        .select("id")
        .ilike("mobile", `%${mob}`);
      const ids = (mobProfiles || []).map((p) => p.id);
      if (ids.length > 0) {
        const { data: mobOrders } = await supabase
          .from("orders")
          .select("items, status")
          .in("user_id", ids)
          .eq("status", "Delivered");
        for (const ord of mobOrders || []) {
          const match = (ord.items || []).find(
            (it) => (it.title || "").trim().toLowerCase() === cleanTitle
          );
          if (match) {
            return {
              isBuyback: true,
              prevCode: match.book_code || null,
              prevCond: match.condition_grade || "Good",
              sellingPrice: Number(match.selling_price || 0),
            };
          }
        }
      }
    }

    return { isBuyback: false, prevCode: null, prevCond: null, sellingPrice: 0 };
  };

  const submit = async (e) => {
    e.preventDefault();
    if (!validate() || busy) return;
    setBusy(true);
    try {
      if (!address || !useSavedAddr) {
        if (saveDefaultAddr) {
          const { data: newAddr, error: addrErr } = await supabase
            .from("addresses")
            .insert({
              user_id: session.user.id,
              house: addrForm.house.trim(),
              apartment: addrForm.apartment.trim() || null,
              street: addrForm.street.trim() || null,
              area: addrForm.area,
              pincode: addrForm.pincode.trim(),
            })
            .select("id")
            .single();
          if (addrErr) throw addrErr;
          setAddress(newAddr);
          setUseSavedAddr(true);
        }
      }

      const bb = await detectBuybackFromOrders(form.title.trim());

      const finalCond =
        bb.isBuyback && bb.prevCond && COND_RANK[form.condition_grade] > COND_RANK[bb.prevCond]
          ? bb.prevCond
          : form.condition_grade;

      const finalPayout = bb.isBuyback
        ? calcBuybackCredit(bb.sellingPrice || Number(form.printed_mrp) * 0.55, finalCond)
        : form.mrp_not_printed
          ? null
          : calcPayout(form.printed_mrp, finalCond);

      const [frontUrl, backUrl, sideUrl] = await Promise.all([
        uploadPhoto(photos.front, "front"),
        uploadPhoto(photos.back, "back"),
        uploadPhoto(photos.side, "side"),
      ]);

      const cats = autoCats.length ? autoCats : ["Self-Help"];

      const { error } = await supabase.from("sell_requests").insert({
        user_id: session.user.id,
        title: form.title.trim(),
        author: form.author.trim(),
        category: cats[0],
        categories: cats,
        language: form.language,
        condition_grade: finalCond,
        printed_mrp: form.mrp_not_printed ? null : Number(form.printed_mrp),
        mrp_not_printed: form.mrp_not_printed,
        payout: finalPayout,
        notes: form.notes.trim() || null,
        photo_front: frontUrl,
        photo_back: backUrl,
        photo_side: sideUrl,
        status: "Pending Review",
        is_buyback: bb.isBuyback,
        previous_book_code: bb.prevCode,
        previous_condition: bb.prevCond,
        payout_mode: bb.isBuyback ? "wallet" : "cash",
      });
      if (error) throw error;

      pushToast("Submitted for review — our team will respond within 24 hours", "success");
      setForm({
        title: "", author: "", language: form.language, condition_grade: "Mint",
        printed_mrp: "", mrp_not_printed: false, notes: "",
      });
      setBuybackMeta(null);
      setAutoCats([]);
      setManualEntry(false);
      setPhotos({ front: null, back: null, side: null });
      setConfirmed(false);
      setDone(true);
      if (!demoRequests) {
        const { data } = await supabase
          .from("sell_requests")
          .select("*")
          .order("created_at", { ascending: false });
        setRequests(data || []);
      }
    } catch (err) {
      pushToast(err.message || "Submission failed", "error");
    } finally {
      setBusy(false);
    }
  };

  const refreshRequests = () => {
    if (demoRequests) {
      setRequests(demoRequests);
      return;
    }
    supabase
      .from("sell_requests")
      .select("*")
      .order("created_at", { ascending: false })
      .then(({ data }) => setRequests(data || []));
  };

  return (
    <>
      {done && (
        <div className="panel center fade-in mb-14">
          <div className="empty" style={{ padding: "16px 0" }}>
            <div className="empty-icon" style={{ background: "var(--emerald-soft)", color: "var(--emerald-deep)" }}>
              <CheckIcon size={26} />
            </div>
            <div className="empty-title">Book submitted for review</div>
            <p>Track its live status in the My Listings tab. Our team responds within 24 hours.</p>
            <button className="btn btn-ghost btn-sm mt-8" onClick={() => { setDone(false); setTab("sell"); }}>
              Submit Another Book
            </button>
          </div>
        </div>
      )}

      <div className="sell-tabs" role="tablist" aria-label="Sell sections">
        <button
          role="tab"
          aria-selected={tab === "sell"}
          className={`sell-tab ${tab === "sell" ? "active" : ""}`}
          onClick={() => setTab("sell")}
        >
          Sell a Book
        </button>
        <button
          role="tab"
          aria-selected={tab === "listings"}
          className={`sell-tab ${tab === "listings" ? "active" : ""}`}
          onClick={() => setTab("listings")}
        >
          My Listings
          {requests?.length > 0 && <span className="tab-badge">{requests.length}</span>}
        </button>
      </div>

      {tab === "sell" && (
      <form className="panel" onSubmit={submit} noValidate>
        <h3 className="panel-title"><SellIcon size={16} /> Book Details</h3>

        {buybackMeta && (
          <div className="notice buyback-notice mb-14" style={{ background: "var(--emerald-soft)", borderColor: "var(--emerald)" }}>
            <span>
              <strong>ReShift Buyback ({buybackMeta.book_code}):</strong> Returning a book bought from ReShift earns instant <strong>ReShift Wallet Credit</strong> (15%–20% based on condition) for your next order.
            </span>
          </div>
        )}

        <div className="field">
          <label>Book Language</label>
          <div className="lang-cards">
            {LANGUAGES.map((l) => (
              <button
                type="button"
                key={l}
                className={`lang-card ${form.language === l ? "active" : ""}`}
                onClick={() => setForm((f) => ({ ...f, language: l }))}
              >
                <span className="lang-name">{l}</span>
                <span className="lang-native">
                  {l === "Hindi" ? "हिन्दी" : l === "Gujarati" ? "ગુજરાતી" : "English"}
                </span>
              </button>
            ))}
          </div>
        </div>

        <div className="field" ref={titleWrapRef} style={{ position: "relative" }}>
          <label htmlFor="sf-title">Book Title</label>
          <input
            id="sf-title"
            value={form.title}
            onChange={set("title")}
            onFocus={() => form.title.trim().length >= 3 && setShowSuggest(true)}
            placeholder={`Start typing — e.g. ${form.language === "Gujarati" ? "સંપૂર્ણ ગીતા" : form.language === "Hindi" ? "डर तुम्हें रोकता है" : "Atomic Habits"}`}
            autoComplete="off"
            className={errors.title ? "err" : ""}
          />
          {searching && showSuggest && (
            <div className="suggest-box">
              <div className="suggest-note">Looking up titles…</div>
            </div>
          )}
          {!searching && showSuggest && suggestions.length > 0 && (
            <div className="suggest-box fade-in">
              {suggestions.map((s) => (
                <button type="button" key={s.id} className="suggest-item" onClick={() => pickSuggestion(s)}>
                  {s.thumb ? (
                    <img src={s.thumb} alt="" className="suggest-thumb" />
                  ) : (
                    <span className="suggest-thumb suggest-thumb-empty"><SellIcon size={16} /></span>
                  )}
                  <span className="suggest-text">
                    <span className="suggest-title">{s.title}</span>
                    {s.author && <span className="suggest-author">{s.author}</span>}
                  </span>
                </button>
              ))}
            </div>
          )}
          {!manualEntry && form.title.trim().length >= 3 && (
            <button type="button" className="manual-link" onClick={() => setManualEntry(true)}>
              Book not listed? Enter title &amp; author manually
            </button>
          )}
          {manualEntry && (
            <button type="button" className="manual-link" onClick={() => setManualEntry(false)}>
              Search book titles again
            </button>
          )}
          {errors.title && <div className="err-msg">{errors.title}</div>}
        </div>

        <div className="field">
          <label htmlFor="sf-author">Author</label>
          <input id="sf-author" value={form.author} onChange={set("author")}
            placeholder="Auto-filled — edit only if needed" className={errors.author ? "err" : ""} />
          {errors.author && <div className="err-msg">{errors.author}</div>}
        </div>

        {autoCats.length > 0 && (
          <div className="autocat-strip fade-in">
            <CheckIcon size={14} />
            <span>
              Category auto-detected: <strong>{autoCats.join(", ")}</strong>
              <span className="muted"> — our team verifies it before the book goes live.</span>
            </span>
          </div>
        )}

        <div className="field">
          <label>Book Condition {buybackMeta?.prev_cond ? `(Max allowed: ${buybackMeta.prev_cond})` : ""}</label>
          <div className="tier-cards cond-cards">
            {SELL_TIERS.map((t) => {
              const locked = buybackMeta?.prev_cond && COND_RANK[t.id] > COND_RANK[buybackMeta.prev_cond];
              const pay = buybackMeta
                ? calcBuybackCredit(Number(params.get("credit") || 0) / 0.17 || Number(form.printed_mrp) * 0.55, t.id)
                : form.mrp_not_printed
                  ? null
                  : calcPayout(form.printed_mrp, t.id);
              const pctLabel = buybackMeta ? (t.id === "Mint" ? "20%" : t.id === "Good" ? "17%" : "15%") : `${t.pct}%`;
              return (
                <button
                  type="button"
                  key={t.id}
                  disabled={locked}
                  style={locked ? { opacity: 0.45, cursor: "not-allowed" } : undefined}
                  className={`tier-card cond-card ${effectiveCond === t.id ? "active" : ""}`}
                  onClick={() => setForm((f) => ({ ...f, condition_grade: t.id }))}
                >
                  <div className="tier-name">{t.label}</div>
                  <div className="tier-desc">{locked ? `Bought as ${buybackMeta.prev_cond}` : t.desc}</div>
                  <div className="tier-pay">
                    {pay > 0 ? `You get ${inr(pay)}` : `${pctLabel} ${buybackMeta ? "Wallet Credit" : "of MRP"}`}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        <div className="field">
          <label htmlFor="sf-mrp">Printed MRP (₹)</label>
          <input
            id="sf-mrp"
            value={form.mrp_not_printed ? "" : form.printed_mrp}
            onChange={set("printed_mrp")}
            inputMode="numeric"
            placeholder="On the back cover, e.g. 499"
            disabled={form.mrp_not_printed}
            className={errors.printed_mrp ? "err" : ""}
          />
          <div className="hint">Copied from the back cover. The payout updates live as you type.</div>
          {errors.printed_mrp && <div className="err-msg">{errors.printed_mrp}</div>}
          <label className="check-row" style={{ marginTop: 8 }}>
            <input
              type="checkbox"
              checked={form.mrp_not_printed}
              onChange={(e) => setForm((f) => ({ ...f, mrp_not_printed: e.target.checked }))}
            />
            <span>MRP is not printed on this book</span>
          </label>
          {form.mrp_not_printed && (
            <div className="notice mt-8">
              No problem! Our team will check the current market price and send you a fair
              offer within 24 hours.
            </div>
          )}
        </div>

        <div className="calc-box">
          <div className="calc-label">
            Instant Payout Estimate · {tier.label}
            {form.mrp_not_printed && !buybackMeta && " · finalised after review"}
          </div>
          <div className="calc-amount">
            {form.mrp_not_printed && !buybackMeta ? "Offer in 24 hrs" : payout ? inr(payout) : "₹—"}
          </div>
          {payout > 0 && (
            <div className="calc-sub">
              {buybackMeta
                ? `${inr(payout)} credited to your ReShift Wallet on pickup`
                : `${inr(payout)} paid via Cash / UPI hand-to-hand at pickup`}
            </div>
          )}
        </div>

        <div className="field">
          <label>Inspection Photos (all 3 required)</label>
          <div className="notice" style={{ marginBottom: 10 }}>
            <SearchIcon size={14} /> Follow the sample guide inside each box — shoot straight
            from above, flat surface, good light.
          </div>
          <div className="photo-grid">
            {PHOTO_SLOTS.map((s) => (
              <PhotoSlot
                key={s.key}
                label={s.label}
                caption={s.caption}
                Guide={s.Guide}
                file={photos[s.key]}
                onPick={pickPhoto(s.key)}
                onClear={() => setPhotos((p) => ({ ...p, [s.key]: null }))}
              />
            ))}
          </div>
          {errors.photos && <div className="err-msg">{errors.photos}</div>}
        </div>

        <div className="field">
          <label>Condition Declaration</label>
          <label className="check-row confirm-row">
            <input
              type="checkbox"
              checked={confirmed}
              onChange={(e) => setConfirmed(e.target.checked)}
            />
            <span>{CONFIRM_TEXT}</span>
          </label>
          {errors.checks && <div className="err-msg">{errors.checks}</div>}
        </div>

        <div className="field">
          <label htmlFor="sf-notes">Any minor wear or notes to mention? (Optional)</label>
          <textarea id="sf-notes" value={form.notes} onChange={set("notes")}
            placeholder="e.g. Light crease on the spine, first page has a name written…" />
        </div>

        <div className="field">
          <label>Pickup Address</label>
          {address ? (
            <>
              <label className={`addr-pick ${useSavedAddr ? "active" : ""}`}>
                <input
                  type="radio"
                  name="sf-addr-choice"
                  checked={useSavedAddr}
                  onChange={() => setUseSavedAddr(true)}
                />
                <span className="addr-pick-line">
                  <strong>{address.house}</strong>
                  {address.apartment ? `, ${address.apartment}` : ""}
                  {address.street ? `, ${address.street}` : ""} · {address.area}, Surat — {address.pincode}
                </span>
                <span className="chip emerald" style={{ fontSize: 10.5 }}>Saved</span>
              </label>
              <label className={`addr-pick ${!useSavedAddr ? "active" : ""}`} style={{ marginTop: 8 }}>
                <input
                  type="radio"
                  name="sf-addr-choice"
                  checked={!useSavedAddr}
                  onChange={() => setUseSavedAddr(false)}
                />
                <span className="addr-pick-line">Use a different pickup address for this request</span>
              </label>
              {!useSavedAddr && (
                <div className="fade-in" style={{ marginTop: 12 }}>
                  <div className="field">
                    <label htmlFor="sa-house">House / Flat / Shop No.</label>
                    <input id="sa-house" value={addrForm.house} onChange={setAddr("house")}
                      placeholder="e.g. B-402" className={errors.house ? "err" : ""} />
                    {errors.house && <div className="err-msg">{errors.house}</div>}
                  </div>
                  <div className="field">
                    <label htmlFor="sa-apt">Apartment / Society / Building Name</label>
                    <input id="sa-apt" value={addrForm.apartment} onChange={setAddr("apartment")}
                      placeholder="e.g. Shivalik Heights" />
                  </div>
                  <div className="field">
                    <label htmlFor="sa-street">Street / Road / Landmark</label>
                    <input id="sa-street" value={addrForm.street} onChange={setAddr("street")}
                      placeholder="e.g. Near Ram Setu Chowk" />
                  </div>
                  <div className="field-row">
                    <div className="field">
                      <label htmlFor="sa-area">Area / Locality</label>
                      <select id="sa-area" value={addrForm.area} onChange={setAddr("area")}>
                        {SURAT_AREAS.map((a) => <option key={a}>{a}</option>)}
                      </select>
                    </div>
                    <div className="field">
                      <label htmlFor="sa-pin">Pincode</label>
                      <input id="sa-pin" value={addrForm.pincode} onChange={setAddr("pincode")}
                        inputMode="numeric" maxLength={6} placeholder="6-digit pincode"
                        className={errors.pincode ? "err" : ""} />
                      {errors.pincode && <div className="err-msg">{errors.pincode}</div>}
                    </div>
                  </div>
                  <label className="check-row" style={{ marginTop: 10 }}>
                    <input
                      type="checkbox"
                      checked={saveDefaultAddr}
                      onChange={(e) => setSaveDefaultAddr(e.target.checked)}
                    />
                    <span>Save this as my default pickup address</span>
                  </label>
                </div>
              )}
            </>
          ) : (
            <>
              <div className="hint" style={{ marginBottom: 10 }}>
                Where should we pick the book up from?
              </div>
              <div className="field">
                <label htmlFor="sa-house">House / Flat / Shop No.</label>
                <input id="sa-house" value={addrForm.house} onChange={setAddr("house")}
                  placeholder="e.g. B-402" className={errors.house ? "err" : ""} />
                {errors.house && <div className="err-msg">{errors.house}</div>}
              </div>
              <div className="field">
                <label htmlFor="sa-apt">Apartment / Society / Building Name</label>
                <input id="sa-apt" value={addrForm.apartment} onChange={setAddr("apartment")}
                  placeholder="e.g. Shivalik Heights" />
              </div>
              <div className="field">
                <label htmlFor="sa-street">Street / Road / Landmark</label>
                <input id="sa-street" value={addrForm.street} onChange={setAddr("street")}
                  placeholder="e.g. Near Ram Setu Chowk" />
              </div>
              <div className="field-row">
                <div className="field">
                  <label htmlFor="sa-area">Area / Locality</label>
                  <select id="sa-area" value={addrForm.area} onChange={setAddr("area")}>
                    {SURAT_AREAS.map((a) => <option key={a}>{a}</option>)}
                  </select>
                </div>
                <div className="field">
                  <label htmlFor="sa-pin">Pincode</label>
                  <input id="sa-pin" value={addrForm.pincode} onChange={setAddr("pincode")}
                    inputMode="numeric" maxLength={6} placeholder="6-digit pincode"
                    className={errors.pincode ? "err" : ""} />
                  {errors.pincode && <div className="err-msg">{errors.pincode}</div>}
                </div>
              </div>
              <label className="check-row" style={{ marginTop: 10 }}>
                <input
                  type="checkbox"
                  checked={saveDefaultAddr}
                  onChange={(e) => setSaveDefaultAddr(e.target.checked)}
                />
                <span>Save this as my default pickup address</span>
              </label>
            </>
          )}
        </div>

        <button className="btn btn-emerald btn-block" disabled={busy}>
          {busy ? "Submitting…" : "Submit for Review"}
        </button>
        <p className="center muted" style={{ fontSize: 11.5, margin: "8px 0 0" }}>
          {buybackMeta
            ? "Wallet credit is added upon book pickup."
            : "Hand-to-hand Cash / UPI payout upon pickup."}
        </p>
      </form>
      )}

      {tab === "listings" && (
        <div className="panel fade-in">
          <h3 className="panel-title"><CameraIcon size={16} /> My Listings</h3>
          {requests === null ? (
            <div className="empty"><p>Loading your submissions…</p></div>
          ) : requests.length === 0 ? (
            <div className="empty">
              <div className="empty-icon"><SellIcon size={24} /></div>
              <div className="empty-title">No submissions yet</div>
              <p>Your submitted books and their live statuses will appear here.</p>
            </div>
          ) : (
            <div className="listing-rows">
              {requests.map((r) => (
                <ListingRow key={r.id} req={r} onOpen={setDetailReq} />
              ))}
            </div>
          )}
        </div>
      )}

      {detailReq && (
        <ListingModal
          req={detailReq}
          onClose={() => setDetailReq(null)}
          onRefresh={refreshRequests}
        />
      )}
    </>
  );
}
