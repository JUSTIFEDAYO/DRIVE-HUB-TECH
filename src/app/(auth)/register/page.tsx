import { AuthForm } from "@/app/(auth)/login/AuthForm";
import { AuthPageFrame } from "@/app/(auth)/login/AuthPageFrame";

export default function RegisterPage() {
  return (
    <AuthPageFrame
      eyebrow="Get started"
      title="Create your account"
      description="Join DriveHub to book premium mobility or apply to become a fleet partner."
    >
      <AuthForm mode="register" />
    </AuthPageFrame>
  );
}
