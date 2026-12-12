"use client";

import { useEffect, useState } from "react";
import { inr, discountPct, conditionLabel } from "@/lib/constants";
import { useApp } from "@/lib/AppContext";
import { CartIcon, CloseIcon, ShieldIcon, HeartIcon } from "./Icons";
import ImageZoom from "./ImageZoom";

const chipClass = (grade) =>
  grade === "Mint" ? "emerald" : grade === "Fair" ? "neutral" : "amber";

export default function BookSheet({ book, onClose }) {
  const { addToCart, cart, wishlistIds, toggleWishlist } = useApp();
  const [zoom, setZoom] = useState(null);
  const [isDark, setIsDark] = useState(false);

  useEffect(() => {
    document.body.classList.add("modal-open");
    const checkDark = () => {
      const root = document.documentElement;
      const body = document.body;
      setIsDark(
        root.getAttribute("data-theme") === "dark" ||
        body.getAttribute("data-theme") === "dark" ||
        root.classList.contains("dark") ||
        body.classList.contains("dark")
      );
    };
    checkDark();
    return () => document.body.classList.remove("modal-open");
  }, []);

  if (!book) return null;

  const pct = discountPct(book.printed_mrp, book.selling_price);
  const save = Number(book.printed_mrp) - Number(book.selling_price);
  const inCart = cart.some((b) => b.id === book.id);
  const saved = wishlistIds.has(book.id);
  const photos = (book.actual_photos || []).filter(Boolean);

  return (
    <>
      <div className="overlay open" onClick={onClose} role="dialog" aria-modal="true" aria-label={book.title}>
        <div className="sheet" onClick={(e) => e.stopPropagation()}>
          <div className="sheet-handle" />
          <button className="sheet-close" onClick={onClose} aria-label="Close">
            <CloseIcon size={17} />
          </button>

          <div className="detail-top">
            <div className="detail-cover">
              {book.cover_url && <img src={book.cover_url} alt={`${book.title} cover`} />}
            </div>
            <div className="detail-info">
              <div className="eyebrow" style={{ display: "flex", alignItems: "center", gap: 8 }}>
                {book.book_code}
                <button
                  className={`heart-btn sheet-heart ${saved ? "active" : ""}`}
                  onClick={() => toggleWishlist(book)}
                  aria-label={saved ? "Remove from wishlist" : "Save to wishlist"}
                  aria-pressed={saved}
                >
                  <HeartIcon size={16} filled={saved} />
                </button>
              </div>
              <h2 className="detail-title">{book.title}</h2>
              <div className="detail-author">by {book.author}</div>
              <div className="chips">
                <span className={`chip ${chipClass(book.condition_grade)}`}>
                  {conditionLabel(book.condition_grade)}
                </span>
                <span className="chip">{book.language || "English"}</span>
                <span className="chip">{book.category}</span>
                {book.is_bestseller && <span className="chip emerald">Bestseller</span>}
                {book.status === "Sold" && <span className="chip">Sold</span>}
              </div>
            </div>
          </div>

          <div
            className="savings-card"
            style={
              isDark
                ? {
                    background: "linear-gradient(160deg, #10241c 0%, #161b20 100%)",
                    border: "1px solid #244034",
                  }
                : undefined
            }
          >
            <div className="savings-title" style={isDark ? { color: "#34d399" } : undefined}>
              Your Savings, Itemized
            </div>
            <div className="savings-row" style={isDark ? { color: "#d1d5db" } : undefined}>
              <span>Printed MRP</span>
              <span style={{ textDecoration: "line-through", color: isDark ? "#9ca3af" : "var(--faint)" }}>
                {inr(book.printed_mrp)}
              </span>
            </div>
            <div className="savings-row" style={isDark ? { color: "#d1d5db" } : undefined}>
              <span>Pre-loved discount ({pct}%)</span>
              <span className="save-val" style={isDark ? { color: "#34d399" } : undefined}>
                − {inr(save)}
              </span>
            </div>
            <div
              className="savings-row total"
              style={isDark ? { borderTopColor: "#244034", color: "#f9fafb" } : undefined}
            >
              <span>ReShift Price</span>
              <span className="save-val" style={isDark ? { color: "#34d399" } : undefined}>
                {inr(book.selling_price)}
              </span>
            </div>
          </div>

          {photos.length > 0 && (
            <div className="notes-block">
              <h4>Actual Copy Photos</h4>
              <div className="photo-strip">
                {photos.map((src, i) => (
                  <button
                    key={i}
                    className="photo-thumb"
                    onClick={() => setZoom(i)}
                    aria-label={`View actual copy photo ${i + 1}`}
                  >
                    <img src={src} alt={`Actual copy ${i + 1}`} loading="lazy" />
                  </button>
                ))}
              </div>
              <p className="muted" style={{ fontSize: 11.5, margin: "6px 0 0" }}>
                Real photos of this exact copy — tap to zoom and inspect closely.
              </p>
            </div>
          )}

          {book.condition_notes && (
            <div className="notes-block">
              <h4>Condition Notes</h4>
              <p>{book.condition_notes}</p>
            </div>
          )}

          <div className="notes-block" style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <ShieldIcon size={16} />
            <span style={{ fontSize: 12, color: "var(--muted)" }}>
              Every copy is hand-inspected and graded. Seller identities stay private — always.
            </span>
          </div>

          <div className="detail-cta">
            {book.status === "Sold" ? (
              <>
                <button
                  className={`btn ${saved ? "btn-ghost" : "btn-emerald"} btn-block`}
                  onClick={() => toggleWishlist(book)}
                >
                  <HeartIcon size={16} filled={saved} />
                  {saved
                    ? "Saved — we'll notify you when a copy arrives"
                    : "Notify When Available"}
                </button>
                <p className="center muted" style={{ fontSize: 11.5, margin: "8px 0 0" }}>
                  We resell popular titles often — you'll be the first to know.
                </p>
              </>
            ) : (
              <button
                className="btn btn-emerald btn-block"
                disabled={inCart}
                onClick={() => addToCart(book)}
              >
                <CartIcon size={17} />
                {inCart ? "Already in Cart" : `Add to Cart — ${inr(book.selling_price)}`}
              </button>
            )}
          </div>
        </div>
      </div>

      {zoom !== null && (
        <ImageZoom
          images={photos}
          index={zoom}
          caption={`Actual copy — ${book.title}`}
          onClose={() => setZoom(null)}
        />
      )}
    </>
  );
}
