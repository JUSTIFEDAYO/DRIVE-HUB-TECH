import Link from "next/link";
import { AuthForm } from "@/app/(auth)/login/AuthForm";
import { AuthPageFrame } from "@/app/(auth)/login/AuthPageFrame";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ reason?: string | string[] }>;
}) {
  const { reason } = await searchParams;

  return (
    <AuthPageFrame
      eyebrow="Welcome back"
      title="Log in to DriveHub"
      description="Access your bookings and account."
    >
      {reason === "inactivity" && (
        <div
          role="status"
          className="mb-5 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900"
        >
          You were signed out after being inactive. Please log in to continue.
        </div>
      )}
      <AuthForm mode="login" />
      <div className="mt-6 flex flex-wrap justify-center gap-x-4 gap-y-2 border-t border-slate-100 pt-5 text-sm">
        <Link className="font-bold text-slate-600 hover:text-[#0F172A]" href="/partner/login">Partner login</Link>
      </div>
    </AuthPageFrame>
  );
}
