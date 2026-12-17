"use client";

import { useEffect } from "react";

export function ThemeInit() {
  useEffect(() => {
    try {
      const theme = localStorage.getItem("drivehub-theme");
      const prefersDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
      document.documentElement.classList.toggle("dark", theme === "dark" || (theme !== "light" && prefersDark));
    } catch {
      // Ignore storage/matchMedia errors
    }
  }, []);

  return null;
}
