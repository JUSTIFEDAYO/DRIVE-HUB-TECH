"use client";

import Link from "next/link";
import { useState } from "react";

export function Navbar() {
  const [open, setOpen] = useState(false);

  return (
    <nav className="sticky top-0 z-50 border-b border-white/10 bg-[#0F172A] text-white">
      <div className="container-shell flex min-h-[76px] items-center justify-between gap-3">
        <Link href="/" className="shrink-0 whitespace-nowrap text-xl font-black tracking-tight" aria-label="DriveHub home">
          DRIVE<span className="text-[#F59E0B]">HUB</span>
        </Link>
        <button
          type="button"
          className="shrink-0 rounded-lg border border-white/20 px-3 py-2 lg:hidden"
          aria-expanded={open}
          aria-label="Toggle navigation"
          onClick={() => setOpen((value) => !value)}
        >
          Menu
        </button>
        <div className={`${open ? "flex" : "hidden"} absolute left-0 top-full w-full flex-col gap-5 border-t border-white/10 bg-[#0F172A] px-5 py-5 lg:static lg:flex lg:w-auto lg:flex-row lg:flex-wrap lg:items-center lg:gap-4 lg:border-0 lg:p-0 xl:gap-6`}>
          <Link className="whitespace-nowrap font-bold text-slate-200 hover:text-[#F59E0B]" href="/#services">Services</Link>
          <Link className="whitespace-nowrap font-bold text-slate-200 hover:text-[#F59E0B]" href="/#fleet">Fleet</Link>
          <Link className="whitespace-nowrap font-bold text-slate-200 hover:text-[#F59E0B]" href="/book">Book Now</Link>
          <Link className="whitespace-nowrap font-bold text-slate-200 hover:text-[#F59E0B]" href="/#partners">Partner With Us</Link>
        </div>
      </div>
    </nav>
  );
}
