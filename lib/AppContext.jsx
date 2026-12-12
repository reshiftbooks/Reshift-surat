"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { useRouter } from "next/navigation";
import { supabase, ADMIN_EMAIL } from "./supabase";

export const AppContext = createContext(null);

export const useApp = () => useContext(AppContext);

const CART_KEY = "reshift_cart_v1";

export function AppProvider({ children }) {
  const router = useRouter();

  // ---- auth state ----
  const [session, setSession] = useState(null);
  const [user, setUser] = useState(null); // auth user
  const [profile, setProfile] = useState(null); // profiles row
  const [authReady, setAuthReady] = useState(false);
  const isAdmin = (user?.email || "").toLowerCase() === ADMIN_EMAIL;

  // ---- cart ----
  const [cart, setCart] = useState([]); // array of book rows
  const [cartOpen, setCartOpen] = useState(false);

  // ---- wishlist ----
  const [wishlist, setWishlist] = useState([]); // array of book rows

  // ---- auth modal ----
  const [authModal, setAuthModal] = useState(null); // null | 'login' | 'signup'
  const pendingActionRef = useRef(null);

  // ---- toasts ----
  const [toasts, setToasts] = useState([]);

  // ---- theme (Light / Dark) ----
  const [theme, setTheme] = useState("light");

  useEffect(() => {
    const saved =
      typeof window !== "undefined" && localStorage.getItem("reshift_theme");
    if (saved === "dark" || saved === "light") {
      setTheme(saved);
      document.documentElement.setAttribute("data-theme", saved);
    }
  }, []);

  const toggleTheme = useCallback(() => {
    setTheme((t) => {
      const next = t === "dark" ? "light" : "dark";
      document.documentElement.setAttribute("data-theme", next);
      localStorage.setItem("reshift_theme", next);
      return next;
    });
  }, []);

  const pushToast = useCallback((message, type = "info") => {
    const id = Math.random().toString(36).slice(2);
    setToasts((t) => [...t, { id, message, type }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 2800);
  }, []);

  // ---- cloud + local cart sync helper ----
  const syncCartIds = useCallback(async (userId, ids) => {
    try {
      localStorage.setItem(CART_KEY, JSON.stringify(ids));
    } catch {}
    if (!userId) return;
    await supabase
      .from("profiles")
      .update({ cart_book_ids: ids })
      .eq("id", userId);
  }, []);

  // ---- cart persistence (syncs across PC & Phone) ----
  const loadCart = useCallback(
    async (userId = null) => {
      let localIds = [];
      try {
        localIds = JSON.parse(localStorage.getItem(CART_KEY) || "[]");
      } catch {
        localIds = [];
      }

      let cloudIds = [];
      if (userId) {
        const { data: prof } = await supabase
          .from("profiles")
          .select("cart_book_ids")
          .eq("id", userId)
          .maybeSingle();
        if (Array.isArray(prof?.cart_book_ids)) {
          cloudIds = prof.cart_book_ids;
        }
      }

      // Use cloud cart as primary source of truth when logged in; merge any offline local items
      const mergedIds = userId
        ? Array.from(new Set([...cloudIds, ...localIds]))
        : localIds;

      if (!mergedIds.length) {
        setCart([]);
        return;
      }

      const { data } = await supabase
        .from("books")
        .select("*")
        .in("id", mergedIds)
        .eq("status", "Available");

      const validBooks = data || [];
      setCart(validBooks);

      const cleanIds = validBooks.map((b) => b.id);
      if (
        userId &&
        (cleanIds.length !== cloudIds.length ||
          cleanIds.some((id, i) => id !== cloudIds[i]))
      ) {
        await syncCartIds(userId, cleanIds);
      }
    },
    [syncCartIds]
  );

  const addToCart = useCallback(
    (book) => {
      if (!session) {
        pendingActionRef.current = { type: "cart", bookId: book.id };
        setAuthModal("signup");
        return;
      }
      setCart((prev) => {
        if (prev.some((b) => b.id === book.id)) return prev;
        const next = [...prev, book];
        syncCartIds(
          session.user.id,
          next.map((b) => b.id)
        );
        return next;
      });
      pushToast(`${book.title} added to cart`, "success");
    },
    [session, pushToast, syncCartIds]
  );

  // ---- wishlist ----
  const loadWishlist = useCallback(async () => {
    const { data, error } = await supabase
      .from("wishlists")
      .select("book:books(*)")
      .order("created_at", { ascending: false });
    if (error) {
      setWishlist([]);
      return;
    }
    setWishlist((data || []).map((r) => r.book).filter(Boolean));
  }, []);

  const toggleWishlist = useCallback(
    async (book) => {
      if (!session) {
        pendingActionRef.current = { type: "wishlist", bookId: book.id };
        setAuthModal("signup");
        return;
      }
      const exists = wishlist.some((b) => b.id === book.id);
      if (exists) {
        setWishlist((w) => w.filter((b) => b.id !== book.id));
        const { error } = await supabase
          .from("wishlists")
          .delete()
          .eq("book_id", book.id);
        if (error) {
          setWishlist((w) => [...w, book]);
          pushToast(error.message, "error");
          return;
        }
        pushToast(`Removed ${book.title} from Saved`, "success");
      } else {
        setWishlist((w) => [book, ...w]);
        const { error } = await supabase
          .from("wishlists")
          .insert({ book_id: book.id });
        if (error) {
          setWishlist((w) => w.filter((b) => b.id !== book.id));
          pushToast(error.message, "error");
          return;
        }
        pushToast(`Saved ${book.title} to your wishlist`, "success");
      }
    },
    [session, wishlist, pushToast]
  );

  const removeFromCart = useCallback(
    (bookId) => {
      setCart((prev) => {
        const next = prev.filter((b) => b.id !== bookId);
        syncCartIds(
          session?.user?.id,
          next.map((b) => b.id)
        );
        return next;
      });
    },
    [session, syncCartIds]
  );

  const clearCart = useCallback(() => {
    setCart([]);
    syncCartIds(session?.user?.id, []);
  }, [session, syncCartIds]);

  // ---- auth flow ----
  const fetchProfile = useCallback(async (userId) => {
    if (!userId) return;
    const { data } = await supabase
      .from("profiles")
      .select("*")
      .eq("id", userId)
      .maybeSingle();
    setProfile(data || null);
  }, []);

  const refreshProfile = useCallback(async () => {
    if (user?.id) {
      await fetchProfile(user.id);
    }
  }, [user, fetchProfile]);

  useEffect(() => {
    let mounted = true;

    supabase.auth.getSession().then(async ({ data }) => {
      if (!mounted) return;
      setSession(data.session || null);
      setUser(data.session?.user || null);
      if (data.session?.user) {
        await fetchProfile(data.session.user.id);
        await loadCart(data.session.user.id);
        await loadWishlist();
      }
      setAuthReady(true);
    });

    const { data: sub } = supabase.auth.onAuthStateChange(
      async (event, newSession) => {
        if (!mounted) return;
        setSession(newSession);
        setUser(newSession?.user || null);
        if (newSession?.user) {
          await fetchProfile(newSession.user.id);
          await loadCart(newSession.user.id);
          await loadWishlist();
        } else {
          setProfile(null);
          setCart([]);
          setWishlist([]);
        }
      }
    );

    return () => {
      mounted = false;
      sub?.subscription?.unsubscribe();
    };
  }, [fetchProfile, loadCart, loadWishlist]);

  // Re-sync cart when switching back to browser tab / phone app
  useEffect(() => {
    if (!user?.id) return;
    const onVisible = () => {
      if (document.visibilityState === "visible") {
        loadCart(user.id);
        fetchProfile(user.id);
      }
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [user, loadCart, fetchProfile]);

  const requireAuth = useCallback(
    (mode, action = null) => {
      if (session) return true;
      pendingActionRef.current = action;
      setAuthModal(mode || "signup");
      return false;
    },
    [session]
  );

  const runPendingAction = useCallback(() => {
    const action = pendingActionRef.current;
    pendingActionRef.current = null;
    if (!action) return;
    if (action.type === "cart" && action.bookId) {
      supabase
        .from("books")
        .select("*")
        .eq("id", action.bookId)
        .maybeSingle()
        .then(({ data }) => {
          if (data) addToCart(data);
        });
    } else if (action.type === "wishlist" && action.bookId) {
      supabase
        .from("books")
        .select("*")
        .eq("id", action.bookId)
        .maybeSingle()
        .then(({ data }) => {
          if (data) toggleWishlist(data);
        });
    } else if (action.type === "navigate" && action.path) {
      router.push(action.path);
    }
  }, [addToCart, toggleWishlist, router]);

  const signOut = useCallback(async () => {
    await supabase.auth.signOut();
    setProfile(null);
    setCart([]);
    setWishlist([]);
    try {
      localStorage.removeItem(CART_KEY);
    } catch {}
    pushToast("Signed out successfully", "success");
  }, [pushToast]);

  const walletBalance = Number(profile?.wallet_balance ?? 0);

  const value = {
    session,
    user,
    profile,
    authReady,
    isAdmin,
    walletBalance,
    fetchProfile,
    refreshProfile,
    cart,
    cartOpen,
    setCartOpen,
    addToCart,
    removeFromCart,
    clearCart,
    wishlist,
    wishlistIds: new Set(wishlist.map((b) => b.id)),
    toggleWishlist,
    authModal,
    setAuthModal,
    requireAuth,
    runPendingAction,
    signOut,
    pushToast,
    toasts,
    theme,
    toggleTheme,
  };

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}
