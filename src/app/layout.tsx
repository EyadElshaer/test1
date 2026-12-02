import type { Metadata, Viewport } from "next";
import { Plus_Jakarta_Sans, JetBrains_Mono } from "next/font/google";
import "./globals.css";
import { CartProvider } from "@/context/CartContext";
import { AuthProvider } from "@/context/AuthContext";
import Header from "@/components/Header";
import Footer from "@/components/Footer";
import AnnouncementBanner from "@/components/AnnouncementBanner";
import CartDrawer from "@/components/CartDrawer";
import CookieNotice from "@/components/CookieNotice";
import GoogleOneTap from "@/components/GoogleOneTap";

const plusJakartaSans = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
  variable: "--font-jakarta",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-jetbrains-mono",
  display: "swap",
});

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 5,
  themeColor: "#030712",
};

const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || "https://premikeys.com").replace(/\/$/, "");

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: "PremiKeys | Genuine Software and Licenses",
    template: "%s | PremiKeys",
  },
  description:
    "Official store for genuine Windows 11 activation keys, Microsoft Office suites, cybersecurity tools, and professional software licenses with verified manual payment fulfillment.",
  alternates: {
    canonical: "/",
  },
  keywords: [
    "windows 11 pro key",
    "office 2024 license",
    "windows 10 key",
    "software licenses",
    "kaspersky total security",
    "microsoft office",
    "genuine activation keys",
    "premikeys",
  ],
  authors: [{ name: "PremiKeys" }],
  openGraph: {
    type: "website",
    url: SITE_URL,
    title: "PremiKeys | Genuine Software and Licenses",
    description:
      "Fast digital activations for Windows 11 Pro, Microsoft Office, and verified software licenses with manual InstaPay and wallet payments.",
    siteName: "PremiKeys",
    images: [{ url: "/images/premikeys-logo.png", width: 800, height: 800, alt: "PremiKeys" }],
  },
  twitter: {
    card: "summary_large_image",
    title: "PremiKeys | Genuine Software and Licenses",
    description:
      "Genuine digital activation keys for Windows 11, Microsoft Office, and software licenses.",
    images: ["/images/premikeys-logo.png"],
  },
  icons: {
    icon: [
      { url: "/icon.png", sizes: "512x512", type: "image/png" },
      { url: "/favicon.ico", sizes: "any" },
    ],
    shortcut: "/icon.png",
    apple: "/apple-touch-icon.png",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`dark ${plusJakartaSans.variable} ${jetbrainsMono.variable}`}>
      <body className="min-h-screen bg-[#030712] text-slate-100 font-sans flex flex-col antialiased selection:bg-cyan-400/90 selection:text-slate-950">
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[100] focus:px-4 focus:py-2 focus:rounded-xl focus:bg-cyan-500 focus:text-slate-950 focus:font-bold focus:text-xs"
        >
          Skip to main content
        </a>
        <AuthProvider>
          <GoogleOneTap />
          <CartProvider>
            <AnnouncementBanner />
            <Header />
            <main id="main-content" className="flex-1 w-full">{children}</main>
            <CartDrawer />
            <CookieNotice />
            <Footer />
          </CartProvider>
        </AuthProvider>
      </body>
    </html>
  );
}
