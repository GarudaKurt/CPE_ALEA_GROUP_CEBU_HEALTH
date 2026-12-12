import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Cebu City Health Department | Inventory & User Management",
  description: "A secure workspace for Cebu City Health Department teams.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
