export const CATEGORIES = [
  { id: "All Books", label: "All", value: null },
  { id: "Self-Help", label: "Self-Help", value: "Self-Help" },
  { id: "Finance", label: "Finance", value: "Finance" },
  { id: "Business", label: "Business", value: "Business" },
  { id: "Psychology", label: "Psychology", value: "Psychology" },
  { id: "Biography", label: "Biography", value: "Biography" },
  { id: "Novel / Fiction", label: "Novel / Fiction", value: "Novel / Fiction" },
  { id: "Stories / Literature", label: "Stories / Literature", value: "Stories / Literature" },
  { id: "Philosophy", label: "Philosophy", value: "Philosophy" },
  { id: "Bestsellers", label: "Bestsellers", value: "__bestseller__" },
  { id: "Saved", label: "Saved", value: "__saved__" },
  { id: "Recently Sold", label: "Recently Sold", value: "__sold__" },
];

export const BOOK_CATEGORIES = [
  "Self-Help",
  "Finance",
  "Business",
  "Psychology",
  "Biography",
  "Novel / Fiction",
  "Stories / Literature",
  "Philosophy",
];

export const LANGUAGES = ["English", "Hindi", "Gujarati"];

// Google Books `langRestrict` codes for the sell-flow autocomplete.
export const GOOGLE_LANG_CODE = { English: "en", Hindi: "hi", Gujarati: "gu" };

export const SURAT_AREAS = [
  "Varachha",
  "Kapodra",
  "Adajan",
  "Vesu",
  "Katargam",
  "Piplod",
  "City Light",
  "Pal",
  "Udhna",
  "Other",
];

export const CONDITION_GRADES = ["Mint", "Good", "Fair"];

export const BOOK_STATUSES = ["Available", "Sold"];

export const ORDER_STATUSES = [
  "Order Placed",
  "Out for Delivery",
  "Delivered",
  "Cancelled",
];

// Standard delivery promise shown across the app.
export const DELIVERY_NOTE =
  "Delivery in 5–7 working days (we will confirm your slot on WhatsApp)";

// Catalog sort options.
export const SORT_OPTIONS = [
  { id: "newest", label: "Newest First" },
  { id: "price_asc", label: "Price: Low to High" },
  { id: "discount", label: "Highest Discount" },
];

// Buyer self-service cancellation window (ms) after an order is placed.
export const CANCEL_WINDOW_MS = 2 * 60 * 60 * 1000;

// 1st-time seller payout share based on Amazon Live Market Price.
export const SELL_TIERS = [
  {
    id: "Mint",
    label: "Like New",
    desc: "Zero folds, marks, or creases; looks untouched",
    pct: 30,
  },
  {
    id: "Good",
    label: "Good",
    desc: "Lightly used, clean pages, minor cover wear",
    pct: 24,
  },
  {
    id: "Fair",
    label: "Fair / Readable",
    desc: "Visible cover folds or page yellowing, all pages intact",
    pct: 18,
  },
];

// Catalog selling share of Amazon Live Price (gives buyers ~37% OFF Amazon price).
export const CATALOG_SELL_PCT = 63;

// Resell / Buyback wallet credit share of ReShift Selling Price (paid by buyer).
export const BUYBACK_TIERS = {
  Mint: 40,
  Good: 35,
  Fair: 25,
};

export const SELL_STATUSES = [
  "Pending Review",
  "On Hold - Action Needed",
  "Counter-Offer Received",
  "Approved - Ready for Pickup",
  "Picked Up & Credited",
  "Rejected",
];

// Minimum cart subtotal (₹) to place an order — checked BEFORE coupon or
// wallet deductions. Delivery is free across Surat in 5–7 working days.
export const MIN_ORDER_TOTAL = 250;

export const round5 = (n) => Math.round(Number(n) / 5) * 5;

// Smart psychological rounding: rounds awkward numbers to clean ₹5 / ₹0 figures
// (e.g., 24 -> 25, 61 -> 60, 124 -> 125) while preserving natural small steps.
export const smartRound = (n) => {
  const val = Math.round(Number(n) || 0);
  if (val <= 0) return 0;
  const rem = val % 10;
  if (rem === 4 || rem === 6) return val - rem + 5;
  if (rem === 1 || rem === 9) return Math.round(val / 5) * 5;
  return val;
};

