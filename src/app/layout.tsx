import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "DI Inventory v1.2 | Digital Infrastructure",
  description: "Digital infrastructure inventory and lifecycle overview",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
