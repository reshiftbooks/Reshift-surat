"use client";

import { useMemo } from "react";
import { inr, discountPct } from "@/lib/constants";
import { useApp } from "@/lib/AppContext";
import { HeartIcon } from "./Icons";

const pillClass = (grade) =>
  grade === "Mint" ? "mint" : grade === "Fair" ? "fair" : "good";

export default function BookCard({ book, onOpen }) {
  const { wishlist, wishlistIds, toggleWishlist } = useApp();

  const safeWishlistIds = useMemo(() => {
    if (wishlistIds instanceof Set) return wishlistIds;
    const list = Array.isArray(wishlist) ? wishlist : [];
    return new Set(list.map((item) => item?.id).filter(Boolean));
  }, [wishlist, wishlistIds]);

  if (!book) return null;

  const pct = discountPct(book.printed_mrp, book.selling_price);
  const saved = Boolean(book?.id && safeWishlistIds.has(book.id));

  const handleOpen = () => {
    if (typeof onOpen === "function") {
      onOpen(book);
    }
  };

  const handleToggle = (e) => {
    e.stopPropagation();
    if (typeof toggleWishlist === "function") {
      toggleWishlist(book);
    }
  };

  return (
    <article
      className="book-card"
      onClick={handleOpen}
      tabIndex={0}
      onKeyDown={(e) => e.key === "Enter" && handleOpen()}
      role="button"
      aria-label={`${book.title || "Book"} by ${book.author || "Author"}`}
    >
      <div className="cover-wrap">
        {book.cover_url ? (
          <img src={book.cover_url} alt={`${book.title || "Book"} cover`} loading="lazy" />
        ) : (
          <div style={{ position: "absolute", inset: 0, background: "var(--line-soft)" }} />
        )}

        <button
          type="button"
          className={`heart-btn ${saved ? "active" : ""}`}
          onClick={handleToggle}
          aria-label={saved ? `Remove ${book.title || "book"} from wishlist` : `Save ${book.title || "book"} to wishlist`}
          aria-pressed={saved}
        >
          <HeartIcon size={15} filled={saved} />
        </button>

        {book.status === "Sold" && (
          <div className="badge-sold"><span>Sold</span></div>
        )}
      </div>

      <div className="book-card-body">
        <div className="book-meta-top">
          <span className={`badge-cond inline-cond ${pillClass(book.condition_grade)}`}>
            {book.condition_grade || "Good"}
          </span>
          <span className="lang-tag">{book.language || "English"}</span>
        </div>

        <div className="book-title">{book.title}</div>
        <div className="book-author">{book.author}</div>

        <div className="price-row">
          <span className="price-now">{inr(book.selling_price)}</span>
          <span className="price-mrp">{inr(book.printed_mrp)}</span>
          {pct > 0 && <span className="badge-off">{pct}% off</span>}
        </div>
      </div>
    </article>
  );
}
