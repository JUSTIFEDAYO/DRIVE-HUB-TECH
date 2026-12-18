"use client";

type VehicleMediaGalleryProps = {
  mediaUrls: string[];
  vehicleName: string;
};

function isVideoUrl(url: string): boolean {
  return /\.(mp4|webm|mov|m4v)(\?.*)?$/i.test(url);
}

export function VehicleMediaGallery({ mediaUrls, vehicleName }: VehicleMediaGalleryProps) {
  if (!mediaUrls || mediaUrls.length === 0) {
    return null;
  }

  return (
    <div className="flex snap-x snap-mandatory gap-2 overflow-x-auto pb-2">
      {mediaUrls.map((url, index) =>
        isVideoUrl(url) ? (
          <video
            key={`${url}-${index}`}
            src={url}
            controls
            playsInline
            preload="metadata"
            className="h-44 w-72 shrink-0 snap-center rounded-xl bg-black object-cover"
          />
        ) : (
          <img
            key={`${url}-${index}`}
            src={url}
            alt={`${vehicleName} photo ${index + 1}`}
            className="h-44 w-72 shrink-0 snap-center rounded-xl object-cover"
          />
        ),
      )}
    </div>
  );
}
