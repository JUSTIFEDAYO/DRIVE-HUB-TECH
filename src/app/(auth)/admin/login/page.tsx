import { AuthForm } from "@/app/(auth)/login/AuthForm";
import { AuthPageFrame } from "@/app/(auth)/login/AuthPageFrame";

export default function AdminLoginPage() {
  return (
    <AuthPageFrame
      eyebrow="Administration"
      title="Admin portal"
      description="Sign in with an administrator account to continue."
    >
      <AuthForm mode="login" audience="admin" />
    </AuthPageFrame>
  );
}
