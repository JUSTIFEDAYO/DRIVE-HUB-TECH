export function isVehicleVideoUrl(url: string): boolean {
  return /\.(mp4|webm|mov|m4v)(?:[?#].*)?$/i.test(url);
}

export function getVehicleMediaUrls(
  images: readonly string[] | null | undefined,
  imageUrl: string | null | undefined,
): string[] {
  const unique = new Set<string>();
  for (const value of [...(images ?? []), imageUrl ?? ""]) {
    const url = value.trim();
    if (url) unique.add(url);
  }
  return [...unique];
}
