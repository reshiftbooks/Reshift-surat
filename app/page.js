"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "@/lib/supabase";
import { CATEGORIES, LANGUAGES, SORT_OPTIONS, discountPct } from "@/lib/constants";
import { useApp } from "@/lib/AppContext";
import BookCard from "@/components/BookCard";
import BookSheet from "@/components/BookSheet";
import { BookSkeletonGrid } from "@/components/Skeletons";
import { AlertIcon, SearchIcon, HeartIcon, ShieldIcon, WalletIcon } from "@/components/Icons";

export default function BrowsePage() {
  const searchRef = useRef(null);
  const { wishlist, wishlistIds, session, setAuthModal } = useApp();

  const [books, setBooks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("All Books");
  const [language, setLanguage] = useState("All Languages");
  const [sort, setSort] = useState("newest");
  const [selected, setSelected] = useState(null);

  const safeWishlistIds = useMemo(() => {
    if (wishlistIds instanceof Set) return wishlistIds;
    const list = Array.isArray(wishlist) ? wishlist : [];
    return new Set(list.map((item) => item?.id).filter(Boolean));
  }, [wishlist, wishlistIds]);

  const openAuth = (mode = "login") => {
    if (typeof setAuthModal === "function") {
      setAuthModal(mode);
    }
  };

  const fetchBooks = async () => {
    setLoading(true);
    setLoadError(null);
    const { data, error } = await supabase
      .from("books")
      .select("*")
      .order("book_code", { ascending: true });
    if (error) {
      setLoadError(error.message);
      setBooks([]);
    } else {
      setBooks(Array.isArray(data) ? data : []);
    }
    setLoading(false);
  };

  useEffect(() => {
    fetchBooks();
  }, []);

  useEffect(() => {
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      const refParam = (params.get("ref") || "").trim().toUpperCase();
      if (refParam) {
        localStorage.setItem("reshift_ref", refParam);
      }
      if (params.get("focus") === "search") {
        setTimeout(() => searchRef.current?.querySelector("input")?.focus(), 300);
      }
    }
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const isAvailable = (b) => b?.status === "Available";
    const isSold = (b) => b?.status === "Sold";

    let list = Array.isArray(books) ? books.filter(Boolean) : [];
    if (category === "Bestsellers") {
      list = list.filter((b) => b.is_bestseller && isAvailable(b));
    } else if (category === "Saved") {
      list = list.filter((b) => safeWishlistIds.has(b.id) && b.status !== "Unavailable");
    } else if (category === "Recently Sold") {
      list = list.filter(isSold);
    } else {
      list = list.filter(isAvailable);
      if (category !== "All Books") {
        list = list.filter(
          (b) => (Array.isArray(b.categories) ? b.categories.includes(category) : false) || b.category === category
        );
      }
    }
    if (language !== "All Languages") {
      list = list.filter((b) => (b.language || "English") === language);
    }
    if (q) {
      list = list.filter(
        (b) =>
          (b.title || "").toLowerCase().includes(q) ||
          (b.author || "").toLowerCase().includes(q)
      );
    }
    const sorted = [...list];
    if (sort === "price_asc") {
      sorted.sort((a, b) => Number(a.selling_price || 0) - Number(b.selling_price || 0));
    } else if (sort === "discount") {
      sorted.sort(
        (a, b) =>
          discountPct(b.printed_mrp, b.selling_price) -
          discountPct(a.printed_mrp, a.selling_price)
      );
    } else {
      const ts = (b) => new Date(b.updated_at || b.created_at || 0).getTime();
      if (category === "Recently Sold") {
        sorted.sort((a, b) => ts(b) - ts(a));
      } else {
        sorted.sort((a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0));
      }
    }
    return sorted;
  }, [books, query, category, language, sort, safeWishlistIds]);

  const hasActiveFilters =
    query.trim() !== "" || category !== "All Books" || language !== "All Languages";

  return (
    <main className="page">
      <section className="hero-banner fade-in">
        <div className="hero-glow" aria-hidden="true" />
        <div className="hero-top-row">
          <span className="hero-kicker">
            <span className="live-dot" /> SURAT · READ &amp; PASS IT ON
          </span>
          {!loading && !loadError && (
            <span className="count-pill">
              {filtered.length} {filtered.length === 1 ? "book" : "books"} available
            </span>
          )}
        </div>
        <h1 className="hero-heading">Great books deserve a second reader.</h1>
        <div className="hero-badges">
          <span className="hero-badge"><WalletIcon size={13} /> Buy at 50% Off</span>
          <span className="hero-badge"><ShieldIcon size={13} /> Sell Back After Reading</span>
          <span className="hero-badge">Surat Doorstep</span>
        </div>
      </section>

      <div className="search-bar" ref={searchRef} id="catalog-search">
        <SearchIcon size={18} />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search title or author…"
          aria-label="Search books by title or author"
        />
        {query && (
          <button
            type="button"
            onClick={() => setQuery("")}
            className="clear-search-btn"
          >
            Clear
          </button>
        )}
      </div>

      <div className="pill-row" role="tablist" aria-label="Categories">
        {(Array.isArray(CATEGORIES) ? CATEGORIES : []).map((c) => (
          <button
            key={c.id}
            type="button"
            role="tab"
            aria-selected={category === c.id}
            className={`pill ${category === c.id ? "active" : ""}`}
            onClick={() => setCategory(c.id)}
          >
            {c.label}
          </button>
        ))}
      </div>

      <div className="filter-row">
        <div className="lang-strip" role="tablist" aria-label="Languages">
          {["All Languages", ...(Array.isArray(LANGUAGES) ? LANGUAGES : [])].map((l) => (
            <button
              key={l}
              type="button"
              role="tab"
              aria-selected={language === l}
              className={`lang-pill ${language === l ? "active" : ""}`}
              onClick={() => setLanguage(l)}
            >
              {l}
            </button>
          ))}
        </div>
        <label className="sort-select" aria-label="Sort books">
          <select value={sort} onChange={(e) => setSort(e.target.value)}>
            {(Array.isArray(SORT_OPTIONS) ? SORT_OPTIONS : []).map((o) => (
              <option key={o.id} value={o.id}>{o.label}</option>
            ))}
          </select>
        </label>
      </div>

      <div className="mt-14">
        {loading ? (
          <BookSkeletonGrid count={6} />
        ) : loadError ? (
          <div className="empty panel">
            <div className="empty-icon"><AlertIcon size={24} /></div>
            <div className="empty-title">Could not load catalog</div>
            <p>{loadError}</p>
            <button type="button" className="btn btn-primary btn-sm mt-14" onClick={fetchBooks}>
              Retry
            </button>
          </div>
        ) : filtered.length === 0 ? (
          <div className="empty panel">
            <div className="empty-icon">
              {category === "Saved" ? <HeartIcon size={24} /> : <SearchIcon size={24} />}
            </div>
            {category === "Saved" && !session ? (
              <>
                <div className="empty-title">Sign in for Saved Books</div>
                <p>Save any book to build your reading wishlist.</p>
                <button type="button" className="btn btn-primary btn-sm mt-14" onClick={() => openAuth("signup")}>
                  Sign In
                </button>
              </>
            ) : (
              <>
                <div className="empty-title">
                  {category === "Saved"
                    ? "No saved books"
                    : category === "Recently Sold"
                      ? "No sold books yet"
                      : "No matching books"}
                </div>
                <p>Try clearing filters or searching another title.</p>
                {hasActiveFilters && (
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm mt-14"
                    onClick={() => { setQuery(""); setCategory("All Books"); setLanguage("All Languages"); }}
                  >
                    Reset Filters
                  </button>
                )}
              </>
            )}
          </div>
        ) : (
          <div className="book-grid fade-in">
            {filtered.map((b) => (
              <BookCard key={b.id} book={b} onOpen={setSelected} />
            ))}
          </div>
        )}
      </div>

      {selected && <BookSheet book={selected} onClose={() => setSelected(null)} />}
    </main>
  );
}
