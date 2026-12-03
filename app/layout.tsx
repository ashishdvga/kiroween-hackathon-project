import type { Metadata } from "next";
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

export const metadata: Metadata = {
  title: "Haunted Places",
  description: "A globe of haunted locations, as reported.",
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
