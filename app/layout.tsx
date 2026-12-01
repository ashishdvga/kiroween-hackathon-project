import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Haunted Places",
  description: "A globe of haunted locations, as reported.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} phase-landing h-full antialiased`}
      suppressHydrationWarning
    >
      <head>
        <link rel="preload" href="/images/landing.gif" as="image" type="image/gif" />
      </head>
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
