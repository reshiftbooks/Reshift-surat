"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase, STORAGE_BUCKET } from "@/lib/supabase";
import { BOOK_CATEGORIES, CONDITION_GRADES, BOOK_STATUSES, inr } from "@/lib/constants";
import { useApp } from "@/lib/AppContext";
import { PanelSkeleton } from "@/components/Skeletons";
import { ShieldIcon, PlusIcon, EditIcon, UploadIcon, CloseIcon, SearchIcon } from "@/components/Icons";
import AdminSellRequests from "@/components/AdminSellRequests";
import AdminOrders from "@/components/AdminOrders";
import AdminCoupons from "@/components/AdminCoupons";
import AdminAnnouncements from "@/components/AdminAnnouncements";
import AdminUsersWallet from "@/components/AdminUsersWallet";

const EMPTY_BOOK = {
  title: "",
  author: "",
  category: "Self-Help",
  printed_mrp: "",
  selling_price: "",
  condition_grade: "Mint",
  condition_notes: "",
  status: "Available",
  cover_url: "",
  cover_file: null,
};

const ArchiveIcon = ({ size = 15 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="3" y="4" width="18" height="4" rx="1" />
    <path d="M5 8v10a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8" />
    <path d="M10 12h4" />
  </svg>
);

const RestoreIcon = ({ size = 14 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
    <path d="M3 3v5h5" />
  </svg>
);

const TrashIcon = ({ size = 15 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M3 6h18" />
    <path d="M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2" />
    <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
    <path d="M10 11v6M14 11v6" />
  </svg>
);

function BookForm({ initial, onSubmit, busy, submitLabel, onPolishCover, polishing }) {
  const [form, setForm] = useState(initial);
  const [errors, setErrors] = useState({});

  useEffect(() => setForm(initial), [initial]);

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const validate = () => {
    const errs = {};
    if (!form.title.trim()) errs.title = "Title is required";
    if (!form.author.trim()) errs.author = "Author is required";
    if (!form.printed_mrp || Number(form.printed_mrp) <= 0) errs.printed_mrp = "Enter printed MRP";
    if (!form.selling_price || Number(form.selling_price) <= 0) errs.selling_price = "Enter selling price";
    if (Number(form.selling_price) > Number(form.printed_mrp))
      errs.selling_price = "Selling price cannot exceed MRP";
    setErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const pickFile = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) return;
    setForm((f) => ({ ...f, cover_file: file }));
  };

  return (
    <form onSubmit={(e) => { e.preventDefault(); if (validate()) onSubmit(form); }} noValidate>
      <div className="field">
        <label htmlFor="bf-title">Title</label>
        <input id="bf-title" value={form.title} onChange={set("title")} placeholder="e.g. Deep Work" className={errors.title ? "err" : ""} />
        {errors.title && <div className="err-msg">{errors.title}</div>}
      </div>
      <div className="field">
        <label htmlFor="bf-author">Author</label>
        <input id="bf-author" value={form.author} onChange={set("author")} placeholder="e.g. Cal Newport" className={errors.author ? "err" : ""} />
        {errors.author && <div className="err-msg">{errors.author}</div>}
      </div>
      <div className="field-row">
        <div className="field">
          <label htmlFor="bf-cat">Category</label>
          <select id="bf-cat" value={form.category} onChange={set("category")}>
            {BOOK_CATEGORIES.map((c) => <option key={c}>{c}</option>)}
          </select>
        </div>
        <div className="field">
          <label htmlFor="bf-cond">Condition Grade</label>
          <select id="bf-cond" value={form.condition_grade} onChange={set("condition_grade")}>
            {CONDITION_GRADES.map((c) => <option key={c}>{c}</option>)}
          </select>
        </div>
      </div>
      <div className="field-row">
        <div className="field">
          <label htmlFor="bf-mrp">Printed MRP (₹)</label>
          <input id="bf-mrp" value={form.printed_mrp} onChange={set("printed_mrp")} inputMode="numeric" placeholder="e.g. 599" className={errors.printed_mrp ? "err" : ""} />
          {errors.printed_mrp && <div className="err-msg">{errors.printed_mrp}</div>}
        </div>
        <div className="field">
          <label htmlFor="bf-price">ReShift Selling Price (₹)</label>
          <input id="bf-price" value={form.selling_price} onChange={set("selling_price")} inputMode="numeric" placeholder="e.g. 259" className={errors.selling_price ? "err" : ""} />
          {errors.selling_price && <div className="err-msg">{errors.selling_price}</div>}
        </div>
      </div>
      <div className="field">
        <label htmlFor="bf-notes">Condition Notes</label>
        <textarea id="bf-notes" value={form.condition_notes || ""} onChange={set("condition_notes")} placeholder="Honest grading details buyers will read…" />
      </div>
      <div className="field">
        <label htmlFor="bf-status">Status</label>
        <select id="bf-status" value={form.status} onChange={set("status")}>
          {Array.from(new Set([...BOOK_STATUSES, "Archived"])).map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
      </div>
      <div className="field">
        <label htmlFor="bf-cover">Cover Image</label>
        <label className="upload-zone" htmlFor="bf-cover">
          <input id="bf-cover" type="file" accept="image/jpeg,image/png,image/webp" onChange={pickFile} />
          {form.cover_file ? (
            <>
              <img src={URL.createObjectURL(form.cover_file)} alt="Cover preview" />
              <div><strong>{form.cover_file.name}</strong></div>
              <div style={{ fontSize: 11.5, marginTop: 3 }}>Tap to choose a different image</div>
            </>
          ) : form.cover_url ? (
            <>
              <img src={form.cover_url} alt="Current cover" />
              <div style={{ fontSize: 11.5, marginTop: 3 }}>Tap to replace the current cover</div>
            </>
          ) : (
            <>
              <UploadIcon size={22} />
              <div style={{ marginTop: 6 }}><strong>Upload cover image</strong></div>
              <div style={{ fontSize: 11.5, marginTop: 3 }}>JPG, PNG or WebP · uploaded to the book-covers bucket</div>
            </>
          )}
        </label>

        {onPolishCover && (form.cover_url || form.cover_file) && (
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginTop: 8, gap: 8 }}>
            <span style={{ fontSize: 11.5, color: "var(--ink-soft)" }}>
              {form.cover_url?.includes("catalog-polished")
                ? "✓ Studio polished"
                : "Generate clean studio cover"}
            </span>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              disabled={busy || polishing}
              onClick={() => onPolishCover(form, (newUrl) => setForm((f) => ({ ...f, cover_url: newUrl, cover_file: null })))}
            >
              {polishing ? "Generating Studio Cover…" : "✨ Polish Cover"}
            </button>
          </div>
        )}
      </div>
      <button className="btn btn-emerald btn-block" disabled={busy || polishing}>
        {busy ? "Working…" : submitLabel}
      </button>
    </form>
  );
}

export default function AdminPage() {
  const router = useRouter();
  const { session, isAdmin, authReady, pushToast, setAuthModal } = useApp();

  const [books, setBooks] = useState(null);
  const [userCount, setUserCount] = useState(null);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("All");
  const [addOpen, setAddOpen] = useState(false);
  const [editBook, setEditBook] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [polishing, setPolishing] = useState(false);
  const [tab, setTab] = useState("inventory");
  const [pendingCount, setPendingCount] = useState(0);
  const [openOrders, setOpenOrders] = useState(0);

  useEffect(() => {
    if (!authReady) return;
    if (!session) {
      setAuthModal("login");
      router.replace("/");
      return;
    }
    if (!isAdmin) {
      pushToast("You do not have access to the admin dashboard", "error");
      router.replace("/");
    }
  }, [authReady, session, isAdmin, router, pushToast, setAuthModal]);

  const loadBooks = async () => {
    const { data } = await supabase.from("books").select("*").order("book_code", { ascending: true });
    setBooks(data || []);
  };

  const loadUsers = async () => {
    const { count } = await supabase
      .from("profiles")
      .select("id", { count: "exact", head: true });
    setUserCount(count ?? 0);
  };

  const loadPendingCount = async () => {
    const { count } = await supabase
      .from("sell_requests")
      .select("id", { count: "exact", head: true })
      .eq("status", "Pending Review");
    setPendingCount(count ?? 0);
  };

  const loadOpenOrders = async () => {
    const { count } = await supabase
      .from("orders")
      .select("id", { count: "exact", head: true })
      .eq("status", "Order Placed");
    setOpenOrders(count ?? 0);
  };

  useEffect(() => {
    if (isAdmin && session) {
      loadBooks();
      loadUsers();
      loadPendingCount();
      loadOpenOrders();
    }
  }, [isAdmin, session]);

  if (!authReady || !session || !isAdmin) {
    return (
      <main className="page">
        <div className="eyebrow">Admin</div>
        <h1 className="page-title">Checking access…</h1>
        <PanelSkeleton lines={3} />
      </main>
    );
  }

  const uploadCover = async (file) => {
    const ext = file.name.split(".").pop().toLowerCase();
    const path = `covers/bk-${Date.now()}.${ext}`;
    const { error } = await supabase.storage
      .from(STORAGE_BUCKET)
      .upload(path, file, { contentType: file.type, upsert: false });
    if (error) throw error;
    const { data } = supabase.storage.from(STORAGE_BUCKET).getPublicUrl(path);
    return data.publicUrl;
  };

  const polishBookCover = async (form, updateFormCover) => {
    setPolishing(true);
    try {
      let aiRes;
      if (form.cover_file) {
        const fd = new FormData();
        fd.append("image", form.cover_file, form.cover_file.name || "book.jpg");
        fd.append("requestId", String(form.book_code || form.id || "book"));
        fd.append("returnBase64", "true");
        aiRes = await fetch("/api/studio-cover", {
          method: "POST",
          body: fd,
        });
      } else {
        const sourceUrl =
          (Array.isArray(form.actual_photos) && form.actual_photos[0]) || form.cover_url;
        if (!sourceUrl) {
          pushToast("No cover image found to polish", "error");
          return;
        }
        aiRes = await fetch("/api/studio-cover", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            imageUrl: sourceUrl,
            requestId: form.book_code || form.id || "book",
            returnBase64: true,
          }),
        });
      }

      const aiJson = await aiRes.json();
      if (!aiRes.ok || !aiJson?.b64_json) {
        throw new Error(aiJson?.error || "Studio generation failed");
      }

      const byteChars = atob(aiJson.b64_json);
      const byteNums = new Array(byteChars.length);
      for (let i = 0; i < byteChars.length; i++) byteNums[i] = byteChars.charCodeAt(i);
      const studioBlob = new Blob([new Uint8Array(byteNums)], { type: "image/jpeg" });

      const filePath = `catalog-polished/${form.book_code || form.id}-${Date.now()}.jpg`;
      const { error: upErr } = await supabase.storage
        .from(STORAGE_BUCKET)
        .upload(filePath, studioBlob, { contentType: "image/jpeg", upsert: true });
      if (upErr) throw upErr;

      const { data: pub } = supabase.storage.from(STORAGE_BUCKET).getPublicUrl(filePath);
      const newUrl = pub.publicUrl;

      const { error: dbErr } = await supabase
        .from("books")
        .update({ cover_url: newUrl })
        .eq("id", form.id);
      if (dbErr) throw dbErr;

      updateFormCover(newUrl);
      setEditBook((prev) => (prev ? { ...prev, cover_url: newUrl } : null));
      pushToast("Studio Cover generated & live in Catalog!", "success");
      await loadBooks();
    } catch (e) {
      pushToast(e.message || "Studio generation failed", "error");
    } finally {
      setPolishing(false);
    }
  };

  const addBook = async (form) => {
    setBusy(true);
    try {
      let cover_url = null;
      if (form.cover_file) cover_url = await uploadCover(form.cover_file);
      const { error } = await supabase.from("books").insert({
        title: form.title.trim(),
        author: form.author.trim(),
        category: form.category,
        printed_mrp: Number(form.printed_mrp),
        selling_price: Number(form.selling_price),
        condition_grade: form.condition_grade,
        condition_notes: form.condition_notes.trim() || null,
        status: form.status,
        cover_url,
      });
      if (error) {
        pushToast(error.message, "error");
        return;
      }
      pushToast("Book added to the catalog", "success");
      setAddOpen(false);
      await loadBooks();
    } catch (e) {
      pushToast(e.message || "Upload failed", "error");
    } finally {
      setBusy(false);
    }
  };

  const saveEdit = async (form) => {
    setBusy(true);
    try {
      let patch = {
        title: form.title.trim(),
        author: form.author.trim(),
        category: form.category,
        printed_mrp: Number(form.printed_mrp),
        selling_price: Number(form.selling_price),
        condition_grade: form.condition_grade,
        condition_notes: form.condition_notes.trim() || null,
        status: form.status,
      };
      if (form.cover_file) {
        patch.cover_url = await uploadCover(form.cover_file);
      } else if (form.cover_url) {
        patch.cover_url = form.cover_url;
      }
      const { error } = await supabase.from("books").update(patch).eq("id", form.id);
      if (error) {
        pushToast(error.message, "error");
        return;
      }
      pushToast(`${form.title} updated`, "success");
      setEditBook(null);
      await loadBooks();
    } catch (e) {
      pushToast(e.message || "Upload failed", "error");
    } finally {
      setBusy(false);
    }
  };

  const setBookStatus = async (book, nextStatus, successMsg) => {
    const prevStatus = book.status;
    setBooks((bs) => (bs || []).map((b) => (b.id === book.id ? { ...b, status: nextStatus } : b)));
    const { error } = await supabase.from("books").update({ status: nextStatus }).eq("id", book.id);
    if (error) {
      pushToast(error.message, "error");
      setBooks((bs) => (bs || []).map((b) => (b.id === book.id ? { ...b, status: prevStatus } : b)));
      return false;
    }
    if (editBook?.id === book.id) {
      setEditBook((prev) => (prev ? { ...prev, status: nextStatus } : null));
    }
    pushToast(successMsg || `${book.book_code} marked ${nextStatus}`, "success");
    return true;
  };

  const toggleStatus = async (book) => {
    const next = book.status === "Available" ? "Sold" : "Available";
    await setBookStatus(book, next);
  };

  const archiveBook = async (book) => {
    await setBookStatus(book, "Archived", `${book.book_code} archived (hidden from storefront)`);
  };

  const restoreBook = async (book) => {
    await setBookStatus(book, "Available", `${book.book_code} restored to Available`);
  };

  const requestDelete = (book) => {
    setDeleteError(null);
    setDeleteTarget(book);
  };

  const confirmDelete = async () => {
    if (!deleteTarget || deleteBusy) return;
    setDeleteBusy(true);
    setDeleteError(null);
    try {
      const { error } = await supabase.from("books").delete().eq("id", deleteTarget.id);
      if (error) {
        const raw = `${error.code || ""} ${error.message || ""} ${error.details || ""}`;
        const isFk =
          error.code === "23503" || /foreign key|violates|referenced/i.test(raw);
        const msg = isFk
          ? "Yeh book kisi order se linked hai, ise Delete ke bajay Archive kar dein."
          : error.message || "Could not delete this book.";
        setDeleteError(msg);
        pushToast(msg, "error");
        return;
      }
      const deletedTitle = deleteTarget.title;
      const deletedId = deleteTarget.id;
      setBooks((bs) => (bs || []).filter((b) => b.id !== deletedId));
      if (editBook?.id === deletedId) setEditBook(null);
      setDeleteTarget(null);
      pushToast(`"${deletedTitle}" permanently deleted`, "success");
    } finally {
      setDeleteBusy(false);
    }
  };

  const filtered = (books || []).filter((b) => {
    if (statusFilter !== "All" && b.status !== statusFilter) return false;
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      b.title.toLowerCase().includes(q) ||
      b.author.toLowerCase().includes(q) ||
      (b.book_code || "").toLowerCase().includes(q)
    );
  });

  const totalBooks = books?.length ?? 0;
  const available = (books || []).filter((b) => b.status === "Available").length;
  const sold = (books || []).filter((b) => b.status === "Sold").length;
  const archivedCount = (books || []).filter((b) => b.status === "Archived").length;

  const kpis = [
    { label: "Total Books Listed", value: totalBooks, cls: "" },
    { label: "Available Stock", value: available, cls: "emerald" },
    { label: "Sold Books", value: sold, cls: "" },
    { label: "Registered Users", value: userCount ?? "…", cls: "" },
  ];

  return (
    <main className="page">
      <div className="eyebrow" style={{ display: "flex", alignItems: "center", gap: 7 }}>
        <ShieldIcon size={14} /> Admin Dashboard
      </div>
      <h1 className="page-title">Inventory Overview</h1>
      <p className="page-sub">Signed in as upadhyayshivam909@gmail.com — full catalog control.</p>

      <div className="kpi-strip">
        {kpis.map((k) => (
          <div className="kpi" key={k.label}>
            <div className="k-label">{k.label}</div>
            <div className={`k-value ${k.cls}`}>{k.value}</div>
          </div>
        ))}
      </div>

      {/* 6 Separate Clean Admin Tabs */}
      <div className="admin-tabs mt-20 admin-tabs-3" role="tablist" aria-label="Admin sections">
        <button
          role="tab"
          aria-selected={tab === "inventory"}
          className={`admin-tab ${tab === "inventory" ? "active" : ""}`}
          onClick={() => setTab("inventory")}
        >
          Inventory
        </button>
        <button
          role="tab"
          aria-selected={tab === "requests"}
          className={`admin-tab ${tab === "requests" ? "active" : ""}`}
          onClick={() => setTab("requests")}
        >
          Sell Requests
          {pendingCount > 0 && <span className="tab-badge">{pendingCount}</span>}
        </button>
        <button
          role="tab"
          aria-selected={tab === "orders"}
          className={`admin-tab ${tab === "orders" ? "active" : ""}`}
          onClick={() => setTab("orders")}
        >
          Orders
          {openOrders > 0 && <span className="tab-badge soft">{openOrders}</span>}
        </button>
        <button
          role="tab"
          aria-selected={tab === "coupons"}
          className={`admin-tab ${tab === "coupons" ? "active" : ""}`}
          onClick={() => setTab("coupons")}
        >
          Coupons
        </button>
        <button
          role="tab"
          aria-selected={tab === "offers"}
          className={`admin-tab ${tab === "offers" ? "active" : ""}`}
          onClick={() => setTab("offers")}
        >
          🔔 Offers
        </button>
        <button
          role="tab"
          aria-selected={tab === "wallet"}
          className={`admin-tab ${tab === "wallet" ? "active" : ""}`}
          onClick={() => setTab("wallet")}
        >
          Users &amp; Wallet
        </button>
      </div>

      {tab === "requests" && (
        <AdminSellRequests onCountChange={setPendingCount} />
      )}

      {tab === "orders" && (
        <AdminOrders />
      )}

      {tab === "coupons" && (
        <AdminCoupons />
      )}

      {tab === "offers" && (
        <AdminAnnouncements />
      )}

      {tab === "wallet" && (
        <AdminUsersWallet />
      )}

      {tab === "inventory" && (
      <>
      <div className="panel mt-20">
        <h3 className="panel-title">
          <PlusIcon size={16} /> Inventory Manager
          <button className="btn btn-emerald btn-sm" style={{ marginLeft: "auto" }} onClick={() => setAddOpen((v) => !v)}>
            {addOpen ? "Close Form" : "Add New Book"}
          </button>
        </h3>

        {addOpen && (
          <div className="fade-in" style={{ borderTop: "1px solid var(--line)", paddingTop: 16, marginTop: 4, marginBottom: 8 }}>
            <h4 style={{ margin: "0 0 14px", fontSize: 13.5 }}>Add a new book — the book code is assigned automatically (BK-{(totalBooks || 0) + 1}+)</h4>
            <BookForm initial={EMPTY_BOOK} onSubmit={addBook} busy={busy} submitLabel="Add to Catalog" />
          </div>
        )}

        <div className="search-bar mt-14" style={{ marginBottom: 12 }}>
          <SearchIcon size={17} />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search inventory by title, author, or code…"
            aria-label="Search inventory"
          />
        </div>

        <div className="inv-filter-row" role="tablist" aria-label="Filter inventory by status">
          {[
            { id: "All", label: `All (${totalBooks})` },
            { id: "Available", label: `Available (${available})` },
            { id: "Sold", label: `Sold (${sold})` },
            { id: "Archived", label: `Archived (${archivedCount})` },
          ].map((f) => (
            <button
              key={f.id}
              type="button"
              role="tab"
              aria-selected={statusFilter === f.id}
              className={`chip-btn ${statusFilter === f.id ? "active" : ""}`}
              onClick={() => setStatusFilter(f.id)}
            >
              {f.label}
            </button>
          ))}
        </div>

        {books === null ? (
          <PanelSkeleton lines={4} />
        ) : filtered.length === 0 ? (
          <div className="empty">
            <div className="empty-title">No books found</div>
            <p>
              {statusFilter === "Archived"
                ? "No archived books right now."
                : "Adjust your search or add your first book."}
            </p>
          </div>
        ) : (
          <div className="inv-table-wrap">
            <table className="inv-table">
              <thead>
                <tr>
                  <th>Book</th>
                  <th>Code</th>
                  <th>Category</th>
                  <th>MRP</th>
                  <th>Price</th>
                  <th>Condition</th>
                  <th>Status</th>
                  <th style={{ textAlign: "right" }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((b) => (
                  <tr key={b.id}>
                    <td>
                      <div className="inv-book-cell">
                        {b.cover_url && <img className="inv-thumb" src={b.cover_url} alt="" />}
                        <div style={{ minWidth: 0 }}>
                          <div className="inv-title">{b.title}</div>
                          <div className="inv-author">{b.author}</div>
                        </div>
                      </div>
                    </td>
                    <td className="inv-code">{b.book_code}</td>
                    <td>{b.category}</td>
                    <td className="muted" style={{ textDecoration: "line-through" }}>{inr(b.printed_mrp)}</td>
                    <td style={{ fontWeight: 700, color: "var(--emerald-deep)" }}>{inr(b.selling_price)}</td>
                    <td>{b.condition_grade}</td>
                    <td>
                      <button
                        className={`status-toggle ${
                          b.status === "Available"
                            ? "available"
                            : b.status === "Archived"
                            ? "archived"
                            : "sold"
                        }`}
                        onClick={() => toggleStatus(b)}
                        aria-label={`Toggle status for ${b.title}`}
                      >
                        {b.status}
                      </button>
                    </td>
                    <td>
                      <div className="row-actions">
                        <button
                          type="button"
                          className="mini-btn"
                          title="Edit book"
                          aria-label={`Edit ${b.title}`}
                          onClick={() => setEditBook(b)}
                        >
                          <EditIcon size={15} />
                        </button>
                        {b.status === "Archived" ? (
                          <button
                            type="button"
                            className="mini-btn restore"
                            title="Restore to Available"
                            aria-label={`Restore ${b.title}`}
                            onClick={() => restoreBook(b)}
                          >
                            <RestoreIcon size={13} />
                            <span>Restore</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            className="mini-btn"
                            title="Archive (hide from storefront)"
                            aria-label={`Archive ${b.title}`}
                            onClick={() => archiveBook(b)}
                          >
                            <ArchiveIcon size={15} />
                          </button>
                        )}
                        <button
                          type="button"
                          className="mini-btn danger"
                          title="Delete permanently"
                          aria-label={`Delete ${b.title}`}
                          onClick={() => requestDelete(b)}
                        >
                          <TrashIcon size={15} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {editBook && (
        <div className="overlay open" onClick={() => setEditBook(null)} role="dialog" aria-modal="true" aria-label={`Edit ${editBook.title}`}>
          <div className="sheet" onClick={(e) => e.stopPropagation()}>
            <div className="sheet-handle" />
            <button className="sheet-close" onClick={() => setEditBook(null)} aria-label="Close">
              <CloseIcon size={17} />
            </button>
            <div className="auth-body">
              <div className="eyebrow">{editBook.book_code}</div>
              <h2 className="auth-title">Edit book details</h2>
              <BookForm
                initial={{ ...EMPTY_BOOK, ...editBook, printed_mrp: String(editBook.printed_mrp), selling_price: String(editBook.selling_price) }}
                onSubmit={saveEdit}
                busy={busy}
                submitLabel="Save Changes"
                onPolishCover={polishBookCover}
                polishing={polishing}
              />
              <div className="edit-book-actions">
                {editBook.status === "Archived" ? (
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    disabled={busy || polishing}
                    onClick={() => restoreBook(editBook)}
                  >
                    <RestoreIcon size={14} /> Restore to Available
                  </button>
                ) : (
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    disabled={busy || polishing}
                    onClick={() => archiveBook(editBook)}
                  >
                    <ArchiveIcon size={14} /> Archive Book
                  </button>
                )}
                <button
                  type="button"
                  className="btn btn-danger-ghost btn-sm"
                  style={{ border: "1px solid rgba(220, 38, 38, 0.35)" }}
                  disabled={busy || polishing}
                  onClick={() => requestDelete(editBook)}
                >
                  <TrashIcon size={14} /> Delete Book
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {deleteTarget && (
        <div
          className="overlay open"
          onClick={() => !deleteBusy && setDeleteTarget(null)}
          role="dialog"
          aria-modal="true"
          aria-label="Confirm permanent delete"
        >
          <div className="sheet auth-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="sheet-handle" />
            <button
              className="sheet-close"
              onClick={() => !deleteBusy && setDeleteTarget(null)}
              aria-label="Close"
            >
              <CloseIcon size={17} />
            </button>
            <div className="auth-body">
              <div className="eyebrow" style={{ color: "var(--danger)" }}>
                Permanent Delete
              </div>
              <h2 className="auth-title">Delete {deleteTarget.book_code || "this book"}?</h2>
              <p className="auth-sub" style={{ marginBottom: 12 }}>
                <strong>{deleteTarget.title}</strong> ({deleteTarget.author})
              </p>
              <p style={{ fontSize: 13.5, color: "var(--ink-soft)", margin: "0 0 14px" }}>
                Are you sure you want to permanently delete this book? This cannot be undone.
              </p>

              {deleteError && (
                <div className="notice" style={{ marginBottom: 14 }}>
                  {deleteError}
                </div>
              )}

              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  style={{ flex: 1 }}
                  disabled={deleteBusy}
                  onClick={() => setDeleteTarget(null)}
                >
                  Cancel
                </button>
                {deleteError && deleteTarget.status !== "Archived" ? (
                  <button
                    type="button"
                    className="btn btn-emerald btn-sm"
                    style={{ flex: 1 }}
                    disabled={deleteBusy}
                    onClick={async () => {
                      await archiveBook(deleteTarget);
                      setDeleteTarget(null);
                      setDeleteError(null);
                    }}
                  >
                    <ArchiveIcon size={14} /> Archive Instead
                  </button>
                ) : (
                  <button
                    type="button"
                    className="btn btn-danger btn-sm"
                    style={{ flex: 1 }}
                    disabled={deleteBusy}
                    onClick={confirmDelete}
                  >
                    {deleteBusy ? "Deleting…" : "Yes, Delete Permanently"}
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
      </>
      )}
    </main>
  );
}
