import { UpdatePasswordForm } from "@/components/update-password-form";

export default function Page() {
  return (
    <main className="flex min-h-svh w-full items-center justify-center bg-gradient-to-br from-[#f7fbff] via-white to-[#f4f8fc] px-4 py-8 text-[#09182e] sm:px-6">
      <div className="w-full max-w-[440px] rounded-[22px] border border-[#dbe6f0] bg-white p-6 shadow-lg sm:p-8">
        <div className="mb-8 text-center">
          <div aria-hidden="true" className="mx-auto mb-3.5 flex h-[86px] w-[86px] items-center justify-center rounded-[22px] bg-[#071a37] text-[43px] text-white shadow-md">☾</div>
          <div className="text-[31px] font-bold leading-none tracking-tight">SleepFix</div>
          <div className="mt-2 text-[10px] font-bold tracking-widest text-[#60748e]">UNDERSTAND · INVESTIGATE · IMPROVE</div>
        </div>
        <UpdatePasswordForm />
      </div>
    </main>
  );
}
