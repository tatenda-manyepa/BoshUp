import type { Metadata, Viewport } from "next";
import { GeistSans } from "geist/font/sans";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Onnie", template: "%s · Onnie" },
  description: "Onnie answers your WhatsApps and books jobs into your diary while you work.",
  applicationName: "Onnie",
};

export const viewport: Viewport = { themeColor: "#2a44d4" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en-GB" className={`${GeistSans.variable} h-full antialiased`}>
      <body className="min-h-full">{children}</body>
    </html>
  );
}
