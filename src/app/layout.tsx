import type { Metadata, Viewport } from "next";
import { Bricolage_Grotesque, Inter } from "next/font/google";
import "./globals.css";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });
const bricolage = Bricolage_Grotesque({ subsets: ["latin"], weight: ["500", "700", "800"], variable: "--font-bricolage", display: "swap" });

export const metadata: Metadata = {
  title: { default: "BoshUp!", template: "%s · BoshUp!" },
  description: "BoshUp! answers your WhatsApps and books jobs into your diary while you work.",
  applicationName: "BoshUp!",
};

export const viewport: Viewport = { themeColor: "#0d213d" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en-GB" className={`${inter.variable} ${bricolage.variable} h-full antialiased`}>
      <body className="min-h-full">{children}</body>
    </html>
  );
}
