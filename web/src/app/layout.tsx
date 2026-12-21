import type { Metadata, Viewport } from "next";
import { Syne, Plus_Jakarta_Sans, JetBrains_Mono } from "next/font/google";
import "./globals.css";
import Providers from "@/components/Providers";
import { AmbientMotionBackground } from "@/components/AmbientMotionBackground";
import { ServiceWorkerRegister } from "@/components/ServiceWorkerRegister";
import { Toaster } from "sonner";

const syne = Syne({
  variable: "--font-syne",
  subsets: ["latin"],
  display: "swap",
});

const plusJakartaSans = Plus_Jakarta_Sans({
  variable: "--font-body",
  subsets: ["latin"],
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  variable: "--font-mono",
  subsets: ["latin"],
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000"),
  title: {
    default: "Lakzee Fitness Studio | Strength, Conditioning & Member Portal",
    template: "%s | Lakzee Fitness Studio",
  },
  description:
    "Strength and conditioning studio in Tamil Nadu with calibrated free weights, coaching, QR attendance, and custom training plans.",
  keywords: [
    "gym management software",
    "fitness studio platform",
    "lakzee fitness",
    "strength and conditioning",
    "member tracking",
  ],
  authors: [{ name: "Lakzee Fitness" }],
  creator: "Lakzee Fitness",
  publisher: "Lakzee Fitness",
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-video-preview": -1,
      "max-image-preview": "large",
      "max-snippet": -1,
    },
  },
  openGraph: {
    type: "website",
    locale: "en_IN",
    url: "/",
    title: "Lakzee Fitness Studio",
    description:
      "Strength and conditioning studio with calibrated free weights, coaching, QR attendance, and custom training plans.",
    siteName: "Lakzee Fitness",
    images: [
      {
        url: "/logo.jpg",
        width: 800,
        height: 600,
        alt: "Lakzee Fitness Logo",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "Lakzee Fitness Studio",
    description: "Strength and conditioning studio in Tamil Nadu",
    images: ["/logo.jpg"],
  },
  icons: {
    icon: "/icon.jpg",
    apple: "/icon.jpg",
  },
  manifest: "/manifest.webmanifest",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#F5F5F7" },
    { media: "(prefers-color-scheme: dark)", color: "#0A0A0C" },
  ],
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`min-h-full antialiased dark ${syne.variable} ${plusJakartaSans.variable} ${jetbrainsMono.variable}`}
    >
      <body className="min-h-full bg-transparent text-foreground selection:bg-[#DBA12C]/30 selection:text-foreground">
        <AmbientMotionBackground />
        <Providers>
          <ServiceWorkerRegister />
          {children}
          <Toaster
            richColors
            position="top-right"
            offset={{ top: "max(1rem, env(safe-area-inset-top))", right: "max(1rem, env(safe-area-inset-right))" }}
          />
        </Providers>
      </body>
    </html>
  );
}
