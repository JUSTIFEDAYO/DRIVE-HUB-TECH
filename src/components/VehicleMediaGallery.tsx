"use client";

import { useRef, useState } from "react";

type VehicleMediaGalleryProps = {
  mediaUrls: string[];
  vehicleName: string;
};

function isVideoUrl(url: string): boolean {
  return /\.(mp4|webm|mov|m4v)(\?.*)?$/i.test(url);
}

export function VehicleMediaGallery({ mediaUrls, vehicleName }: VehicleMediaGalleryProps) {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const [activeIndex, setActiveIndex] = useState(0);

  if (!mediaUrls || mediaUrls.length === 0) {
    return null;
  }

  const total = mediaUrls.length;

  function scrollToIndex(nextIndex: number) {
    const clamped = Math.max(0, Math.min(total - 1, nextIndex));
    setActiveIndex(clamped);
    const container = scrollRef.current;
    if (!container) return;
    const child = container.children[clamped] as HTMLElement | undefined;
    if (child) {
      child.scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" });
    }
  }

  function handleScroll() {
    const container = scrollRef.current;
    if (!container || container.clientWidth === 0) return;
    const index = Math.round(container.scrollLeft / container.clientWidth);
    setActiveIndex(Math.max(0, Math.min(total - 1, index)));
  }

  return (
    <div className="group relative">
      <div
        ref={scrollRef}
        onScroll={handleScroll}
        className="flex snap-x snap-mandatory gap-2 overflow-x-auto pb-1 scroll-smooth"
      >
        {mediaUrls.map((url, index) =>
          isVideoUrl(url) ? (
            <video
              key={`${url}-${index}`}
              src={url}
              controls
              muted
              playsInline
              preload="metadata"
              className="h-48 w-full shrink-0 snap-center rounded-xl bg-black object-cover"
            />
          ) : (
            <img
              key={`${url}-${index}`}
              src={url}
              alt={`${vehicleName} photo ${index + 1}`}
              className="h-48 w-full shrink-0 snap-center rounded-xl object-cover"
            />
          ),
        )}
      </div>

      {total > 1 && (
        <>
          <button
            type="button"
            onClick={() => scrollToIndex(activeIndex - 1)}
            disabled={activeIndex === 0}
            aria-label="Previous media"
            className="absolute left-2 top-1/2 -translate-y-1/2 rounded-full bg-[#0F172A]/80 px-2.5 py-1 text-sm font-black text-white shadow-md backdrop-blur transition hover:bg-[#F59E0B] hover:text-[#0F172A] disabled:opacity-30"
          >
            &lt;
          </button>
          <button
            type="button"
            onClick={() => scrollToIndex(activeIndex + 1)}
            disabled={activeIndex === total - 1}
            aria-label="Next media"
            className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full bg-[#0F172A]/80 px-2.5 py-1 text-sm font-black text-white shadow-md backdrop-blur transition hover:bg-[#F59E0B] hover:text-[#0F172A] disabled:opacity-30"
          >
            &gt;
          </button>
          <span className="absolute right-2 top-2 rounded-full bg-[#0F172A]/80 px-2 py-0.5 text-[10px] font-bold text-white backdrop-blur">
            {activeIndex + 1} / {total}
          </span>
          <div className="mt-2 flex items-center justify-center gap-1.5">
            {mediaUrls.map((_, idx) => (
              <button
                key={idx}
                type="button"
                aria-label={`Go to media ${idx + 1}`}
                onClick={() => scrollToIndex(idx)}
                className={`h-1.5 rounded-full transition-all ${
                  idx === activeIndex ? "w-5 bg-[#F59E0B]" : "w-1.5 bg-slate-300 dark:bg-slate-600"
                }`}
              />
            ))}
          </div>
        </>
      )}
    </div>
  );
}
