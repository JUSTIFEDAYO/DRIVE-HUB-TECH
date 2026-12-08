import Link from "next/link";

export function Footer() {
  return (
    <footer className="bg-[#0F172A] text-white">
      <div className="container-shell grid gap-8 py-12 md:grid-cols-3">
        <div>
          <div className="text-xl font-black">DRIVE<span className="text-[#F59E0B]">HUB</span></div>
          <p className="mt-3 max-w-sm text-sm leading-6 text-slate-300">
            Executive mobility and protected convoy services across Akure and Ondo City, Ondo State.
          </p>
        </div>
        <div>
          <h2 className="font-black">Coverage</h2>
          <p className="mt-3 text-sm leading-6 text-slate-300">
            Akure: Alagbaka, Ijapo, Oba Adesida, Airport<br />
            Ondo City: Yaba, Oka, UNIMED
          </p>
        </div>
        <div>
          <h2 className="font-black">Contact</h2>
          <p className="mt-3 text-sm text-slate-300">Akure & Ondo City, Ondo State</p>
          <Link className="mt-3 inline-block text-sm font-bold text-[#F59E0B]" href="/partners">
            Fleet Partner Portal
          </Link>
        </div>
      </div>
      <div className="border-t border-white/10 py-5 text-center text-xs text-slate-400">
        &copy; {new Date().getFullYear()} DriveHub Mobility Ltd.
      </div>
    </footer>
  );
}
