"use client";

import { useRef, useState, type ComponentPropsWithoutRef, type FormEvent } from "react";
import Link from "next/link";
import { cn } from "@/lib/utils";
import { createClient } from "@/lib/supabase/client";
import { Eye, EyeOff } from "lucide-react";

const MIN_PASSWORD_LENGTH = 8;

export function UpdatePasswordForm({ className, ...props }: ComponentPropsWithoutRef<"div">) {
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [saved, setSaved] = useState(false);
  const inFlight = useRef(false);

  async function handleUpdatePassword(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (inFlight.current || saved) return;
    if (password.length < MIN_PASSWORD_LENGTH) {
      setError(`Use at least ${MIN_PASSWORD_LENGTH} characters for your password.`);
      return;
    }
    inFlight.current = true;
    setIsLoading(true);
    setError(null);
    try {
      const supabase = createClient();
      const { data, error: userError } = await supabase.auth.getUser();
      if (userError || !data.user) {
        setError("Your reset session is missing or expired. Request a new reset email and open its link in the same browser.");
        return;
      }
      const { error: updateError } = await supabase.auth.updateUser({ password });
      if (updateError) throw updateError;
      setPassword("");
      setSaved(true);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "We could not save your password. Please try again.");
    } finally {
      inFlight.current = false;
      setIsLoading(false);
    }
  }

  return (
    <div className={cn("grid gap-4", className)} {...props}>
      <div>
        <h1 className="mb-2 text-[28px] tracking-tight text-[#09182e]">Reset your password</h1>
        {!saved && <p className="text-sm leading-relaxed text-[#556d87]">Please enter your new password below.</p>}
      </div>
      {saved ? (
        <>
          <p role="status" className="rounded-lg border border-green-200 bg-green-50 p-3 text-sm leading-relaxed text-green-900">Your password has been updated successfully.</p>
          <Link href="/protected/dashboard" className="flex min-h-[53px] items-center justify-center rounded-lg bg-gradient-to-r from-[#176bd1] to-[#287ee0] px-4 py-3 text-center text-sm font-semibold text-white shadow-sm">Continue to SleepFix</Link>
        </>
      ) : (
        <>
          <form onSubmit={handleUpdatePassword} className="grid gap-4">
            <div className="grid gap-2">
              <label htmlFor="new-password" className="text-sm font-semibold text-[#17304e]">New password</label>
              <div className="relative">
                <input
                  id="new-password"
                  type={showPassword ? "text" : "password"}
                  className="h-[52px] w-full rounded-lg border border-[#cbd8e6] bg-white pl-3.5 pr-14 text-base text-[#10243f] outline-none focus:border-[#5995db] focus:ring-2 focus:ring-blue-100"
                  placeholder="New password"
                  required
                  spellCheck={false}
                  autoCorrect="off"
                  autoCapitalize="none"
                  autoComplete="new-password"
                  minLength={MIN_PASSWORD_LENGTH}
                  aria-describedby="new-password-help"
                  value={password}
                  disabled={isLoading}
                  onChange={(e) => setPassword(e.target.value)}
                />
                <button type="button" className="absolute right-1 top-1/2 grid h-11 w-11 -translate-y-1/2 place-items-center rounded-md text-[#556d87] focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-700" aria-label={showPassword ? "Hide password" : "Show password"} aria-controls="new-password" onClick={() => setShowPassword((visible) => !visible)}>
                  {showPassword ? <EyeOff size={20} aria-hidden="true" /> : <Eye size={20} aria-hidden="true" />}
                </button>
              </div>
              <p id="new-password-help" className="text-sm leading-relaxed text-[#4e637c]">At least {MIN_PASSWORD_LENGTH} characters. A longer, unique password is better.</p>
            </div>
            {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm leading-relaxed text-red-800">{error}</p>}
            <button type="submit" disabled={isLoading} className="min-h-[53px] w-full rounded-lg bg-gradient-to-r from-[#176bd1] to-[#287ee0] px-4 py-3 text-sm font-semibold text-white shadow-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 disabled:opacity-60">{isLoading ? "Saving..." : "Save new password"}</button>
          </form>
          <div className="grid gap-3 border-t border-[#e2e9f0] pt-5 text-center text-sm">
            <Link href="/auth/forgot-password" className="text-[#176bd1] underline underline-offset-2">Request a new reset link</Link>
            <Link href="/auth/login?mode=login" className="text-[#176bd1] underline underline-offset-2">Back to sign in</Link>
          </div>
        </>
      )}
    </div>
  );
}
