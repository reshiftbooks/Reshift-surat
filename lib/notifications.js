import { inr } from "./constants";

export const STORE_URL = "https://reshift-surat.vercel.app";

const SR_META_SEP = "\n||RS_META:";

export function buildWaLink(mobile, text) {
  const clean = String(mobile || "").replace(/\D/g, "").slice(-10);
  if (clean.length !== 10 || !text) return null;
  return `https://api.whatsapp.com/send?phone=91${clean}&text=${encodeURIComponent(text)}`;
}

export function formatOrderCode(orderCode) {
  const clean = String(orderCode || "").trim().replace(/^#/, "");
  return clean ? `#${clean}` : "#ORD";
}

export function formatOrderAddress(addr) {
  if (!addr) return "Surat";
  const streetParts = [addr.house, addr.apartment, addr.street]
    .map((s) => String(s || "").trim())
    .filter(Boolean);
  const cityPart = addr.area ? `${addr.area}, Surat` : "Surat";
  const base = [...streetParts, cityPart].filter(Boolean).join(", ");
  return addr.pincode ? `${base} — ${addr.pincode}` : base;
}

// 1. Order Confirmed (WhatsApp + In-App Bell)
export function buildOrderConfirmedMessage(order, buyerName) {
  const code = formatOrderCode(order?.order_code);
  const name = String(buyerName || "").trim() || "there";
  const items = Array.isArray(order?.items) ? order.items : [];
  const bookLines = items.map((it) => `• ${it.title}`).join("\n");
  const payable = Number(order?.payable || 0);
  const totalLine =
    payable > 0
      ? `Total: ${inr(payable)} (Cash / UPI on delivery)`
      : `Total: ₹0 (Paid via ReShift Wallet)`;

  return (
    `Order Confirmed · ${code}\n\n` +
    `Hi ${name}, your order is confirmed.\n\n` +
    `Books:\n${bookLines}\n\n` +
    `${totalLine}\n` +
    `Delivery: Expected within 5–7 working days\n` +
    `We will update you before dispatch.\n\n` +
    `View order: Profile > My Orders\n` +
    `Cancel window: Within 2 hours if needed\n` +
    `— ReShift`
  );
}

// 2. Out for Delivery (WhatsApp — uses "tomorrow")
export function buildOutForDeliveryMessage(order, buyerName) {
  const code = formatOrderCode(order?.order_code);
  const name = String(buyerName || "").trim() || "there";
  const items = Array.isArray(order?.items) ? order.items : [];
  const bookLines = items.map((it) => `• ${it.title}`).join("\n");
  const payable = Number(order?.payable || 0);
  const payLine =
    payable > 0
      ? `Payable: ${inr(payable)} (Cash / UPI on delivery)`
      : `Payable: ₹0 (Paid via ReShift Wallet)`;
  const address = formatOrderAddress(order?.address);

  return (
    `Out for Delivery · ${code}\n\n` +
    `Hi ${name}, your ReShift order will be out for delivery tomorrow:\n` +
    `${bookLines}\n\n` +
    `${payLine}\n` +
    `Address: ${address}\n\n` +
    `Please keep the amount ready. Reply if unavailable.\n` +
    `— ReShift`
  );
}

// 3. Order Delivered (WhatsApp — warm thank you, no 15-20d / no review ask)
export function buildOrderDeliveredMessage(order, buyerName) {
  const code = formatOrderCode(order?.order_code);
  const name = String(buyerName || "").trim() || "there";

  return (
    `Delivered · ${code}\n\n` +
    `Thank you ${name}, your order has been delivered. Happy reading!\n\n` +
    `Once you finish reading, you can resell your book back to us via Profile > My Orders > Resell.\n` +
    `— ReShift`
  );
}

// 4. Seller Books Approved (Batch WhatsApp + In-App Bell)
export function buildBooksApprovedMessage(books, sellerName) {
  const name = String(sellerName || "").trim() || "there";
  const list = Array.isArray(books) ? books : [];
  const lines = list
    .map((b) => `• ${b.title} — Payout: ${inr(b.payout || 0)}`)
    .join("\n");

  return (
    `Books Approved · ReShift\n\n` +
    `Hi ${name}, your approved books are now live on ReShift:\n` +
    `${lines}\n\n` +
    `We will notify you when a buyer orders or when pickup is scheduled.\n` +
    `— ReShift`
  );
}

// 5. Out for Pickup (WhatsApp — specific books only, "tomorrow" default or "today")
export function buildPickupUpdateMessage(books, sellerName, pickupDay = "tomorrow") {
  const name = String(sellerName || "").trim() || "there";
  const dayWord = pickupDay === "today" ? "today" : "tomorrow";
  const list = Array.isArray(books) ? books : [];
  const bookWord = list.length > 1 ? "books" : "book";
  const lines = list.map((b) => `• ${b.title}`).join("\n");
  const totalPayout = list.reduce((sum, b) => sum + Number(b.payout || 0), 0);
  const allWallet =
    list.length > 0 &&
    list.every((b) => b.payout_mode === "wallet" || b.is_buyback);
  const modeLabel = allWallet ? "ReShift Wallet on pickup" : "Cash / UPI on pickup";

  return (
    `Pickup Update · ReShift\n\n` +
    `Hi ${name}, we will pick up your ${bookWord} ${dayWord}:\n` +
    `${lines}\n\n` +
    `Expected Payout: ${inr(totalPayout)} (${modeLabel})\n\n` +
    `Tip: Agar aapko koi book order karni ho toh reply kar dena, pickup ke saath delivery bhi ho jayegi!\n` +
    `Browse books: ${STORE_URL}\n\n` +
    `Please keep the ${bookWord} ready. Reply if unavailable.\n` +
    `— ReShift`
  );
}

// 6. Pickup Completed (WhatsApp)
export function buildPickupCompletedMessage(sellerName) {
  const name = String(sellerName || "").trim() || "there";

  return (
    `Pickup Completed · ReShift\n\n` +
    `Thank you ${name}, your book pickup is complete and your payout has been settled.\n\n` +
    `Whenever you want to buy or sell more books, visit: ${STORE_URL}\n` +
    `— ReShift`
  );
}

// ---- Lossless metadata helpers stored cleanly in sell_requests.admin_note ----
export function parseSrNote(raw) {
  const str = String(raw || "");
  const idx = str.indexOf(SR_META_SEP);
  if (idx === -1) {
    return { text: str.trim(), meta: {} };
  }
  const text = str.slice(0, idx).trim();
  const jsonPart = str.slice(idx + SR_META_SEP.length).trim();
  try {
    const meta = JSON.parse(jsonPart);
    return { text, meta: meta && typeof meta === "object" ? meta : {} };
  } catch {
    return { text: str.trim(), meta: {} };
  }
}

export function stripSrMeta(raw) {
  return parseSrNote(raw).text;
}

export function encodeSrNote(humanText, metaPatch = {}, existingRaw = "") {
  const parsed = parseSrNote(existingRaw);
  const cleanText =
    humanText !== undefined && humanText !== null
      ? String(humanText).trim()
      : parsed.text;
  const mergedMeta = { ...parsed.meta, ...metaPatch };
  const hasMeta = Object.keys(mergedMeta).some(
    (k) => mergedMeta[k] !== undefined && mergedMeta[k] !== null && mergedMeta[k] !== ""
  );
  if (!hasMeta) return cleanText || null;
  const cleanMeta = {};
  Object.keys(mergedMeta).forEach((k) => {
    if (mergedMeta[k] !== undefined && mergedMeta[k] !== null && mergedMeta[k] !== "") {
      cleanMeta[k] = mergedMeta[k];
    }
  });
  return `${cleanText}${SR_META_SEP}${JSON.stringify(cleanMeta)}`;
}

// ---- Local duplicate-send tracking for order WhatsApp messages ----
const ORDER_SENT_KEY = "reshift_order_wa_sent_v1";

export function readOrderSentMap() {
  if (typeof window === "undefined") return {};
  try {
    return JSON.parse(localStorage.getItem(ORDER_SENT_KEY) || "{}") || {};
  } catch {
    return {};
  }
}

export function markOrderStageSent(orderId, stageKey) {
  if (typeof window === "undefined" || !orderId || !stageKey) return {};
  const prev = readOrderSentMap();
  const next = {
    ...prev,
    [orderId]: {
      ...(prev[orderId] || {}),
      [stageKey]: new Date().toISOString(),
    },
  };
  try {
    localStorage.setItem(ORDER_SENT_KEY, JSON.stringify(next));
  } catch {}
  return next;
}
