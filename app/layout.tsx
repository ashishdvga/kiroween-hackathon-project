import type { Metadata, Viewport } from "next";
import { DM_Sans, Geist, Geist_Mono, Inter } from "next/font/google";
import "./globals.css";
import "./dashboard.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

const inter = Inter({ variable: "--font-inter", subsets: ["latin"], weight: ["500"] });
const dmSans = DM_Sans({ variable: "--font-dm-sans", subsets: ["latin"], weight: ["400"] });

const siteDescription =
  "Nearly 100 haunted places on one globe, each with its legend, photos and sources, inside an old CRT monitor that slowly goes dark, glitches, then quietly fixes itself.";

export const metadata: Metadata = {
  metadataBase: new URL("https://omagatearchives.vercel.app"),
  title: "Ōma Gate Archive: A Directory of Haunted Places",
  description: siteDescription,
  openGraph: {
    title: "Ōma Gate Archive: A Directory of Haunted Places",
    description: siteDescription,
    images: [{ url: "/images/og-image.jpg", width: 1200, height: 800 }],
  },
  twitter: {
    card: "summary_large_image",
    title: "Ōma Gate Archive: A Directory of Haunted Places",
    description: siteDescription,
    images: ["/images/og-image.jpg"],
  },
};

/**
 * Without this, mobile browsers lay the page out at a desktop-width
 * fallback viewport (commonly ~980px) and scale the whole thing down to
 * fit the screen, instead of actually running the CSS at the device's own
 * width - so every `max-width` media query in app/dashboard.css (tablet at
 * 959px, mobile at 519px) silently never matches on a real phone or
 * tablet, no matter how narrow the screen is. The desktop grid renders,
 * shrunk to fit, which is what overflowed off the right edge of the
 * screen (readouts, buttons, clock all clipped).
 */
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} ${inter.variable} ${dmSans.variable} phase-landing h-full antialiased`}
      suppressHydrationWarning
    >
      <head>
        <link rel="preload" href="/images/landing.gif" as="image" type="image/gif" />
      </head>
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
