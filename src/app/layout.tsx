import type { Metadata } from "next";
import type { ReactNode } from "react";
import Script from "next/script";
import { AppDataProvider } from "@/components/app-data-provider";
import "./globals.css";

export const metadata: Metadata = {
  metadataBase: new URL("https://word.20150212.xyz"),
  title: "单词公园 · WordPark",
  description:
    "看中文，拼英文。八块 Unit 花圃，把每一次练习长成真实的公园。",
  openGraph: {
    description:
      "看中文，拼英文。八块 Unit 花圃，把每一次练习长成真实的公园。",
    images: [
      {
        alt: "单词公园首页",
        height: 900,
        url: "/share.jpg",
        width: 1440,
      },
    ],
    locale: "zh_CN",
    siteName: "单词公园",
    title: "单词公园 · WordPark",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    description:
      "看中文，拼英文。八块 Unit 花圃，把每一次练习长成真实的公园。",
    images: ["/share.jpg"],
    title: "单词公园 · WordPark",
  },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html
      data-buttons="solid"
      data-motion="live"
      data-radius="soft"
      data-type="software"
      lang="zh-CN"
      suppressHydrationWarning
    >
      <head>
        <link href="/assets/motion/motion.css" rel="stylesheet" />
        <link href="/assets/moments/moments.js" rel="modulepreload" />
        <link href="/assets/moments/lib.js" rel="modulepreload" />
        <link
          href="/assets/moments/liquid-type/moment.js"
          rel="modulepreload"
        />
        <script
          dangerouslySetInnerHTML={{
            __html:
              "document.documentElement.classList.add('m-enter','mo-js');setTimeout(()=>document.documentElement.classList.add('m-enter-done','mo-safe'),2500)",
          }}
        />
        <meta content="software" name="page-type" />
        <meta content="software" name="site-kind" />
        <meta content="#17372b" name="theme-color" />
      </head>
      <body>
        <AppDataProvider>{children}</AppDataProvider>
        <Script
          crossOrigin="anonymous"
          src="/assets/motion/motion.js"
          strategy="afterInteractive"
          type="module"
        />
        <Script
          crossOrigin="anonymous"
          src="/assets/wordpark-moments.js"
          strategy="afterInteractive"
        />
      </body>
    </html>
  );
}