// Estimate Amazon Market Price from Printed MRP when seller submits MRP (avg 30% off,
// or 20% off for regional Hindi/Gujarati books).
export const estimateAmazonPrice = (mrp, language = "English") => {
  const m = Number(mrp);
  if (!m || m <= 0) return 0;
  const factor = language === "Gujarati" || language === "Hindi" ? 0.8 : 0.7;
  return smartRound(m * factor);
};

// Calculate 1st-time seller payout from Amazon Price (or auto-estimated from MRP).
export const calcPayout = (amazonOrMrpPrice, grade, { isRawMrp = false, language = "English" } = {}) => {
  const tier = SELL_TIERS.find((t) => t.id === grade) || SELL_TIERS[1];
  const base = isRawMrp
    ? estimateAmazonPrice(amazonOrMrpPrice, language)
    : Number(amazonOrMrpPrice);
  if (!base || base <= 0) return 0;
  return smartRound((base * tier.pct) / 100);
};

// Calculate ReShift Catalog Selling Price from Verified Amazon Price (37% off Amazon).
export const calcCatalogPrice = (amazonPrice) => {
  const a = Number(amazonPrice);
  if (!a || a <= 0) return 0;
  return smartRound((a * CATALOG_SELL_PCT) / 100);
};

// Calculate Resell / Buyback Wallet Credit from the buyer's ReShift purchase price.
export const calcBuybackWallet = (soldPrice, grade = "Mint") => {
  const s = Number(soldPrice);
  if (!s || s <= 0) return 0;
  const pct = BUYBACK_TIERS[grade] || BUYBACK_TIERS.Good;
  return smartRound((s * pct) / 100);
};

export const inr = (n) => {
  const num = Number(n) || 0;
  return "\u20B9" + num.toLocaleString("en-IN", { maximumFractionDigits: 0 });
};

export const discountPct = (mrp, price) => {
  const m = Number(mrp);
  const p = Number(price);
  if (!m || !p || p >= m) return 0;
  return Math.round(((m - p) / m) * 100);
};

export const conditionLabel = (grade) => {
  if (grade === "Mint") return "Like New";
  if (grade === "Fair") return "Fair / Readable";
  return "Good";
};

export const PINCODE_RE = /^[1-9][0-9]{5}$/;

// Map free Google Books categories onto ReShift storefront tags.
// Returns an array of BOOK_CATEGORIES ids (1-2 tags best matching).
export const mapGoogleCategories = (googleCats = [], title = "") => {
  const hay = [
    (googleCats || []).join(" ").toLowerCase(),
    String(title || "").toLowerCase(),
  ].join(" ");

  const found = [];
  const push = (tag) => {
    if (!found.includes(tag)) found.push(tag);
  };

  if (/\bself-help|personal development|motivation|habit|mindset/.test(hay)) push("Self-Help");
  if (/financ|money|invest|wealth|rich|stock|mutual|saving|econom\b/.test(hay)) push("Finance");
  if (/business|entrepreneur|startup|management|marketing|leadership|company/.test(hay)) push("Business");
  if (/psycholog|behavior|thinking|cognitive|emotion/.test(hay)) push("Psychology");
  if (/biograph|autobiograph|memoir|life of|diary|letters/.test(hay)) push("Biography");
  if (/fiction|novel|drama|romance|thriller|mystery|fantasy|adventure|saga/.test(hay)) push("Novel / Fiction");
  if (/literary|literature|short stor|stories|folk tale|folklore|poem|poetry|essay/.test(hay)) push("Stories / Literature");
  if (/philosoph|vedanta|upanishad|gita|dharma|karma|spiritual|religion|ethic/.test(hay)) push("Philosophy");

  if (found.length === 0) return ["Self-Help"];
  return found.slice(0, 2);
};

// Fetch the reference market MRP for a title/author via the free Google Books
// API (listPrice on the Indian store). Returns a number or null.
export const fetchReferenceMrp = async (title, author) => {
  try {
    const q = `intitle:${encodeURIComponent(title)}+inauthor:${encodeURIComponent(author || "")}`;
    const res = await fetch(`https://www.googleapis.com/books/v1/volumes?q=${q}&country=IN&maxResults=5`);
    const json = await res.json();
    for (const item of json.items || []) {
      const price = item.saleInfo?.listPrice;
      if (price?.amount && price.currencyCode === "INR") return Math.round(price.amount);
    }
  } catch {
    /* network/API failure — no reference available */
  }
  return null;
};
