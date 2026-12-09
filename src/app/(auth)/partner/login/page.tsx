import { AuthForm } from "@/app/(auth)/login/AuthForm";
import { AuthPageFrame } from "@/app/(auth)/login/AuthPageFrame";

export default function PartnerLoginPage() {
  return (
    <AuthPageFrame
      eyebrow="Partner portal"
      title="Partner log in"
      description="Sign in with an account that has an administrator-approved partner role."
    >
      <AuthForm mode="login" audience="partner" />
    </AuthPageFrame>
  );
}
