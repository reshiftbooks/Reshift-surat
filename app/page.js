"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "@/lib/supabase";
import { CATEGORIES, LANGUAGES, SORT_OPTIONS, discountPct } from "@/lib/constants";
import { useApp } from "@/lib/AppContext";
import BookCard from "@/components/BookCard";
import BookSheet from "@/components/BookSheet";
import { BookSkeletonGrid } from "@/components/Skeletons";
import { AlertIcon, SearchIcon, HeartIcon } from "@/components/Icons";

export default function BrowsePage() {
  const searchRef = useRef(null);
  const { pushToast, wishlistIds, session, requireAuth } = useApp();

  const [books, setBooks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("All Books");
  const [language, setLanguage] = useState("All Languages");
  const [sort, setSort] = useState("newest");
  const [selected, setSelected] = useState(null);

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
      setBooks(data || []);
    }
    setLoading(false);
  };

  useEffect(() => {
    fetchBooks();
  }, []);

  useEffect(() => {
    if (typeof window !== "undefined" && window.location.search.includes("focus=search")) {
      setTimeout(() => searchRef.current?.querySelector("input")?.focus(), 300);
    }
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const isSold = (b) => b.status === "Sold";
    let list = books;
    if (category === "Bestsellers") {
      list = list.filter((b) => b.is_bestseller && !isSold(b));
    } else if (category === "Saved") {
      list = list.filter((b) => wishlistIds.has(b.id));
    } else if (category === "Recently Sold") {
      // buyers-only view of sold titles, most recent sales first
      list = list.filter(isSold);
    } else {
      // default catalog: only ready-to-buy, available copies
      list = list.filter((b) => !isSold(b));
      if (category !== "All Books") {
        list = list.filter(
          (b) => (b.categories || []).includes(category) || b.category === category
        );
      }
    }
    if (language !== "All Languages") {
      list = list.filter((b) => (b.language || "English") === language);
    }
    if (q) {
      list = list.filter(
        (b) =>
          b.title.toLowerCase().includes(q) || b.author.toLowerCase().includes(q)
      );
    }
    const sorted = [...list];
    if (sort === "price_asc") {
      sorted.sort((a, b) => Number(a.selling_price) - Number(b.selling_price));
    } else if (sort === "discount") {
      sorted.sort(
        (a, b) => discountPct(b.printed_mrp, b.selling_price) - discountPct(a.printed_mrp, a.selling_price)
      );
    } else {
      // Newest First — sold view ranks by sale recency, catalog by creation
      const ts = (b) => new Date(b.updated_at || b.created_at || 0).getTime();
      if (category === "Recently Sold") {
        sorted.sort((a, b) => ts(b) - ts(a));
      } else {
        sorted.sort((a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0));
      }
    }
    return sorted;
  }, [books, query, category, language, sort, wishlistIds]);

  const filterNote =
    (category === "Recently Sold"
      ? " · recently sold"
      : category !== "All Books" && category !== "Bestsellers" && category !== "Saved"
        ? ` in ${category}`
        : category === "Bestsellers"
          ? " in Bestsellers"
          : "") +
    (language !== "All Languages" ? ` · ${language}` : "") +
    (sort === "price_asc" ? " · price low→high"
      : sort === "discount" ? " · top discounts" : "") +
    (query ? ` for "${query}"` : "");

  return (
    <main className="page">
      {/* hero strip */}
      <div className="fade-in" style={{ marginBottom: 16 }}>
        <div className="eyebrow">Curated Pre-loved Books · Surat</div>
        <h1 className="page-title">Read more. Spend less.</h1>
        <p className="page-sub" style={{ marginBottom: 12 }}>
          Hand-inspected copies of the books everyone is talking about — up to 65% below printed MRP.
        </p>
      </div>

      {/* discovery controls */}
      <div className="search-bar" ref={searchRef} id="catalog-search">
        <SearchIcon size={18} />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search by title or author — any language…"
          aria-label="Search books by title or author"
        />
        {query && (
          <button
            onClick={() => setQuery("")}
            style={{ border: "none", background: "none", color: "var(--muted)", cursor: "pointer", fontSize: 13, fontWeight: 600 }}
          >
            Clear
          </button>
        )}
      </div>

      <div className="pill-row" role="tablist" aria-label="Categories">
        {CATEGORIES.map((c) => (
          <button
            key={c.id}
            role="tab"
            aria-selected={category === c.id}
            className={`pill ${category === c.id ? "active" : ""}`}
            onClick={() => setCategory(c.id)}
          >
            {c.label}
          </button>
        ))}
      </div>

      {/* language filter + sort strip */}
      <div className="filter-row">
        <div className="lang-strip" role="tablist" aria-label="Languages">
          {["All Languages", ...LANGUAGES].map((l) => (
            <button
              key={l}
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
            {SORT_OPTIONS.map((o) => (
              <option key={o.id} value={o.id}>{o.label}</option>
            ))}
          </select>
        </label>
      </div>

      {/* catalog */}
      <div className="mt-14">
        {loading ? (
          <BookSkeletonGrid count={6} />
        ) : loadError ? (
          <div className="empty panel">
            <div className="empty-icon"><AlertIcon size={24} /></div>
            <div className="empty-title">Could not load the catalog</div>
            <p>
              {/relation|schema|does not exist/i.test(loadError)
                ? "The database is not set up yet. Run the ReShift SQL setup script in your Supabase SQL Editor, then try again."
                : loadError}
            </p>
            <button className="btn btn-primary btn-sm mt-14" onClick={fetchBooks}>
              Try Again
            </button>
          </div>
        ) : filtered.length === 0 ? (
          <div className="empty panel">
            <div className="empty-icon">
              {category === "Saved" ? <HeartIcon size={24} /> : <SearchIcon size={24} />}
            </div>
            {category === "Saved" && !session ? (
              <>
                <div className="empty-title">Sign in to see your saved books</div>
                <p>Tap the heart on any book to build your wishlist.</p>
                <button className="btn btn-primary btn-sm mt-14" onClick={() => requireAuth("signup")}>
                  Sign In / Sign Up
                </button>
              </>
            ) : (
              <>
                <div className="empty-title">
                  {category === "Saved"
                    ? "No saved books yet"
                    : category === "Recently Sold"
                      ? "Nothing sold yet"
                      : "No books match your filters"}
                </div>
                <p>
                  {category === "Saved"
                    ? "Tap the heart on any book to save it for later."
                    : category === "Recently Sold"
                      ? "Copies sold on ReShift will show up here with a notify option."
                      : "Try a different search term, category, or language."}
                </p>
                <button
                  className="btn btn-ghost btn-sm mt-14"
                  onClick={() => { setQuery(""); setCategory("All Books"); setLanguage("All Languages"); }}
                >
                  Reset Filters
                </button>
              </>
            )}
          </div>
        ) : (
          <>
            <p className="page-sub" style={{ marginBottom: 10 }}>
              Showing {filtered.length} {filtered.length === 1 ? "book" : "books"}
              {filterNote}
            </p>
            <div className="book-grid fade-in">
              {filtered.map((b) => (
                <BookCard key={b.id} book={b} onOpen={setSelected} />
              ))}
            </div>
          </>
        )}
      </div>

      {selected && <BookSheet book={selected} onClose={() => setSelected(null)} />}
    </main>
  );
}
