import type { Metadata } from "next";
import "./globals.css";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { ThemeInit } from "@/components/ThemeInit";

export const metadata: Metadata = {
  title: "DriveHub | Executive Mobility Across Akure & Ondo City",
  description:
    "Chauffeur-driven rentals, self-drive vehicles, and GPS-monitored escort and convoy services across Akure and Ondo City.",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" suppressHydrationWarning data-scroll-behavior="smooth">
      <body>
        <ThemeInit />
        <Navbar />
        <main>{children}</main>
        <Footer />
      </body>
    </html>
  );
}
