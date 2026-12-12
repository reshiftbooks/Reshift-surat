"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { inr } from "@/lib/constants";
import { useApp } from "@/lib/AppContext";
import { WalletIcon, SearchIcon, CartIcon, SunIcon, MoonIcon, HeartIcon, CloseIcon } from "./Icons";
import WishlistDrawer from "./WishlistDrawer";
import AnnouncementsDrawer from "./AnnouncementsDrawer";

const NAV = [
  { href: "/", label: "Browse" },
  { href: "/sell", label: "Sell Books" },
  { href: "/wallet", label: "My Wallet" },
  { href: "/profile", label: "Profile" },
];

export default function Header() {
  const router = useRouter();
  const pathname = usePathname();
  const { walletBalance, cart, setCartOpen, wishlist, isAdmin, theme, toggleTheme } = useApp();
  const [wishOpen, setWishOpen] = useState(false);
  const [annOpen, setAnnOpen] = useState(false);
  const [hasUnreadAnn, setHasUnreadAnn] = useState(false);
  const [banner, setBanner] = useState(null);

  useEffect(() => {
    supabase
      .from("announcements")
      .select("*")
      .eq("active", true)
      .eq("show_banner", true)
      .order("starts_at", { ascending: false })
      .then(({ data }) => {
        const now = Date.now();
        const latest = (data || []).find((a) => {
          const startOk = !a.starts_at || new Date(a.starts_at).getTime() <= now;
          const endOk = !a.ends_at || new Date(a.ends_at).getTime() > now;
          return startOk && endOk;
        });
        if (!latest) return;
        const key = `reshift_bnr_v2_${latest.id}`;
        const views = Number(localStorage.getItem(key) || 0);
        if (views < 3) {
          localStorage.setItem(key, String(views + 1));
          setBanner(latest);
        }
      });
  }, []);

  const dismissBanner = () => {
    if (banner) {
      localStorage.setItem(`reshift_bnr_v2_${banner.id}`, "99");
      setBanner(null);
    }
  };

  const openBannerDetails = () => {
    dismissBanner();
    setAnnOpen(true);
  };

  const onBrowse = pathname === "/";

  const triggerSearch = () => {
    if (onBrowse) {
      const el = document.getElementById("catalog-search");
      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "center" });
        setTimeout(() => el.querySelector("input")?.focus(), 350);
      }
    } else {
      router.push("/?focus=search");
    }
  };

  return (
    <>
      <header className="header">
        {banner && (
          <div
            style={{
              background: "var(--emerald-deep, #065f46)",
              color: "#ffffff",
              fontSize: 12.5,
              padding: "7px 14px",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              gap: 10,
              width: "100%",
            }}
          >
            <button
              type="button"
              onClick={openBannerDetails}
              style={{
                background: "none",
                border: "none",
                color: "#ffffff",
                padding: 0,
                cursor: "pointer",
                textAlign: "left",
                lineHeight: 1.35,
              }}
            >
              <strong style={{ marginRight: 6 }}>🎉 {banner.tag}:</strong>
              <span>{banner.title}</span>
              <span style={{ textDecoration: "underline", marginLeft: 8, fontWeight: 600 }}>Details</span>
            </button>
            <button
              type="button"
              onClick={dismissBanner}
              aria-label="Close announcement banner"
              style={{
                background: "rgba(255,255,255,0.18)",
                border: "none",
                color: "#ffffff",
                width: 22,
                height: 22,
                borderRadius: "50%",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                cursor: "pointer",
                flexShrink: 0,
              }}
            >
              <CloseIcon size={13} />
            </button>
          </div>
        )}

        <div className="header-inner">
          <Link href="/" className="wordmark" aria-label="ReShift home">
            ReShift<span className="dot" />
          </Link>

          <nav className="header-links" aria-label="Primary">
            {NAV.map((n) => (
              <Link key={n.href} href={n.href} className={pathname === n.href ? "active" : ""}>
                {n.label}
              </Link>
            ))}
            {isAdmin && (
              <Link href="/admin" className={pathname === "/admin" ? "active" : ""}>
                Admin
              </Link>
            )}
          </nav>

          <div className="header-spacer" />

          <button className="wallet-pill" onClick={() => router.push("/wallet")} aria-label="Wallet balance">
            <WalletIcon size={16} />
            <span className="amt">{inr(walletBalance)}</span>
          </button>

          <button
            className="icon-btn"
            onClick={() => setAnnOpen(true)}
            aria-label="Offers and updates"
            title="Offers & Updates"
            style={{ position: "relative" }}
          >
            <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
              <path d="M13.73 21a2 2 0 0 1-3.46 0" />
            </svg>
            {hasUnreadAnn && (
              <span
                style={{
                  position: "absolute",
                  top: 6,
                  right: 6,
                  width: 8,
                  height: 8,
                  borderRadius: "50%",
                  background: "#ef4444",
                }}
              />
            )}
          </button>

          <button
            className="icon-btn theme-toggle"
            onClick={toggleTheme}
            aria-label={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
            title={theme === "dark" ? "Light theme" : "Dark theme"}
          >
            {theme === "dark" ? <SunIcon size={19} /> : <MoonIcon size={19} />}
          </button>

          <button className="icon-btn" onClick={triggerSearch} aria-label="Search books">
            <SearchIcon size={19} />
          </button>

          <button
            className="icon-btn"
            onClick={() => setWishOpen(true)}
            aria-label={`Saved books, ${wishlist?.length || 0} items`}
            title="Saved Books"
          >
            <HeartIcon size={19} />
            {(wishlist?.length || 0) > 0 && <span className="badge-count">{wishlist.length}</span>}
          </button>

          <button
            className="icon-btn"
            onClick={() => setCartOpen(true)}
            aria-label={`Cart, ${cart.length} items`}
          >
            <CartIcon size={19} />
            {cart.length > 0 && <span className="badge-count">{cart.length}</span>}
          </button>
        </div>
      </header>

      <WishlistDrawer open={wishOpen} onClose={() => setWishOpen(false)} />
      <AnnouncementsDrawer open={annOpen} onClose={() => setAnnOpen(false)} onUnreadChange={setHasUnreadAnn} />
    </>
  );
}
