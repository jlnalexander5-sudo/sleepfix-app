"use client";

import { useRef, useState, type FormEvent } from "react";
import { createClient } from "@/lib/supabase/client";

export default function ForgotPasswordForm() {
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const inFlight = useRef(false);

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (inFlight.current) return;
    inFlight.current = true;
    setLoading(true);
    setMessage(null);
    setError(null);

    try {
      const supabase = createClient();
      const cleanEmail = email.trim().toLowerCase();
      const { error: resetError } = await supabase.auth.resetPasswordForEmail(cleanEmail, {
        redirectTo: `${window.location.origin}/auth/callback?next=/auth/update-password`,
      });
      if (resetError) {
        if (resetError.status === 429) {
          setError("A reset request was made recently. Check your inbox and spam folder first. If needed, try again after at least one minute.");
        } else {
          setError("We could not send the reset email. Please try again later.");
        }
        return;
      }
      setMessage("If an account exists for this email address, a password reset link will be sent. Check your inbox and spam folder. Open the link in the same browser and browsing session used for this request.");
    } catch {
      setError("We could not send the reset email. Please check your connection and try again.");
    } finally {
      inFlight.current = false;
      setLoading(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="grid gap-4">
      <div className="grid gap-2">
        <label htmlFor="recovery-email" className="text-sm font-semibold text-[#17304e]">Email</label>
        <input
          id="recovery-email"
          className="h-[52px] w-full rounded-lg border border-[#cbd8e6] bg-white px-3.5 text-base text-[#10243f] outline-none focus:border-[#5995db] focus:ring-2 focus:ring-blue-100"
          type="email"
          value={email}
          placeholder="you@example.com"
          autoComplete="email"
          onChange={(e) => { setEmail(e.target.value); setMessage(null); setError(null); }}
          disabled={loading}
          required
        />
      </div>
      {message && <p role="status" className="rounded-lg border border-green-200 bg-green-50 p-3 text-sm leading-relaxed text-green-900">{message}</p>}
      {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm leading-relaxed text-red-800">{error}</p>}
      <button type="submit" disabled={loading} className="min-h-[53px] w-full rounded-lg bg-gradient-to-r from-[#176bd1] to-[#287ee0] px-4 py-3 text-sm font-semibold text-white shadow-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 disabled:opacity-60">
        {loading ? "Sending..." : "Send reset email"}
      </button>
    </form>
  );
}
