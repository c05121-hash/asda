import type { Metadata } from "next";
import { Gowun_Batang, IBM_Plex_Sans_KR } from "next/font/google";
import AppShell from "@/components/AppShell";
import "./globals.css";

const batang = Gowun_Batang({
  variable: "--font-batang",
  weight: ["400", "700"],
  subsets: ["latin"],
  display: "swap",
});

const plex = IBM_Plex_Sans_KR({
  variable: "--font-plex",
  weight: ["400", "500", "600"],
  subsets: ["latin"],
  display: "swap",
});

export const viewport = { themeColor: "#ffffff", viewportFit: "cover" };

export const metadata: Metadata = {
  title: "다락",
  description: "사진을 올리고, 팔로우하고, DM으로 가까워지는 동네 SNS",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ko" className={`${batang.variable} ${plex.variable} h-full antialiased`}>
      <body className="min-h-full">
        <AppShell>{children}</AppShell>
      </body>
    </html>
  );
}
