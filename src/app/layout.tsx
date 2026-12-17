import type { Metadata } from "next";
import Script from "next/script";
import "./globals.css";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";

export const metadata: Metadata = {
  title: "DriveHub | Executive Mobility Across Akure & Ondo City",
  description:
    "Chauffeur-driven rentals, self-drive vehicles, and GPS-monitored escort and convoy services across Akure and Ondo City.",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body>
        <Script id="drivehub-theme-init" strategy="beforeInteractive">
          {`(function(){try{var t=localStorage.getItem("drivehub-theme");if(t==="dark"||(t!=="light"&&window.matchMedia("(prefers-color-scheme: dark)").matches)){document.documentElement.classList.add("dark")}}catch(e){}})();`}
        </Script>
        <Navbar />
        <main>{children}</main>
        <Footer />
      </body>
    </html>
  );
}
