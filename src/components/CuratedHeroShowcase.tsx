"use client";

import Image from "next/image";
import { useState } from "react";

const showcaseVehicles = [
  {
    name: "Toyota Highlander",
    detail: "Premium SUV",
    image: "/images/hero/toyota-highlander.jpg",
    alt: "Toyota Highlander featured in the DriveHub vehicle showcase",
  },
  {
    name: "Toyota Venza",
    detail: "Sleek crossover",
    image: "/images/hero/toyota-venza.jpg",
    alt: "Toyota Venza featured in the DriveHub vehicle showcase",
  },
  {
    name: "Toyota Camry",
    detail: "Muscle Camry · Executive sedan",
    image: "/images/hero/toyota-muscle-camry.jpg",
    alt: "Muscle Camry featured in the DriveHub vehicle showcase",
  },
] as const;

export function CuratedHeroShowcase({ readyCount }: { readyCount: number }) {
  const [activeIndex, setActiveIndex] = useState(0);
  const vehicle = showcaseVehicles[activeIndex];

  function selectSlide(index: number) {
    setActiveIndex((index + showcaseVehicles.length) % showcaseVehicles.length);
  }

  return (
    <section aria-label="DriveHub curated vehicle showcase" className="space-y-3">
      <div className="relative isolate h-56 overflow-hidden rounded-3xl border border-white/15 bg-slate-900 shadow-2xl sm:h-64 lg:h-72">
        <Image
          src={vehicle.image}
          alt={vehicle.alt}
          fill
          preload={activeIndex === 0}
          sizes="(max-width: 768px) 100vw, 45vw"
          className="-z-10 object-cover transition-opacity duration-300"
        />
        <div className="pointer-events-none absolute inset-0 -z-10 bg-gradient-to-tr from-[#0F172A]/90 via-[#0F172A]/20 to-[#F59E0B]/15" />
        <div className="pointer-events-none absolute inset-0 -z-10 bg-gradient-to-t from-[#0F172A]/85 via-transparent to-transparent" />

        <div className="absolute left-4 top-4 rounded-full border border-white/15 bg-[#0F172A]/75 px-3 py-1 text-[10px] font-black uppercase tracking-[0.16em] text-[#F59E0B] backdrop-blur sm:left-5 sm:top-5">
          Curated DriveHub showcase
        </div>
        <div className="absolute right-4 top-4 flex gap-2 sm:right-5 sm:top-5">
          <button
            type="button"
            aria-label="Previous showcase vehicle"
            onClick={() => selectSlide(activeIndex - 1)}
            className="grid size-9 place-items-center rounded-full border border-white/20 bg-[#0F172A]/70 text-lg font-bold text-white backdrop-blur transition hover:border-[#F59E0B] hover:text-[#F59E0B]"
          >
            ‹
          </button>
          <button
            type="button"
            aria-label="Next showcase vehicle"
            onClick={() => selectSlide(activeIndex + 1)}
            className="grid size-9 place-items-center rounded-full border border-white/20 bg-[#0F172A]/70 text-lg font-bold text-white backdrop-blur transition hover:border-[#F59E0B] hover:text-[#F59E0B]"
          >
            ›
          </button>
        </div>

        <div aria-live="polite" className="absolute inset-x-4 bottom-4 flex items-end justify-between gap-3 sm:inset-x-5 sm:bottom-5">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.12em] text-amber-200">{vehicle.detail}</p>
            <h2 className="mt-1 text-2xl font-black text-white drop-shadow sm:text-3xl">{vehicle.name}</h2>
          </div>
          <div className="flex shrink-0 flex-col items-end gap-2">
            <span className="rounded-full bg-[#F59E0B] px-3 py-1 text-[10px] font-black text-[#0F172A] sm:text-xs">
              {readyCount > 0 ? `${readyCount} Ready Now` : "Live Dispatch"}
            </span>
            <span className="rounded-full border border-white/20 bg-[#0F172A]/70 px-3 py-1 text-[10px] font-black text-white backdrop-blur">
              {String(activeIndex + 1).padStart(2, "0")} / 03
            </span>
          </div>
        </div>
      </div>

      <div role="group" aria-label="Choose a showcase vehicle" className="grid grid-cols-3 gap-2">
        {showcaseVehicles.map((item, index) => (
          <button
            key={item.name}
            type="button"
            aria-pressed={index === activeIndex}
            onClick={() => selectSlide(index)}
            className={`flex min-w-0 items-center gap-2 rounded-xl border p-2 text-left transition sm:gap-3 sm:p-3 ${
              index === activeIndex
                ? "border-[#F59E0B] bg-[#F59E0B]/15"
                : "border-white/10 bg-white/5 hover:border-white/25 hover:bg-white/10"
            }`}
          >
            <span className="relative hidden h-10 w-14 shrink-0 overflow-hidden rounded-lg sm:block">
              <Image src={item.image} alt="" fill sizes="56px" className="object-cover" />
            </span>
            <span className="min-w-0">
              <span className={`block truncate text-[11px] font-black sm:text-xs ${index === activeIndex ? "text-white" : "text-slate-300"}`}>
                {item.name}
              </span>
              <span className="mt-0.5 block truncate text-[10px] text-slate-400 sm:text-[11px]">{item.detail}</span>
            </span>
          </button>
        ))}
      </div>
    </section>
  );
}
