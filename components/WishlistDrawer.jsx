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
      >
        <div className="drawer" onClick={(e) => e.stopPropagation()}>
          <div className="drawer-head">
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <HeartIcon size={18} />
              <strong>Saved Books</strong>
              <span className="chip">{wishlist.length}</span>
            </div>
            <button className="sheet-close" onClick={onClose} aria-label="Close saved books">
              <CloseIcon size={17} />
            </button>
          </div>

          <div className="drawer-body">
            {wishlist.length === 0 ? (
              <div className="empty" style={{ padding: "36px 16px" }}>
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
                    className="order-item"
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 12,
                      padding: "12px 0",
                      borderBottom: "1px solid var(--line-soft)",
                    }}
                  >
                    <img
                      src={b.cover_url}
                      alt={b.title}
                      onClick={() => setSelectedBook(b)}
                      style={{
                        width: 48,
                        height: 68,
                        objectFit: "cover",
                        borderRadius: 8,
                        cursor: "pointer",
                        flexShrink: 0,
                      }}
                    />
                    <div
                      style={{ flex: 1, minWidth: 0, cursor: "pointer" }}
                      onClick={() => setSelectedBook(b)}
                    >
                      <div className="order-item-title">{b.title}</div>
                      <div className="meta-line">
                        {b.author} · {b.condition_grade}
                      </div>
                      <div style={{ marginTop: 4, display: "flex", alignItems: "center", gap: 8 }}>
                        <strong style={{ fontSize: 13.5, color: "var(--emerald-deep)" }}>
                          {inr(b.selling_price)}
                        </strong>
                        {sold && (
                          <span className="sr-badge rejected" style={{ fontSize: 10 }}>
                            Sold Out
                          </span>
                        )}
                      </div>
                    </div>

                    <div style={{ display: "flex", flexDirection: "column", gap: 6, alignItems: "flex-end" }}>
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
