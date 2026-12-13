// app/api/cron/sleep-reminders/route.ts
// Adaptive SleepFix email reminders.
// Called by cron-job.org using Authorization: Bearer <SLEEPFIX_CRON_SECRET>

import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import nodemailer from "nodemailer";
import { buildAdaptiveReminderState, toLocalYMD } from "@/lib/rrsm/adaptive-reminder";

type NightRow = {
  created_at: string | null;
  local_date: string | null;
};

type AuthUser = {
  id: string;
  email?: string;
  created_at?: string;
};

type ReminderPreferenceRow = {
  enabled: boolean | null;
  max_emails_per_day: number | null;
  timezone: string | null;
  quiet_start: string | null;
  quiet_end: string | null;
};

const MAX_ATTEMPTS = 3;
const RETRY_INTERVAL_MS = 15 * 60 * 1000;

type DailyReminderLog = {
  id: string;
  status: string;
  attempt_count: number;
  last_attempt_at: string | null;
  error_message: string | null;
};

function classifySendError(error: unknown) {
  const e = error as { code?: string; responseCode?: number; command?: string } | null;
  const code = e?.responseCode;
  const command = String(e?.command ?? "").toUpperCase();
  if (e?.code === "EAUTH" || code === 534 || code === 535 || command.startsWith("AUTH")) {
    return { kind: "auth_blocked", detail: `SMTP authentication rejected (${code ?? "EAUTH"})` };
  }
  // Retry only explicit temporary SMTP rejections, not ambiguous disconnects/timeouts.
  if (typeof code === "number" && code >= 400 && code < 500 &&
      ["MAIL FROM", "RCPT TO", "DATA"].includes(command)) {
    return { kind: "retryable", detail: `SMTP temporary rejection (${code})` };
  }
  return { kind: "uncertain", detail: `SMTP outcome not safe to retry (${code ?? "unknown"})` };
}

function canRetry(log: DailyReminderLog) {
  if (log.status !== "error" || log.attempt_count >= MAX_ATTEMPTS || !log.last_attempt_at) return false;
  if (Date.now() - Date.parse(log.last_attempt_at) < RETRY_INTERVAL_MS) return false;
  const message = log.error_message ?? "";
  const latest = message.split("\n").at(-1) ?? "";
  // One recovery attempt for historical authentication failures recorded before this patch.
  return latest.startsWith("retryable:") ||
    (log.attempt_count === 1 && /^Invalid login: (534|535)\b/.test(message));
}

function requiredEnv(name: string) {
  const value = process.env[name];
  if (!value) throw new Error(`Missing env var: ${name}`);
  return value;
}

function getBearerToken(req: Request) {
  const header = req.headers.get("authorization") ?? "";
  if (!header.toLowerCase().startsWith("bearer ")) return null;
  return header.slice(7).trim();
}

