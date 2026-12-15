"use client";

import { createContext, useContext, useState, useEffect, useCallback, useMemo } from "react";
import { supabase } from "./supabase";

const ADMIN_EMAILS = ["reshiftbooks@gmail.com"];

const getCartStorageKey = (userId) => `reshift_cart_${userId || "guest"}`;
const getWishStorageKey = (userId) => `reshift_wish_${userId || "guest"}`;

const AppContext = createContext({
  session: null,
  profile: null,
  isAdmin: false,
  walletBalance: 0,
  refreshProfile: async () => {},
  authModal: null,
  setAuthModal: () => {},
  requireAuth: () => false,
  cartOpen: false,
  setCartOpen: () => {},
  cart: [],
  setCart: () => {},
  addToCart: () => {},
  removeFromCart: () => {},
  clearCart: () => {},
  wishlist: [],
  wishlistIds: new Set(),
  toggleWishlist: () => {},
  toasts: [],
  pushToast: () => {},
  dismissToast: () => {},
  signOut: async () => {},
});

export function AppProvider({ children }) {
  const [session, setSession] = useState(null);
  const [profile, setProfile] = useState(null);
  const [authModal, setAuthModal] = useState(null);
  const [cartOpen, setCartOpen] = useState(false);
  const [cart, setCart] = useState([]);
  const [cartHydratedFor, setCartHydratedFor] = useState(null);
  const [wishlist, setWishlist] = useState([]);
  const [wishHydratedFor, setWishHydratedFor] = useState(null);
  const [toasts, setToasts] = useState([]);

  const dismissToast = useCallback((id) => {
    setToasts((prev) => (Array.isArray(prev) ? prev.filter((t) => t.id !== id) : []));
  }, []);

  const pushToast = useCallback((message, type = "info") => {
    const id = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...(Array.isArray(prev) ? prev : []), { id, message, type }]);
    setTimeout(() => {
      setToasts((prev) => (Array.isArray(prev) ? prev.filter((t) => t.id !== id) : []));
    }, 3500);
  }, []);

  const loadProfile = useCallback(async (userId) => {
    if (!userId) {
      setProfile(null);
      return;
    }
    const { data } = await supabase
      .from("profiles")
      .select("*")
      .eq("id", userId)
      .single();
    setProfile(data || null);
  }, []);

  const requireAuth = useCallback(
    (mode = "login") => {
      if (session?.user?.id) return true;
      setAuthModal(mode || "login");
      return false;
    },
    [session]
  );

  useEffect(() => {
    let active = true;

    supabase.auth.getSession().then(({ data }) => {
      if (!active) return;
      const sess = data?.session || null;
      setSession(sess);
      if (sess?.user?.id) {
        loadProfile(sess.user.id);
      }
    });

    const { data: sub } = supabase.auth.onAuthStateChange((event, nextSession) => {
      if (!active) return;
      setSession(nextSession || null);

      if (event === "SIGNED_OUT" || !nextSession?.user?.id) {
        setProfile(null);
        setCart([]);
        setWishlist([]);
        if (typeof window !== "undefined") {
          try {
            localStorage.removeItem(getCartStorageKey("guest"));
          } catch {}
        }
      } else if (event === "SIGNED_IN" || event === "USER_UPDATED" || event === "TOKEN_REFRESHED") {
        loadProfile(nextSession.user.id);
      }
    });

    return () => {
      active = false;
      sub?.subscription?.unsubscribe();
    };
  }, [loadProfile]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const activeId = session?.user?.id || "guest";
    try {
      const raw = localStorage.getItem(getCartStorageKey(activeId));
      const parsed = raw ? JSON.parse(raw) : [];
      setCart(Array.isArray(parsed) ? parsed : []);
    } catch {
      setCart([]);
    }
    setCartHydratedFor(activeId);
  }, [session?.user?.id]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const activeId = session?.user?.id || "guest";
    if (cartHydratedFor !== activeId) return;
    try {
      localStorage.setItem(
        getCartStorageKey(activeId),
        JSON.stringify(Array.isArray(cart) ? cart : [])
      );
    } catch {}
  }, [cart, session?.user?.id, cartHydratedFor]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const activeId = session?.user?.id || "guest";
    try {
      const raw = localStorage.getItem(getWishStorageKey(activeId));
      const parsed = raw ? JSON.parse(raw) : [];
      setWishlist(Array.isArray(parsed) ? parsed : []);
    } catch {
      setWishlist([]);
    }
    setWishHydratedFor(activeId);
  }, [session?.user?.id]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const activeId = session?.user?.id || "guest";
    if (wishHydratedFor !== activeId) return;
    try {
      localStorage.setItem(
        getWishStorageKey(activeId),
        JSON.stringify(Array.isArray(wishlist) ? wishlist : [])
      );
    } catch {}
  }, [wishlist, session?.user?.id, wishHydratedFor]);

  const addToCart = useCallback(
    (book) => {
      if (!book?.id) return;
      setCart((prev) => {
        const list = Array.isArray(prev) ? prev : [];
        const exists = list.some((item) => item.id === book.id);
        if (exists) {
          pushToast("Book is already in your cart.", "info");
          return list;
        }
        pushToast(`Added "${book.title}" to cart.`, "success");
        return [...list, book];
      });
    },
    [pushToast]
  );

  const removeFromCart = useCallback((bookId) => {
    setCart((prev) => (Array.isArray(prev) ? prev.filter((item) => item.id !== bookId) : []));
  }, []);

  const clearCart = useCallback(() => {
    setCart([]);
    if (typeof window !== "undefined") {
      const activeId = session?.user?.id || "guest";
      try {
        localStorage.removeItem(getCartStorageKey(activeId));
        localStorage.removeItem(getCartStorageKey("guest"));
      } catch {}
    }
  }, [session?.user?.id]);

  const toggleWishlist = useCallback(
    (book) => {
      if (!book?.id) return;
      setWishlist((prev) => {
        const list = Array.isArray(prev) ? prev : [];
        const exists = list.some((item) => item.id === book.id);
        if (exists) {
          pushToast(`Removed "${book.title}" from saved books.`, "info");
          return list.filter((item) => item.id !== book.id);
        }
        pushToast(`Saved "${book.title}" to wishlist.`, "success");
        return [...list, book];
      });
    },
    [pushToast]
  );

  const signOut = useCallback(async () => {
    await supabase.auth.signOut();
    setSession(null);
    setProfile(null);
    setCart([]);
    setWishlist([]);
    if (typeof window !== "undefined") {
      try {
        localStorage.removeItem(getCartStorageKey("guest"));
      } catch {}
    }
    pushToast("Signed out.", "info");
  }, [pushToast]);

  const safeToasts = Array.isArray(toasts) ? toasts : [];
  const safeCart = Array.isArray(cart) ? cart : [];
  const safeWishlist = Array.isArray(wishlist) ? wishlist : [];
  const wishlistIds = useMemo(
    () => new Set(safeWishlist.map((item) => item?.id).filter(Boolean)),
    [safeWishlist]
  );
  const walletBalance = Number(profile?.wallet_balance || 0);
  const emailLower = (session?.user?.email || "").toLowerCase();
  const isAdmin = Boolean(
    profile?.is_admin === true ||
      profile?.role === "admin" ||
      ADMIN_EMAILS.includes(emailLower)
  );

  return (
    <AppContext.Provider
      value={{
        session,
        profile,
        isAdmin,
        walletBalance,
        refreshProfile: () => (session?.user?.id ? loadProfile(session.user.id) : Promise.resolve()),
        authModal,
        setAuthModal,
        requireAuth,
        cartOpen,
        setCartOpen,
        cart: safeCart,
        setCart,
        addToCart,
        removeFromCart,
        clearCart,
        wishlist: safeWishlist,
        wishlistIds,
        toggleWishlist,
        toasts: safeToasts,
        pushToast,
        dismissToast,
        signOut,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useApp() {
  const ctx = useContext(AppContext);
  return ctx || {
    session: null,
    profile: null,
    isAdmin: false,
    walletBalance: 0,
    refreshProfile: async () => {},
    authModal: null,
    setAuthModal: () => {},
    requireAuth: () => false,
    cartOpen: false,
    setCartOpen: () => {},
    cart: [],
    setCart: () => {},
    addToCart: () => {},
    removeFromCart: () => {},
    clearCart: () => {},
    wishlist: [],
    wishlistIds: new Set(),
    toggleWishlist: () => {},
    toasts: [],
    pushToast: () => {},
    dismissToast: () => {},
    signOut: async () => {},
  };
}
