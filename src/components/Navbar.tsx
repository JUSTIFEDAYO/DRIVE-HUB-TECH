"use client";

import Link from "next/link";
import { useState } from "react";

export function Navbar() {
  const [open, setOpen] = useState(false);

  return (
    <nav className="sticky top-0 z-50 border-b border-white/10 bg-[#0F172A] text-white">
      <div className="container-shell flex min-h-[76px] items-center justify-between gap-6">
        <Link href="/" className="text-xl font-black tracking-tight" aria-label="DriveHub home">
          DRIVE<span className="text-[#F59E0B]">HUB</span>
        </Link>
        <button
          type="button"
          className="rounded-lg border border-white/20 px-3 py-2 md:hidden"
          aria-expanded={open}
          aria-label="Toggle navigation"
          onClick={() => setOpen((value) => !value)}
        >
          Menu
        </button>
        <div className={`${open ? "flex" : "hidden"} absolute left-0 top-full w-full flex-col gap-5 border-t border-white/10 bg-[#0F172A] px-5 py-5 md:static md:flex md:w-auto md:flex-row md:border-0 md:p-0`}>
          <Link className="font-bold text-slate-200 hover:text-[#F59E0B]" href="/#services">Services</Link>
          <Link className="font-bold text-slate-200 hover:text-[#F59E0B]" href="/#fleet">Fleet</Link>
          <Link className="font-bold text-slate-200 hover:text-[#F59E0B]" href="/book">Book Now</Link>
          <Link className="font-bold text-slate-200 hover:text-[#F59E0B]" href="/#partners">Partner With Us</Link>
        </div>
      </div>
    </nav>
  );
}
