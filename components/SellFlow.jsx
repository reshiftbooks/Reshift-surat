"use client";

import { useState, useEffect, useCallback } from "react";
import { supabase } from "@/lib/supabase";
import { useApp } from "@/lib/AppContext";
import { BOOK_CATEGORIES, BOOK_CONDITIONS, inr } from "@/lib/constants";
import { CheckIcon, CloseIcon } from "./Icons";

export default function SellFlow() {
  const { session, profile, setAuthModal, pushToast } = useApp();

  const [tab, setTab] = useState("sell"); // "sell" | "listings"
  const [title, setTitle] = useState("");
  const [author, setAuthor] = useState("");
  const [category, setCategory] = useState(BOOK_CATEGORIES[0] || "Self-Help");
  const [condition, setCondition] = useState(BOOK_CONDITIONS[0] || "Like New");
  const [mrp, setMrp] = useState("");
  const [expectedPrice, setExpectedPrice] = useState("");
  const [pickupArea, setPickupArea] = useState("");
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const [myListings, setMyListings] = useState([]);
  const [loadingListings, setLoadingListings] = useState(false);

  // Delist / Price Revision Request state
  const [reqModalBook, setReqModalBook] = useState(null);
  const [reqType, setReqType] = useState("price_revision"); // "price_revision" | "delist"
  const [reqReason, setReqReason] = useState("");
  const [reqTargetPrice, setReqTargetPrice] = useState("");
  const [reqBusy, setReqBusy] = useState(false);

  const loadMyListings = useCallback(async () => {
    if (!session?.user?.id) {
      setMyListings([]);
      return;
    }
    setLoadingListings(true);
    try {
      const { data: booksData } = await supabase
        .from("books")
        .select("*")
        .eq("seller_id", session.user.id)
        .order("created_at", { ascending: false });

      const { data: reqData } = await supabase
        .from("sell_requests")
        .select("*")
        .eq("user_id", session.user.id)
        .order("created_at", { ascending: false });

      const requestsByBook = {};
      (reqData || []).forEach((r) => {
        if (r.book_id && !requestsByBook[r.book_id]) {
          requestsByBook[r.book_id] = r;
        }
      });

      const merged = (booksData || []).map((b) => ({
        ...b,
        latestRequest: requestsByBook[b.id] || null,
      }));
      setMyListings(merged);
    } finally {
      setLoadingListings(false);
    }
  }, [session?.user?.id]);

  useEffect(() => {
    loadMyListings();
  }, [loadMyListings]);

  const handleCreateListing = async (e) => {
    e.preventDefault();
    if (!session?.user?.id) {
      setAuthModal("login");
      return;
    }
    if (!title.trim() || !author.trim()) {
      pushToast("Please enter book title and author.", "error");
      return;
    }

    setSubmitting(true);
    try {
      const numericMrp = Number(mrp) || 0;
      const numericExpected = Number(expectedPrice) || 0;

      const { error } = await supabase.from("sell_requests").insert({
        user_id: session.user.id,
        seller_name: profile?.full_name || session.user.email,
        seller_mobile: profile?.mobile || "",
        title: title.trim(),
        author: author.trim(),
        category,
        condition, // Unlocked: user can pick any condition; verified during review
        mrp: numericMrp > 0 ? numericMrp : null,
        expected_price: numericExpected > 0 ? numericExpected : null,
        pickup_area: pickupArea.trim() || profile?.area || "Surat",
        notes: notes.trim() || null,
        status: "Pending",
      });

      if (error) {
        pushToast(error.message, "error");
        return;
      }

      setTitle("");
      setAuthor("");
      setMrp("");
      setExpectedPrice("");
      setPickupArea("");
      setNotes("");
      pushToast(
        "Book submitted! Once approved & live, we'll schedule pickup when an order arrives.",
        "success"
      );
      setTab("listings");
      await loadMyListings();
    } finally {
      setSubmitting(false);
    }
  };

  const openActionModal = (book) => {
    setReqModalBook(book);
    setReqType("price_revision");
    setReqReason("");
    setReqTargetPrice(book.selling_price ? String(book.selling_price) : "");
  };

  const submitListingActionRequest = async (e) => {
    e.preventDefault();
    if (!reqModalBook || !session?.user?.id || reqBusy) return;

    if (!reqReason.trim()) {
      pushToast("Please mention a reason for your request.", "error");
      return;
    }

    if (reqType === "price_revision") {
      const target = Number(reqTargetPrice);
      if (!target || target <= 0) {
        pushToast("Please enter a valid expected price.", "error");
        return;
      }
    }

    setReqBusy(true);
    try {
      const requestNote =
        reqType === "delist"
          ? `[DELIST REQUEST] ${reqReason.trim()}`
          : `[PRICE REVISION REQUEST -> ₹${Number(reqTargetPrice)}] ${reqReason.trim()}`;

      const { error } = await supabase.from("sell_requests").insert({
        user_id: session.user.id,
        book_id: reqModalBook.id,
        seller_name: profile?.full_name || session.user.email,
        seller_mobile: profile?.mobile || "",
        title: reqModalBook.title,
        author: reqModalBook.author,
        category: reqModalBook.category || "Self-Help",
        condition: reqModalBook.condition || "Good",
        expected_price:
          reqType === "price_revision"
            ? Number(reqTargetPrice)
            : Number(reqModalBook.selling_price || 0) || null,
        notes: requestNote,
        status: "Pending",
      });

      if (error) {
        pushToast(error.message, "error");
        return;
      }

      pushToast(
        reqType === "delist"
          ? "Delist request sent for review."
          : "Price revision request sent for review.",
        "success"
      );
      setReqModalBook(null);
      await loadMyListings();
    } finally {
      setReqBusy(false);
    }
  };

  return (
    <div className="wrap" style={{ paddingTop: 20, paddingBottom: 48 }}>
      <div style={{ display: "flex", gap: 8, marginBottom: 16, flexWrap: "wrap" }}>
        <button
          type="button"
          className={`btn btn-sm ${tab === "sell" ? "btn-emerald" : "btn-ghost"}`}
          onClick={() => setTab("sell")}
        >
          List a Book
        </button>
        <button
          type="button"
          className={`btn btn-sm ${tab === "listings" ? "btn-emerald" : "btn-ghost"}`}
          onClick={() => {
            setTab("listings");
            loadMyListings();
          }}
        >
          My Listings ({myListings.length})
        </button>
      </div>

      {tab === "sell" ? (
        <div className="panel">
          <div className="eyebrow">ReShift Seller</div>
          <h2 style={{ marginBottom: 6 }}>List Your Book in Surat</h2>
          <p className="meta-line" style={{ marginBottom: 14 }}>
            Once approved and live, your book stays listed on ReShift—when a buyer places an order, we schedule pickup and inform you before dispatch.
          </p>

          <form onSubmit={handleCreateListing}>
            <div className="field">
              <label htmlFor="sf-title">Book Title</label>
              <input
                id="sf-title"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Atomic Habits"
                required
              />
            </div>

            <div className="field">
              <label htmlFor="sf-author">Author</label>
              <input
                id="sf-author"
                value={author}
                onChange={(e) => setAuthor(e.target.value)}
                placeholder="e.g. James Clear"
                required
              />
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
              <div className="field">
                <label htmlFor="sf-cat">Category</label>
                <select
                  id="sf-cat"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                >
                  {BOOK_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>

              <div className="field">
                <label htmlFor="sf-cond">Condition</label>
                <select
                  id="sf-cond"
                  value={condition}
                  onChange={(e) => setCondition(e.target.value)}
                >
                  {BOOK_CONDITIONS.map((cond) => (
                    <option key={cond} value={cond}>
                      {cond}
                    </option>
                  ))}
                </select>
                <div className="hint">All conditions selectable; verified during review.</div>
              </div>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
              <div className="field">
                <label htmlFor="sf-mrp">MRP (₹)</label>
                <input
                  id="sf-mrp"
                  type="number"
                  min="0"
                  value={mrp}
                  onChange={(e) => setMrp(e.target.value)}
                  placeholder="Optional"
                />
              </div>

              <div className="field">
                <label htmlFor="sf-exp">Expected Payout (₹)</label>
                <input
                  id="sf-exp"
                  type="number"
                  min="0"
                  value={expectedPrice}
                  onChange={(e) => setExpectedPrice(e.target.value)}
                  placeholder="Optional"
                />
              </div>
            </div>

            <div className="field">
              <label htmlFor="sf-area">Pickup Area (Surat)</label>
              <input
                id="sf-area"
                value={pickupArea}
                onChange={(e) => setPickupArea(e.target.value)}
                placeholder="e.g. Varachha, Kapodra, Vesu"
              />
            </div>

            <div className="field">
              <label htmlFor="sf-notes">Notes (Optional)</label>
              <input
                id="sf-notes"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Edition, highlights, or pickup timing preference"
              />
            </div>

            <button type="submit" className="btn btn-emerald btn-block" disabled={submitting}>
              <CheckIcon size={16} /> {submitting ? "Submitting…" : "Submit Book Listing"}
            </button>
          </form>
        </div>
      ) : (
        <div className="panel">
          <div className="eyebrow">Seller Catalog</div>
          <h2 style={{ marginBottom: 10 }}>My Listings</h2>

          {!session?.user?.id ? (
            <div className="empty">
              <p>Sign in to view and manage your listed books.</p>
              <button
                type="button"
                className="btn btn-emerald btn-sm"
                onClick={() => setAuthModal("login")}
              >
                Sign In
              </button>
            </div>
          ) : loadingListings ? (
            <p className="meta-line">Loading your listings…</p>
          ) : myListings.length === 0 ? (
            <div className="empty">
              <p>You haven&apos;t listed any live books yet.</p>
            </div>
          ) : (
            myListings.map((book) => {
              const isLive = book.status === "Available";
              return (
                <div className="req-card" key={book.id} style={{ marginBottom: 12 }}>
                  <div className="listing-head">
                    <div>
                      <strong style={{ fontSize: 14.5 }}>{book.title}</strong>
                      <div className="inv-author">
                        {book.author} · {book.condition} ·{" "}
                        {book.selling_price ? inr(book.selling_price) : "Price on review"}
                      </div>
                    </div>
                    <span className="sr-badge pending">{book.status}</span>
                  </div>

                  <div className="meta-line" style={{ marginTop: 8, marginBottom: 10 }}>
                    {isLive
                      ? "Live on ReShift. When a buyer orders this book, we will schedule pickup and inform you."
                      : book.status === "Sold"
                        ? "This book has been sold."
                        : "Currently archived / delisted."}
                  </div>

                  {book.latestRequest && (
                    <div className="hint" style={{ marginBottom: 10 }}>
                      Latest request status: <strong>{book.latestRequest.status}</strong>
                      {book.latestRequest.notes ? ` — ${book.latestRequest.notes}` : ""}
                    </div>
                  )}

                  {isLive && (
                    <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                      <button
                        type="button"
                        className="btn btn-sm btn-ghost"
                        onClick={() => openActionModal(book)}
                      >
                        Request Price Revision / Delist
                      </button>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}

      {reqModalBook && (
        <div
          className="overlay open"
          onClick={() => setReqModalBook(null)}
          role="dialog"
          aria-modal="true"
        >
          <div className="sheet" onClick={(e) => e.stopPropagation()}>
            <div className="sheet-handle" />
            <button
              className="sheet-close"
              onClick={() => setReqModalBook(null)}
              aria-label="Close"
            >
              <CloseIcon size={17} />
            </button>

            <div className="auth-body">
              <div className="eyebrow">Listing Request</div>
              <h2 className="auth-title" style={{ marginBottom: 6 }}>
                {reqModalBook.title}
              </h2>
              <p className="meta-line" style={{ marginBottom: 12 }}>
                Request a price revision or ask to delist this book from the live catalog.
              </p>

              <form onSubmit={submitListingActionRequest}>
                <div className="field">
                  <label htmlFor="lr-type">Action Type</label>
                  <select
                    id="lr-type"
                    value={reqType}
                    onChange={(e) => setReqType(e.target.value)}
                  >
                    <option value="price_revision">Request Price Revision</option>
                    <option value="delist">Request Delist from Catalog</option>
                  </select>
                </div>

                {reqType === "price_revision" && (
                  <div className="field">
                    <label htmlFor="lr-price">Expected Price (₹)</label>
                    <input
                      id="lr-price"
                      type="number"
                      min="1"
                      value={reqTargetPrice}
                      onChange={(e) => setReqTargetPrice(e.target.value)}
                      placeholder="Enter expected amount"
                      required
                    />
                  </div>
                )}

                <div className="field">
                  <label htmlFor="lr-reason">Reason</label>
                  <input
                    id="lr-reason"
                    value={reqReason}
                    onChange={(e) => setReqReason(e.target.value)}
                    placeholder={
                      reqType === "delist"
                        ? "e.g. Sold elsewhere or no longer available"
                        : "e.g. Want to adjust selling/payout price"
                    }
                    required
                  />
                </div>

                <button
                  type="submit"
                  className="btn btn-emerald btn-block"
                  disabled={reqBusy}
                >
                  {reqBusy ? "Sending Request…" : "Confirm & Submit Request"}
                </button>
              </form>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
