import type { BroadcastMessageRow } from "@/types/database";

export function BroadcastFeed({
  broadcasts,
  title = "DriveHub updates",
}: {
  broadcasts: BroadcastMessageRow[];
  title?: string;
}) {
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-bold text-slate-900">{title}</h2>
        <span className="text-xs font-semibold text-slate-500">{broadcasts.length} active update{broadcasts.length === 1 ? "" : "s"}</span>
      </div>
      {broadcasts.length === 0 ? (
        <p className="mt-3 text-sm text-slate-600">There are no active updates right now.</p>
      ) : (
        <div className="mt-4 space-y-3">
          {broadcasts.map((broadcast) => (
            <article key={broadcast.id} className="rounded-xl border border-slate-200 bg-slate-50 p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <h3 className="font-bold text-slate-900">{broadcast.subject}</h3>
                <time className="text-xs text-slate-500" dateTime={broadcast.created_at}>
                  {new Date(broadcast.created_at).toLocaleString()}
                </time>
              </div>
              <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-6 text-slate-700">{broadcast.body}</p>
              {broadcast.expires_at && (
                <p className="mt-2 text-xs text-slate-500">Expires {new Date(broadcast.expires_at).toLocaleString()}</p>
              )}
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
