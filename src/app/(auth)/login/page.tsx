import Link from "next/link";
import { AuthForm } from "@/app/(auth)/login/AuthForm";
import { AuthPageFrame } from "@/app/(auth)/login/AuthPageFrame";

export default function LoginPage() {
  return (
    <AuthPageFrame
      eyebrow="Welcome back"
      title="Log in to DriveHub"
      description="Access your bookings and account."
    >
      <AuthForm mode="login" />
      <div className="mt-6 flex flex-wrap justify-center gap-x-4 gap-y-2 border-t border-slate-100 pt-5 text-sm">
        <Link className="font-bold text-slate-600 hover:text-[#0F172A]" href="/partner/login">Partner login</Link>
        <Link className="font-bold text-slate-600 hover:text-[#0F172A]" href="/admin/login">Admin portal</Link>
      </div>
    </AuthPageFrame>
  );
}
