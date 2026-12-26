import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import localFont from "next/font/local";
import { headers } from "next/headers";
import "./globals.css";
import { LanguageProvider } from "@/components/LanguageContext";
import { getServerLang } from "@/lib/i18n-server";
import { linkPreview, requestOrigin } from "@/lib/link-preview";
import previewImage from "./link-preview.png";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

/**
 * Hangul, and only Hangul.
 *
 * Geist carries no Hangul, so before this every Korean glyph on the site fell
 * past it to whatever the reader's OS offered. Measured on the owner's own
 * machine through CDP: Noto Sans CJK **JP** drew 314 of the glyphs on
 * /about, the Japanese member of the family on a Korean page, and a
 * different font again on every other device.
 *
 * Pretendard is the answer to 그러면 비슷한 Pretendard로 가자고, which followed
 * Apple SD Gothic NEO로 가야 맞는디. The Apple font cannot ship, being licensed
 * to Apple's own systems, and Pretendard is drawn to sit beside it and carries
 * the SIL Open Font License, so it can.
 *
 * SUBSET TO HANGUL, which is what keeps 영어는 지금꺼 좋은것같아 true. The full
 * font carries Latin too and would have won the cascade for it, replacing the
 * Latin he just said he liked. With no Latin in the file, CSS per-glyph
 * fallback sends the Latin to Geist and only the Hangul here.
 *
 * All 11,172 precomposed syllables, not the 2,780 Pretendard's own subset
 * keeps, because a chip name is free text and a syllable this file lacks lands
 * on the system font in the middle of a word. scripts/build-pretendard-subset.sh
 * rebuilds it and asserts the count.
 */
const pretendard = localFont({
  src: "./fonts/PretendardVariable-hangul.woff2",
  variable: "--font-pretendard",
  // The axis the subset kept, read off fvar rather than assumed.
  weight: "45 920",
  display: "swap",
});

/**
 * The picture is imported and not put in `public/` or named `opengraph-image`:
 * an import is served under `/_next/static`, which the shared password does not
 * stand in front of (proxy.ts), and its address changes with its contents, so a
 * messenger that kept the old one asks again.
 */
export async function generateMetadata(): Promise<Metadata> {
  const lang = await getServerLang();
  const title = "KIMGROUP PDK";
  const description = lang === "en" ? "Chip process flows and equipment slots" : "칩 공정 플로우와 장비 슬롯";
  return {
    title,
    description,
    ...linkPreview({ title, description, image: previewImage, origin: requestOrigin(await headers()) }),
  };
}

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const lang = await getServerLang();
  return (
    <html
      lang={lang}
      className={`${geistSans.variable} ${geistMono.variable} ${pretendard.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        <LanguageProvider initialLang={lang}>{children}</LanguageProvider>
      </body>
    </html>
  );
}
