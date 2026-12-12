"use client";

import { useState } from "react";
import { useApp } from "@/lib/AppContext";
import { inr } from "@/lib/constants";
import { CloseIcon, HeartIcon, CartIcon } from "./Icons";
import BookSheet from "./BookSheet";

export default function WishlistDrawer({ open, onClose }) {
  const { wishlist, toggleWishlist, addToCart, cart } = useApp();
  const [selectedBook, setSelectedBook] = useState(null);

  if (!open) return null;

  const inCart = (id) => cart.some((c) => c.id === id);

  return (
    <>
      <div
        className="overlay open"
        onClick={onClose}
        role="dialog"
        aria-modal="true"
        aria-label="Saved books wishlist"
        style={{
          display: "flex",
          justifyContent: "flex-end",
          alignItems: "stretch",
          padding: 0,
        }}
      >
        <div
          className="wishlist-drawer"
          onClick={(e) => e.stopPropagation()}
          style={{
            width: "100%",
            maxWidth: 420,
            height: "100%",
            background: "var(--card)",
            color: "var(--ink)",
            borderLeft: "1px solid var(--line)",
            boxShadow: "-8px 0 32px rgba(0, 0, 0, 0.35)",
            display: "flex",
            flexDirection: "column",
            overflow: "hidden",
          }}
        >
          {/* Header */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              padding: "16px 18px",
              borderBottom: "1px solid var(--line)",
              background: "var(--card)",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 8, color: "var(--ink)" }}>
              <HeartIcon size={18} />
              <strong style={{ fontSize: 16 }}>Saved Books</strong>
              <span className="chip">{wishlist.length}</span>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close saved books"
              style={{
                width: 34,
                height: 34,
                borderRadius: "50%",
                border: "1px solid var(--line)",
                background: "var(--bg)",
                color: "var(--ink)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                cursor: "pointer",
              }}
            >
              <CloseIcon size={16} />
            </button>
          </div>

          {/* Body */}
          <div
            style={{
              flex: 1,
              overflowY: "auto",
              padding: "8px 18px 24px",
              background: "var(--card)",
            }}
          >
            {wishlist.length === 0 ? (
              <div className="empty" style={{ padding: "48px 16px" }}>
                <div className="empty-icon"><HeartIcon size={26} /></div>
                <div className="empty-title">No saved books yet</div>
                <p>Tap the heart on any book while browsing to keep it here for later.</p>
              </div>
            ) : (
              wishlist.map((b) => {
                const alreadyInCart = inCart(b.id);
                const sold = b.status !== "Available";
                return (
                  <div
                    key={b.id}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 12,
                      padding: "14px 0",
                      borderBottom: "1px solid var(--line-soft)",
                    }}
                  >
                    <img
                      src={b.cover_url}
                      alt={b.title}
                      onClick={() => setSelectedBook(b)}
                      style={{
                        width: 50,
                        height: 72,
                        objectFit: "cover",
                        borderRadius: 8,
                        cursor: "pointer",
                        flexShrink: 0,
                        border: "1px solid var(--line)",
                        background: "var(--bg)",
                      }}
                    />
                    <div
                      style={{ flex: 1, minWidth: 0, cursor: "pointer" }}
                      onClick={() => setSelectedBook(b)}
                    >
                      <div className="order-item-title" style={{ color: "var(--ink)" }}>{b.title}</div>
                      <div className="meta-line" style={{ color: "var(--muted)" }}>
                        {b.author} · {b.condition_grade}
                      </div>
                      <div style={{ marginTop: 5, display: "flex", alignItems: "center", gap: 8 }}>
                        <strong style={{ fontSize: 14, color: "var(--emerald-deep)" }}>
                          {inr(b.selling_price)}
                        </strong>
                        {sold && (
                          <span className="sr-badge rejected" style={{ fontSize: 10 }}>
                            Sold Out
                          </span>
                        )}
                      </div>
                    </div>

                    <div style={{ display: "flex", flexDirection: "column", gap: 6, alignItems: "flex-end", flexShrink: 0 }}>
                      <button
                        type="button"
                        className="btn btn-emerald btn-sm"
                        disabled={sold || alreadyInCart}
                        onClick={() => addToCart(b)}
                      >
                        <CartIcon size={13} /> {sold ? "Sold" : alreadyInCart ? "In Cart" : "Move to Cart"}
                      </button>
                      <button
                        type="button"
                        className="manual-link"
                        style={{ fontSize: 11.5 }}
                        onClick={() => toggleWishlist(b)}
                      >
                        Remove
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>

      {selectedBook && (
        <BookSheet book={selectedBook} onClose={() => setSelectedBook(null)} />
      )}
    </>
  );
}
