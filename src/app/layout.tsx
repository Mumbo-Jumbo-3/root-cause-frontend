import type { Metadata } from "next";
import "./globals.css";
import { DM_Sans } from "next/font/google";
import React from "react";
import { NuqsAdapter } from "nuqs/adapters/next/app";
import { ThemeProvider } from "next-themes";
import { AccountProvider } from "@/providers/Account";
import { NutrientLinksProvider } from "@/components/nutrient-links-provider";

const dmSans = DM_Sans({
  subsets: ["latin"],
  preload: true,
  display: "swap",
});

const description =
  "Root Cause aggregates the opinions of 15 curated health experts to answer your questions.";

export const metadata: Metadata = {
  metadataBase: new URL(
    process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000",
  ),
  title: "Root Cause",
  description,
  openGraph: {
    siteName: "Root Cause",
    type: "website",
    title: "Root Cause",
    description,
    images: [{ url: "/logo.png", width: 512, height: 512 }],
  },
  twitter: {
    card: "summary_large_image",
    title: "Root Cause",
    description,
    images: ["/logo.png"],
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className="dark"
      suppressHydrationWarning
    >
      <body className={dmSans.className}>
        <ThemeProvider
          attribute="class"
          defaultTheme="dark"
        >
          <AccountProvider>
            <NuqsAdapter>
              <NutrientLinksProvider>{children}</NutrientLinksProvider>
            </NuqsAdapter>
          </AccountProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
