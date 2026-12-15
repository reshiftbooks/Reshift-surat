"use client";

import { createContext, useContext, useState, useEffect, useCallback } from "react";
import { supabase } from "./supabase";

const AppContext = createContext({
  session: null,
  profile: null,
  walletBalance: 0,
  refreshProfile: async () => {},
  authModal: null,
  setAuthModal: () => {},
  cartOpen: false,
  setCartOpen: () => {},
  cart: [],
  setCart: () => {},
  addToCart: () => {},
  removeFromCart: () => {},
  clearCart: () => {},
  signOut: async () => {},
  pushToast: () => {},
});

const getCartStorageKey = (userId) => `reshift_cart_${userId || "guest"}`;

export function AppProvider({ children }) {
  const [session, setSession] = useState(null);
  const [profile, setProfile] = useState(null);
  const [authModal, setAuthModal] = useState(null);
  const [cartOpen, setCartOpen] = useState(false);
  const [cart, setCart] = useState([]);
  const [cartHydratedFor, setCartHydratedFor] = useState(null);
  const [toasts, setToasts] = useState([]);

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
      localStorage.setItem(getCartStorageKey(activeId), JSON.stringify(cart));
    } catch {}
  }, [cart, session?.user?.id, cartHydratedFor]);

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

  const signOut = useCallback(async () => {
    await supabase.auth.signOut();
    setSession(null);
    setProfile(null);
    setCart([]);
    if (typeof window !== "undefined") {
      try {
        localStorage.removeItem(getCartStorageKey("guest"));
      } catch {}
    }
    pushToast("Signed out.", "info");
  }, [pushToast]);

  const safeToasts = Array.isArray(toasts) ? toasts : [];
  const walletBalance = Number(profile?.wallet_balance || 0);

  return (
    <AppContext.Provider
      value={{
        session,
        profile,
        walletBalance,
        refreshProfile: () => (session?.user?.id ? loadProfile(session.user.id) : Promise.resolve()),
        authModal,
        setAuthModal,
        cartOpen,
        setCartOpen,
        cart: Array.isArray(cart) ? cart : [],
        setCart,
        addToCart,
        removeFromCart,
        clearCart,
        signOut,
        pushToast,
      }}
    >
      {children}

      {safeToasts.length > 0 && (
        <div
          style={{
            position: "fixed",
            bottom: 20,
            left: "50%",
            transform: "translateX(-50%)",
            zIndex: 9999,
            display: "flex",
            flexDirection: "column",
            gap: 8,
            width: "min(92vw, 420px)",
            pointerEvents: "none",
          }}
        >
          {safeToasts.map((t) => (
            <div
              key={t.id}
              style={{
                padding: "11px 14px",
                borderRadius: 10,
                fontSize: 13,
                fontWeight: 600,
                color: "#ffffff",
                background:
                  t.type === "error"
                    ? "#dc2626"
                    : t.type === "success"
                      ? "#059669"
                      : "#111827",
                boxShadow: "0 8px 24px rgba(0,0,0,0.18)",
              }}
            >
              {t.message}
            </div>
          ))}
        </div>
      )}
    </AppContext.Provider>
  );
}

export function useApp() {
  const ctx = useContext(AppContext);
  return ctx || {};
}
