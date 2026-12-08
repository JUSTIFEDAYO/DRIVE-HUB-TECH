export function formatNaira(kobo: number): string {
  return `₦${(kobo / 100).toLocaleString("en-NG", {
    maximumFractionDigits: 0,
  })}`;
}

export function formatZone(zone: string): string {
  return zone
    .replace("akure_", "Akure ")
    .replace("ondo_city_", "Ondo City ")
    .replaceAll("_", " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}
