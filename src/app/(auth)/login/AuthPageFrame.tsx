export function AuthPageFrame({
  eyebrow,
  title,
  description,
  children,
}: {
  eyebrow: string;
  title: string;
  description: string;
  children: React.ReactNode;
}) {
  return (
    <section className="min-h-[70vh] bg-[#F8FAFC] px-4 py-10 sm:px-6 sm:py-16">
      <div className="mx-auto w-full max-w-[480px]">
        <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-8">
          <p className="section-kicker">{eyebrow}</p>
          <h1 className="mt-3 text-3xl font-black tracking-tight text-[#0F172A] sm:text-4xl">{title}</h1>
          <p className="mt-3 mb-7 text-sm leading-6 text-slate-600">{description}</p>
          {children}
        </div>
      </div>
    </section>
  );
}
