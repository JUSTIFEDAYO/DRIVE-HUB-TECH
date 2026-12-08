export function VerificationBadge({
  label,
  compact = false,
}: {
  label: string;
  compact?: boolean;
}) {
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full bg-emerald-50 font-extrabold text-emerald-700 ${compact ? "px-2 py-1 text-[11px]" : "px-3 py-1.5 text-xs"}`}>
      <span className="grid h-4 w-4 place-items-center rounded-full bg-[#10B981] text-[9px] text-white">✓</span>
      {label}
    </span>
  );
}
