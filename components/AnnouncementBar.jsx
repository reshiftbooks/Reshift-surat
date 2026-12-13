"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { supabase } from "@/lib/supabase";

const STORAGE_KEY = "reshift_announcement_v1";

export default function AnnouncementBar() {
  const [banner, setBanner] = useState(null);

  useEffect(() => {
    let alive = true;

    const loadBanner = async () => {
      // 1. Try Supabase site_settings / announcements table if present
      const { data, error } = await supabase
        .from("coupons")
        .select("code, discount_amount, min_order, active, is_public")
        .eq("active", true)
        .eq("is_public", true)
        .order("created_at", { ascending: false })
        .limit(1);

      if (!alive) return;

      // Check local/admin custom announcement first
      try {
        const custom = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null");
        if (custom && custom.active && custom.text) {
          setBanner(custom);
          return;
        }
      } catch {}

      if (!error && data && data.length > 0) {
        const c = data[0];
        setBanner({
          active: true,
          text: `Use code ${c.code} for ₹${c.discount_amount} off on orders above ₹${c.min_order} · Free Surat doorstep delivery!`,
          href: "/",
          cta: "Browse Books",
        });
      }
    };

    loadBanner();

    const onUpdate = () => loadBanner();
    window.addEventListener("reshift_announcement_updated", onUpdate);
    return () => {
      alive = false;
      window.removeEventListener("reshift_announcement_updated", onUpdate);
    };
  }, []);

  if (!banner || !banner.active || !banner.text) return null;

  return (
    <div
      role="region"
      aria-label="Store announcement"
      style={{
        background: "var(--emerald-deep, #134e3a)",
        color: "#ffffff",
        fontSize: 12.5,
        fontWeight: 500,
        padding: "7px 14px",
        textAlign: "center",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        gap: 10,
        flexWrap: "wrap",
        position: "relative",
        zIndex: 35,
      }}
    >
      <span>{banner.text}</span>
      {banner.cta && (
        <Link
          href={banner.href || "/"}
          style={{
            color: "#ffffff",
            fontWeight: 700,
            textDecoration: "underline",
            whiteSpace: "nowrap",
          }}
        >
          {banner.cta} →
        </Link>
      )}
    </div>
  );
}
