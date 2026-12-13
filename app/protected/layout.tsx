"use client";

import Link from "next/link";
import Head from "next/head";
import Script from "next/script";
import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";

export default function ProtectedLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const [loggingOut, setLoggingOut] = useState(false);
  const [logoutError, setLogoutError] = useState("");

  useEffect(() => {
    async function initializeReminderPreferences() {
      try {
        const supabase = createClient();
        const { data, error } = await supabase.auth.getUser();
        if (error || !data.user) return;
        const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
        if (!timezone) return;
        // Insert only: never overwrite consent or a manually selected timezone.
        const { error: initError } = await supabase
          .from("sleep_reminder_preferences")
          .upsert({
            user_id: data.user.id,
            enabled: false,
            timezone,
            quiet_start: "21:00:00",
            quiet_end: "07:00:00",
            max_emails_per_day: 1,
          }, { onConflict: "user_id", ignoreDuplicates: true });
        if (initError) console.warn("Reminder preference initialization failed.");
      } catch {
        console.warn("Reminder preference initialization failed.");
      }
    }
    void initializeReminderPreferences();
  }, []);

  async function handleLogout() {
    if (loggingOut) return;
    setLoggingOut(true);
    setLogoutError("");

    try {
      const supabase = createClient();
      const { error } = await supabase.auth.signOut({ scope: "local" });
      if (error) throw error;

      // A full navigation clears the mounted protected page and router cache.
      window.location.replace("/auth/login");
    } catch {
      setLogoutError("Unable to log out. Please try again.");
      setLoggingOut(false);
    }
  }

  return (
    <>
      <Head>
        <link rel="manifest" href="/manifest.json" />
        <meta name="theme-color" content="#1d2dbf" />
      </Head>

      <Script id="sleepfixme-sw" strategy="afterInteractive">
        {`
          if ("serviceWorker" in navigator) {
            window.addEventListener("load", function () {
              navigator.serviceWorker.register("/sw.js").catch(function (err) {
                console.error("SW registration failed:", err);
              });
            });
          }
        `}
      </Script>

      <div className="sf-protected-shell">
        <header className="sf-protected-header">
          <nav className="sf-protected-nav" aria-label="Main navigation">
            <a href="/protected/onboarding" className="sf-brand" aria-label="SleepFixMe home">
              SleepFixMe
            </a>

            <div className="sf-primary-menu">
              <div className="sf-menu-row">
                <Link href="/protected/onboarding">Start</Link>
                <span className="sf-menu-separator" aria-hidden="true">|</span>
                <Link href="/protected/profile">Profile</Link>
                <span className="sf-menu-separator" aria-hidden="true">|</span>
                <Link href="/protected/sleep">Sleep</Link>
              </div>
              <span className="sf-menu-separator sf-menu-join" aria-hidden="true">|</span>
              <div className="sf-menu-row">
                <Link href="/protected/habits">Investigation</Link>
                <span className="sf-menu-separator" aria-hidden="true">|</span>
                <Link href="/protected/protocols">Protocol</Link>
                <span className="sf-menu-separator" aria-hidden="true">|</span>
                <Link href="/protected/dashboard">Results</Link>
              </div>
            </div>
          </nav>
        </header>

        <main className="sf-protected-main">{children}</main>

        <footer className="sf-protected-footer">
          <nav className="sf-support-menu" aria-label="Support and account">
            <Link href="/protected/faq">FAQ</Link>
            <span className="sf-menu-separator" aria-hidden="true">|</span>
            <Link href="/protected/feedback">Feedback</Link>
            <span className="sf-menu-separator" aria-hidden="true">|</span>
            <button type="button" onClick={handleLogout} disabled={loggingOut}>
              {loggingOut ? "Logging out…" : "Log out"}
            </button>
          </nav>
          {logoutError && <p className="sf-logout-error" role="alert">{logoutError}</p>}

          <div className="sf-footer-legal">
            <div>
              All rights reserved, copyrighted, 2026, proprietary of J. Alexander.
            </div>
            <nav className="sf-footer-legal-links" aria-label="Legal information">
              <Link href="/terms">Terms</Link>
              <span aria-hidden="true">|</span>
              <Link href="/privacy">Privacy</Link>
              <span aria-hidden="true">|</span>
              <Link href="/medical-disclaimer">Medical Disclaimer</Link>
            </nav>
          </div>
        </footer>
      </div>
    </>
  );
}
