"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useApp } from "@/lib/AppContext";
import { BrowseIcon, SellIcon, WalletIcon, ProfileIcon } from "./Icons";

const TABS = [
  { href: "/", label: "Browse", Icon: BrowseIcon, protected: false },
  { href: "/sell", label: "Sell Books", Icon: SellIcon, protected: true },
  { href: "/wallet", label: "My Wallet", Icon: WalletIcon, protected: true },
  { href: "/profile", label: "Profile", Icon: ProfileIcon, protected: true },
];

export default function BottomNav() {
  const pathname = usePathname();
  const router = useRouter();
  const { requireAuth, setAuthModal } = useApp();

  const onClick = (e, tab) => {
    if (tab.protected && !requireAuth("signup", { type: "navigate", path: tab.href })) {
      e.preventDefault();
    }
  };

  return (
    <nav className="bottom-nav" aria-label="Tab bar">
      {TABS.map((tab) => {
        const active = pathname === tab.href;
        return (
          <Link
            key={tab.href}
            href={tab.href}
            className={active ? "active" : ""}
            onClick={(e) => onClick(e, tab)}
            aria-current={active ? "page" : undefined}
          >
            <tab.Icon size={21} />
            {tab.label}
          </Link>
        );
      })}
    </nav>
  );
}
