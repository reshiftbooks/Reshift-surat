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
          {[...new Set([...BOOK_STATUSES, "Archived"])].map((s) => <option key={s}>{s}</option>)}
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
              <div style={{ fontSize: 11.5, marginTop: 3 }}>JPG, PNG or WebP</div>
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
      .in("status", ["Pending Review", "Delist Requested"]);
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
      const apiKey = (process.env.NEXT_PUBLIC_OPENAI_API_KEY || "").trim();
      if (!apiKey) {
        pushToast("Add NEXT_PUBLIC_OPENAI_API_KEY in Vercel first", "error");
        return;
      }

      let imgBlob = form.cover_file || null;
      if (!imgBlob) {
        const sourceUrl =
          (Array.isArray(form.actual_photos) && form.actual_photos[0]) || form.cover_url;
        if (!sourceUrl) {
          pushToast("No cover image found to polish", "error");
          return;
        }
        const imgRes = await fetch(sourceUrl);
        if (!imgRes.ok) throw new Error("Could not load original cover image");
        imgBlob = await imgRes.blob();
      }

      const prompt =
        "Professional e-commerce studio product photograph of this exact book cover. " +
        "Keep the exact title, author name, typography, illustrations, colors, and cover layout identical to the reference image. " +
        "Straighten the book into a clean, centered, upright front-facing angle (3:4 portrait framing) standing slightly angled on a minimal matte pale sage-mint studio surface (#E9F2EE) with a soft natural contact shadow beneath it. " +
        "Remove any hands, fingers, floor, table clutter, glare, harsh reflections, shadows, or surface marks so the book looks crisp, evenly lit, and uniform with a clean e-commerce catalog.";

      const fd = new FormData();
      fd.append("model", "gpt-image-1");
      fd.append("image", imgBlob, "book.jpg");
      fd.append("prompt", prompt);
      fd.append("size", "1024x1536");
      fd.append("quality", "medium");

      const aiRes = await fetch("https://api.openai.com/v1/images/edits", {
        method: "POST",
        headers: { Authorization: `Bearer ${apiKey}` },
        body: fd,
      });

      const aiJson = await aiRes.json();
      if (!aiRes.ok || !aiJson?.data?.[0]?.b64_json) {
        throw new Error(aiJson?.error?.message || "Studio generation failed");
      }

      const byteChars = atob(aiJson.data[0].b64_json);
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

  const toggleStatus = async (book) => {
    const next = book.status === "Available" ? "Sold" : "Available";
    setBooks((bs) => bs.map((b) => (b.id === book.id ? { ...b, status: next } : b)));
    const { error } = await supabase.from("books").update({ status: next }).eq("id", book.id);
    if (error) {
      pushToast(error.message, "error");
      setBooks((bs) => bs.map((b) => (b.id === book.id ? { ...b, status: book.status } : b)));
      return;
    }
    pushToast(`${book.book_code} marked ${next}`, "success");
  };

  const toggleArchive = async (book) => {
    const next = book.status === "Archived" ? "Available" : "Archived";
    setBooks((bs) => bs.map((b) => (b.id === book.id ? { ...b, status: next } : b)));
    const { error } = await supabase.from("books").update({ status: next }).eq("id", book.id);
    if (error) {
      pushToast(error.message, "error");
      loadBooks();
      return;
    }
    pushToast(
      next === "Archived"
        ? `${book.book_code} archived (hidden from buyers)`
        : `${book.book_code} restored to Available`,
      "success"
    );
  };

  const deleteBookPermanently = async (book) => {
    if (typeof window !== "undefined") {
      const ok = window.confirm(
        `Permanently delete "${book.title}" (${book.book_code})?\n\nTip: If you want to bring it back later, use Archive instead.`
      );
      if (!ok) return;
    }
    const { error } = await supabase.from("books").delete().eq("id", book.id);
    if (error) {
      pushToast(error.message, "error");
      return;
    }
    setBooks((bs) => bs.filter((b) => b.id !== book.id));
    pushToast(`${book.book_code} permanently deleted`, "success");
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
  const archived = (books || []).filter((b) => b.status === "Archived").length;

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

      {tab === "requests" && <AdminSellRequests onCountChange={setPendingCount} />}
      {tab === "orders" && <AdminOrders />}
      {tab === "coupons" && <AdminCoupons />}
      {tab === "offers" && <AdminAnnouncements />}
      {tab === "wallet" && <AdminUsersWallet />}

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

            <div className="pill-row" style={{ paddingTop: 6, paddingBottom: 4 }}>
              {["All", "Available", "Sold", "Archived"].map((st) => {
                const cnt =
                  st === "All"
                    ? totalBooks
                    : st === "Available"
                      ? available
                      : st === "Sold"
                        ? sold
                        : archived;
                return (
                  <button
                    key={st}
                    type="button"
                    className={`pill ${statusFilter === st ? "active" : ""}`}
                    onClick={() => setStatusFilter(st)}
                  >
                    {st} ({cnt})
                  </button>
                );
              })}
            </div>

            <div className="search-bar mt-8" style={{ marginBottom: 12 }}>
              <SearchIcon size={17} />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search inventory by title, author, or code…"
                aria-label="Search inventory"
              />
            </div>

            {books === null ? (
              <PanelSkeleton lines={4} />
            ) : filtered.length === 0 ? (
              <div className="empty">
                <div className="empty-title">No books found</div>
                <p>Adjust your search or add your first book.</p>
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
                      <tr key={b.id} style={{ opacity: b.status === "Archived" ? 0.65 : 1 }}>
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
                            className={`status-toggle ${b.status === "Available" ? "available" : "sold"}`}
                            onClick={() => toggleStatus(b)}
                            aria-label={`Toggle status for ${b.title}`}
                          >
                            {b.status}
                          </button>
                        </td>
                        <td>
                          <div className="row-actions" style={{ gap: 6, justifyContent: "flex-end" }}>
                            <button
                              className="mini-btn"
                              aria-label={`Edit ${b.title}`}
                              title="Edit"
                              onClick={() => setEditBook(b)}
                            >
                              <EditIcon size={15} />
                            </button>
                            <button
                              className="mini-btn"
                              title={b.status === "Archived" ? "Unarchive (Make Live)" : "Archive (Hide)"}
                              onClick={() => toggleArchive(b)}
                              style={{ fontSize: 11, padding: "4px 8px" }}
                            >
                              {b.status === "Archived" ? "Restore" : "Archive"}
                            </button>
                            <button
                              className="mini-btn"
                              title="Delete Permanently"
                              onClick={() => deleteBookPermanently(b)}
                              style={{ color: "#dc2626", fontSize: 11, padding: "4px 8px" }}
                            >
                              Del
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
                </div>
              </div>
            </div>
          )}
        </>
      )}
    </main>
  );
}
