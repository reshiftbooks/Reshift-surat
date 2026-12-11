"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { useApp } from "@/lib/AppContext";
import { inr, MIN_ORDER_TOTAL, SURAT_AREAS, PINCODE_RE, DELIVERY_NOTE } from "@/lib/constants";
import {
  CartIcon,
  CloseIcon,
  SavingsIcon,
  ShieldIcon,
  PinIcon,
  WalletIcon,
  CheckIcon,
} from "./Icons";

const EMPTY_ADDR = { house: "", apartment: "", street: "", area: "Varachha", pincode: "" };

export default function CartDrawer() {
  const {
    cartOpen,
    setCartOpen,
    cart,
    removeFromCart,
    clearCart,
    session,
    walletBalance,
    setAuthModal,
    pushToast,
  } = useApp();
  const router = useRouter();

  const [checkoutView, setCheckoutView] = useState(false);
  const [address, setAddress] = useState(null);
  const [addrForm, setAddrForm] = useState(EMPTY_ADDR);
  const [showAddrForm, setShowAddrForm] = useState(false);
  const [useWallet, setUseWallet] = useState(false);
  const [placing, setPlacing] = useState(false);
  const [placed, setPlaced] = useState(null);
  const [couponInput, setCouponInput] = useState("");
  const [coupon, setCoupon] = useState(null);
  const
