"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { inr } from "@/lib/constants";
import { useApp } from "@/lib/AppContext";
import { WalletIcon, SearchIcon, CartIcon, HeartIcon, CloseIcon } from "./Icons";
import WishlistDrawer from "./WishlistDrawer";
import AnnouncementsDrawer from "./AnnouncementsDrawer";

const NAV = [
  { href: "/", label: "Browse" },
  { href: "/sell", label: "Sell Books" },
  { href: "/wallet", label: "My Wallet" },
  { href: "/profile", label: "Profile" },
];

const countedBannerIds = new Set();

function getBannerKey(item) {
  return `reshift_bnr_v3_${item.id}_${item.starts_at || item.created_at || ""}`;
}

export default function Header() {
  const router = useRouter();
  const pathname = usePathname();
  const { walletBalance, cart, setCartOpen, wishlist, isAdmin } = useApp();
  const [wishOpen, setWishOpen] = useState(false);
  const [annOpen, setAnnOpen] = useState(false);
  const [unreadAnnCount, setUnreadAnnCount] = useState(0);
  const [banner, setBanner] = useState(null);

  const isAdminRoute = pathname?.startsWith("/admin");

  useEffect(() => {
    if (isAdminRoute) {
      setBanner(null);
      return;
    }

    let active = true;

    const loadBanner = () => {
      supabase
        .from("announcements")
        .select("*")
        .eq("active", true)
        .eq("show_banner", true)
        .order("starts_at", { ascending: false })
        .then(({ data, error }) => {
          if (!active || error) return;
          const now = Date.now();
          const latest = (data || []).find((a) => {
            const startTs = a.starts_at ? new Date(a.starts_at).getTime() : 0;
            const endTs = a.ends_at ? new Date(a.ends_at).getTime() : Infinity;
            const startOk = !a.starts_at || (!Number.isNaN(startTs) && startTs <= now + 5000);
            const endOk = !a.ends_at || (!Number.isNaN(endTs) && endTs > now);
            return startOk && endOk;
          });
          if (!latest) {
            setBanner(null);
            return;
          }

          const key = getBannerKey(latest);
          try {
            const views = Number(localStorage.getItem(key) || 0);
            if (!countedBannerIds.has(key)) {
              if (views >= 2) {
                setBanner(null);
                return;
              }
              countedBannerIds.add(key);
              localStorage.setItem(key, String(views + 1));
            } else if (views >= 99) {
              setBanner(null);
              return;
            }
            setBanner(latest);
          } catch {
            setBanner(latest);
          }
        })
        .catch(() => {});
    };

    loadBanner();

    const onAnnUpdate = () => loadBanner();
    const onVisible = () => {
      if (document.visibilityState === "visible") loadBanner();
    };
    window.addEventListener("reshift:announcements-updated", onAnnUpdate);
    document.addEventListener("visibilitychange", onVisible);

    const channel = supabase
      .channel("announcements-banner-sync")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "announcements" },
        () => loadBanner()
      )
      .subscribe();

    return () => {
      active = false;
      window.removeEventListener("reshift:announcements-updated", onAnnUpdate);
      document.removeEventListener("visibilitychange", onVisible);
      supabase.removeChannel(channel);
    };
  }, [isAdminRoute, pathname]);

  const dismissBanner = () => {
    if (banner) {
      try {
        localStorage.setItem(getBannerKey(banner), "99");
      } catch {}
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
            role="region"
            aria-label="Announcement banner"
            style={{
              background: "linear-gradient(90deg, #065f46 0%, #047857 100%)",
              color: "#ffffff",
              fontSize: 12.5,
              borderBottom: "1px solid rgba(255,255,255,0.12)",
              width: "100%",
            }}
          >
            <div
              style={{
                maxWidth: 1120,
                margin: "0 auto",
                padding: "8px 16px",
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 10,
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
                  display: "flex",
                  alignItems: "center",
                  flexWrap: "wrap",
                  gap: "6px 8px",
                  flex: 1,
                  minWidth: 0,
                }}
              >
                <span
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 4,
                    background: "rgba(255,255,255,0.18)",
                    padding: "2px 8px",
                    borderRadius: 999,
                    fontSize: 11,
                    fontWeight: 700,
                    letterSpacing: "0.02em",
                    whiteSpace: "nowrap",
                  }}
                >
                  🎉 {banner.tag || "Offer"}
                </span>
                <span style={{ fontWeight: 600 }}>{banner.title}</span>
                <span
                  style={{
                    textDecoration: "underline",
                    textUnderlineOffset: 2,
                    fontWeight: 700,
                    fontSize: 12,
                    color: "#d1fae5",
                    whiteSpace: "nowrap",
                  }}
                >
                  Details →
                </span>
              </button>
              <button
                type="button"
                onClick={dismissBanner}
                aria-label="Close announcement banner"
                title="Dismiss"
                style={{
                  background: "rgba(255,255,255,0.18)",
                  border: "none",
                  color: "#ffffff",
                  width: 24,
                  height: 24,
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
            aria-label={`Offers and updates${unreadAnnCount > 0 ? `, ${unreadAnnCount} new` : ""}`}
            title="Offers & Updates"
            style={{ position: "relative" }}
          >
            <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
              <path d="M13.73 21a2 2 0 0 1-3.46 0" />
            </svg>
            {unreadAnnCount > 0 && (
              <span
                className="badge-count"
                style={{ background: "#ef4444" }}
              >
                {unreadAnnCount > 9 ? "9+" : unreadAnnCount}
              </span>
            )}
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
      <AnnouncementsDrawer
        open={annOpen}
        onClose={() => setAnnOpen(false)}
        onUnreadChange={(hasUnread, count = 0) => setUnreadAnnCount(hasUnread ? (count || 1) : 0)}
      />
    </>
  );
}