function htmlEscape(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function isValidTimeZone(timezone: string | null | undefined) {
  if (!timezone) return false;
  try {
    new Intl.DateTimeFormat("en-AU", { timeZone: timezone }).format(new Date());
    return true;
  } catch {
    return false;
  }
}

function isQuietTime(now: Date, timezone: string, start: string | null, end: string | null) {
  const parse = (value: string) => {
    const match = /^([01]\d|2[0-3]):([0-5]\d)(?::[0-5]\d(?:\.\d+)?)?$/.exec(value);
    return match ? Number(match[1]) * 60 + Number(match[2]) : null;
  };
  const from = parse(start ?? "21:00");
  const until = parse(end ?? "07:00");
  // Fail closed for invalid or ambiguous quiet hours.
  if (from === null || until === null || from === until) return true;
  const parts = new Intl.DateTimeFormat("en-AU", {
    timeZone: timezone, hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(now);
  const minute = Number(parts.find(p => p.type === "hour")?.value) * 60 + Number(parts.find(p => p.type === "minute")?.value);
  if (!Number.isFinite(minute)) return true;
  return from < until ? minute >= from && minute < until : minute >= from || minute < until;
}

function buildEmailHtml(opts: { appUrl: string; expectedWindowLabel: string | null }) {
  const windowLine = opts.expectedWindowLabel
    ? `<p style="margin:0 0 16px;color:#333;">You usually log between <strong>${htmlEscape(opts.expectedWindowLabel.replace("–", " and "))}</strong>. No sleep entry is saved for today yet.</p>`
    : `<p style="margin:0 0 16px;color:#333;">No sleep entry has been saved for today yet.</p>`;

  return `
  <div style="font-family:Arial,sans-serif;line-height:1.5;color:#111;max-width:560px;margin:0 auto;padding:24px;">
    <h1 style="color:#000080;margin:0 0 12px;">SleepFixMe</h1>
    <h2 style="margin:0 0 12px;">Log last night's sleep</h2>
    ${windowLine}
    <p style="margin:0 0 20px;color:#333;">Add last night's sleep so SleepFix can keep your pattern clean.</p>
    <p style="margin:0 0 20px;">
      <a href="${htmlEscape(opts.appUrl)}/protected/sleep" style="display:inline-block;background:#000080;color:white;text-decoration:none;padding:12px 18px;border-radius:10px;font-weight:bold;">
        Log sleep now
      </a>
    </p>
    <p style="font-size:13px;color:#666;margin-top:24px;">You are receiving this because you signed up for SleepFixMe reminders.</p>
  </div>`;
}

async function sendReminderEmail(opts: {
  to: string;
  expectedWindowLabel: string | null;
}) {
  const smtpHost = requiredEnv("SLEEPFIX_SMTP_HOST");
  const smtpPort = Number(requiredEnv("SLEEPFIX_SMTP_PORT"));
  const smtpUser = requiredEnv("SLEEPFIX_SMTP_USER");
  const smtpPass = requiredEnv("SLEEPFIX_SMTP_PASS");
  const fromEmail = requiredEnv("SLEEPFIX_SMTP_FROM_EMAIL");
  const fromName = process.env.SLEEPFIX_SMTP_FROM_NAME ?? "SleepFixMe";
  const appUrl = (process.env.NEXT_PUBLIC_SITE_URL ?? "https://sleepfixme.com").replace(/\/$/, "");

  const transporter = nodemailer.createTransport({
    host: smtpHost,
    port: smtpPort,
    secure: smtpPort === 465,
    auth: {
      user: smtpUser,
      pass: smtpPass,
    },
  });

 const info = await transporter.sendMail({
  from: `"${fromName}" <${fromEmail}>`,
  to: opts.to,
  subject: "SleepFix reminder to log last night's sleep",
  text: opts.expectedWindowLabel
  ? `You haven’t logged last night’s sleep yet. You usually log between ${opts.expectedWindowLabel.replace("–", " and ")}. Keeping your entries consistent helps SleepFix spot patterns more accurately.`
  : `No sleep entry has been saved for today yet. Keeping your entries consistent helps SleepFix spot patterns more accurately.`,
  html: buildEmailHtml({ appUrl, expectedWindowLabel: opts.expectedWindowLabel }),
});

if (!info.accepted?.length || info.rejected?.length) {
  throw new Error("SMTP recipient acceptance not confirmed");
}
console.log("SleepFix reminder email accepted by SMTP");
}

export async function GET(req: Request) {

  try {
    const expectedSecret = requiredEnv("SLEEPFIX_CRON_SECRET");
    const receivedSecret = getBearerToken(req);
    if (!receivedSecret || receivedSecret !== expectedSecret) {
      return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
    }

    const supabaseUrl = requiredEnv("NEXT_PUBLIC_SUPABASE_URL");
    const serviceRoleKey = requiredEnv("SUPABASE_SERVICE_ROLE_KEY");

    const supabase = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const { data: usersResp, error: usersErr } = await supabase.auth.admin.listUsers({
      page: 1,
      perPage: 1000,
    });

    if (usersErr) throw usersErr;

    const users = (usersResp.users ?? []) as AuthUser[];
    const results: Array<{
      user_id: string;
      email: string;
      action: string;
      reason?: string;
      timezone?: string;
      todayYMD?: string;
      expectedWindowLabel?: string | null;
      minutesLate?: number | null;
      sampleSize?: number;
      loggedToday?: boolean;
    }> = [];

    for (const user of users) {
      if (!user.id || !user.email) continue;

      const { data: pref, error: prefErr } = await supabase
        .from("sleep_reminder_preferences")
        .select("enabled,max_emails_per_day,timezone,quiet_start,quiet_end")
        .eq("user_id", user.id)
        .maybeSingle<ReminderPreferenceRow>();

      if (prefErr) {
        results.push({ user_id: user.id, email: user.email, action: "skipped", reason: prefErr.message });
        continue;
      }

      if (!pref || pref.enabled !== true) {
        results.push({ user_id: user.id, email: user.email, action: "skipped", reason: pref ? "disabled" : "consent_not_recorded" });
        continue;
      }

      if (!isValidTimeZone(pref.timezone)) {
        results.push({ user_id: user.id, email: user.email, action: "skipped", reason: "timezone_not_configured" });
        continue;
      }
      const timezone = String(pref.timezone);
      const userNow = new Date();
      const todayYMD = toLocalYMD(userNow, timezone);
      if (isQuietTime(userNow, timezone, pref.quiet_start, pref.quiet_end)) {
        results.push({ user_id: user.id, email: user.email, action: "skipped", reason: "quiet_hours" });
        continue;
      }

      if ((pref?.max_emails_per_day ?? 1) <= 0) {
        results.push({ user_id: user.id, email: user.email, action: "skipped", reason: "daily_limit_disabled" });
        continue;
      }

      const { data: existingLog, error: logErr } = await supabase
        .from("sleep_reminder_logs")
        .select("id,status,attempt_count,last_attempt_at,error_message")
        .eq("user_id", user.id)
        .eq("reminder_date", todayYMD)
        .maybeSingle<DailyReminderLog>();

      if (logErr) {
        results.push({ user_id: user.id, email: user.email, action: "error", reason: "log_read_failed" });
        continue;
      }
      if (existingLog && !canRetry(existingLog)) {
        results.push({ user_id: user.id, email: user.email, action: "skipped", reason: existingLog.status === "sent" ? "already_sent_today" : "retry_not_permitted" });
        continue;
      }

      const { data: nights, error: nightsErr } = await supabase
        .from("sleep_nights")
        .select("created_at,local_date")
        .eq("user_id", user.id)
        .order("created_at", { ascending: false })
        .limit(30);

      if (nightsErr) {
        results.push({ user_id: user.id, email: user.email, action: "skipped", reason: nightsErr.message, timezone, todayYMD });
        continue;
      }

      const reminder = buildAdaptiveReminderState((nights ?? []) as NightRow[], userNow, timezone);

      if (!reminder.shouldShow) {
        results.push({
          user_id: user.id,
          email: user.email,
          action: "not_due",
          timezone,
          todayYMD,
          expectedWindowLabel: reminder.expectedWindowLabel,
          minutesLate: reminder.minutesLate,
          sampleSize: reminder.sampleSize,
          loggedToday: reminder.loggedToday,
        });
        continue;
      }

      // The unique user/date index protects first claims; conditional updates protect retries.
      const attemptCount = (existingLog?.attempt_count ?? 0) + 1;
      const claimedAt = new Date().toISOString();
      const claim = {
        status: "sending",
        attempt_count: attemptCount,
        last_attempt_at: claimedAt,
        timezone,
        expected_window_label: reminder.expectedWindowLabel,
        minutes_late: reminder.minutesLate,
        email_to: user.email,
      };
      const claimed = existingLog
        ? await supabase.from("sleep_reminder_logs").update(claim)
            .eq("id", existingLog.id).eq("status", "error")
            .eq("attempt_count", existingLog.attempt_count).select("id").maybeSingle()
        : await supabase.from("sleep_reminder_logs").insert({
            ...claim, user_id: user.id, reminder_date: todayYMD,
          }).select("id").maybeSingle();

      if (claimed.error || !claimed.data) {
        const conflict = claimed.error?.code === "23505" || (!claimed.error && !claimed.data);
        results.push({ user_id: user.id, email: user.email, action: conflict ? "skipped" : "error", reason: conflict ? "already_claimed" : "claim_failed" });
        continue;
      }

      let outcome: "sent" | "error" = "sent";
      let failure: ReturnType<typeof classifySendError> | null = null;
      try {
        await sendReminderEmail({ to: user.email, expectedWindowLabel: reminder.sampleSize >= 3 ? reminder.expectedWindowLabel : null });
      } catch (err: unknown) {
        outcome = "error";
        failure = classifySendError(err);
      }

      // Keep previous error history even when a later attempt succeeds.
      const history = [existingLog?.error_message, failure ? `${failure.kind}: ${failure.detail}` : null]
        .filter(Boolean).join("\n") || null;
      const finalized = await supabase.from("sleep_reminder_logs")
        .update({ status: outcome, error_message: history })
        .eq("id", claimed.data.id).eq("status", "sending")
        .eq("attempt_count", attemptCount).select("id").maybeSingle();

      if (finalized.error || !finalized.data) {
        // Never release a claim when the SMTP outcome may have been accepted.
        results.push({ user_id: user.id, email: user.email, action: "error", reason: "finalize_failed_manual_review" });
        break;
      }
      results.push({ user_id: user.id, email: user.email, action: outcome, reason: failure?.kind });
      // A bad shared SMTP credential affects all recipients: stop this execution immediately.
      if (failure?.kind === "auth_blocked") break;
    }

    const summary = results.reduce<Record<string, number>>((acc, row) => {
      acc[row.action] = (acc[row.action] ?? 0) + 1;
      return acc;
    }, {});

    return NextResponse.json({
      ok: true,
      checked: results.length,
      totalUsers: users.length,
      summary,
      // Do not expose individual email addresses or sleep activity to the scheduler.
      reasons: results.reduce<Record<string, number>>((acc, row) => {
        const reason = row.reason;
        if (reason && /^[a-z_]+$/.test(reason)) acc[reason] = (acc[reason] ?? 0) + 1;
        return acc;
      }, {}),
    }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json(
      { ok: false, error: "Unexpected reminder error" },
      { status: 500, headers: { "Cache-Control": "no-store" } },
    );
  }
}

export async function POST(req: Request) {
  return GET(req);
}
