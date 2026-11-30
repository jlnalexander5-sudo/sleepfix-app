import Link from "next/link";
import ForgotPasswordForm from "@/components/forgot-password-form";

export default function Page() {
  return (
    <main className="flex min-h-svh w-full items-center justify-center bg-gradient-to-br from-[#f7fbff] via-white to-[#f4f8fc] px-4 py-8 text-[#09182e] sm:px-6">
      <div className="w-full max-w-[440px] rounded-[22px] border border-[#dbe6f0] bg-white p-6 shadow-lg sm:p-8">
        <div className="mb-8 text-center">
          <div aria-hidden="true" className="mx-auto mb-3.5 flex h-[86px] w-[86px] items-center justify-center rounded-[22px] bg-[#071a37] text-[43px] text-white shadow-md">☾</div>
          <div className="text-[31px] font-bold leading-none tracking-tight">SleepFix</div>
          <div className="mt-2 text-[10px] font-bold tracking-widest text-[#60748e]">UNDERSTAND · INVESTIGATE · IMPROVE</div>
        </div>
        <h1 className="mb-2 text-[28px] tracking-tight text-[#09182e]">Forgot your password?</h1>
        <p className="mb-6 text-sm leading-relaxed text-[#556d87]">Enter the email address associated with your SleepFix account to request a password reset link.</p>
        <ForgotPasswordForm />
        <div className="mt-6 border-t border-[#e2e9f0] pt-5 text-center text-sm">
          <Link href="/auth/login?mode=login" className="text-[#176bd1] underline underline-offset-2">Back to sign in</Link>
        </div>
      </div>
    </main>
  );
}
