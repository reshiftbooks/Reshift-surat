import "./globals.css";
import "./phase2.css";
import { AppProvider } from "@/lib/AppContext";
import Header from "@/components/Header";
import BottomNav from "@/components/BottomNav";
import AuthModal from "@/components/AuthModal";
import CartDrawer from "@/components/CartDrawer";
import AnnouncementsDrawer from "@/components/AnnouncementsDrawer";
import Toasts from "@/components/Toasts";
import InstallBanner from "@/components/InstallBanner";
import SWRegister from "@/components/SWRegister";

export const metadata = {
  title: "ReShift — Pre-loved Books, Reborn in Surat",
  description:
    "Buy and sell quality pre-loved books in Surat. Curated titles, honest condition grading, and savings up to 65% off printed MRP.",
  manifest: "/manifest.webmanifest",
  appleWebApp: { capable: true, statusBarStyle: "default", title: "ReShift" },
  icons: {
    icon: "/icons/icon-192.png",
    apple: "/icons/icon-192.png",
  },
};

export const viewport = {
  themeColor: "#FAF9F6",
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
};

export default function RootLayout({ children }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,500;9..144,600;9..144,700&family=Inter:wght@400;500;600;700;800&display=swap"
          rel="stylesheet"
        />
        <script
          dangerouslySetInnerHTML={{
            __html:
              'try{if(localStorage.getItem("reshift_theme")==="dark"){document.documentElement.setAttribute("data-theme","dark")}}catch(e){}',
          }}
        />
      </head>
      <body>
        <AppProvider>
          <SWRegister />
          <Header />
          {children}
          <BottomNav />
          <AuthModal />
          <CartDrawer />
          <AnnouncementsDrawer />
          <Toasts />
          <InstallBanner />
        </AppProvider>
      </body>
    </html>
  );
}
