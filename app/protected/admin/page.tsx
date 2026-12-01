"use client";

import React, { useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";

const ADMIN_EMAIL = "jlnalexander5@gmail.com";

type SleepNightAdminRow = {
  id: string;
  user_id: string;
  created_at: string;
  local_date: string | null;
  sleep_quality: number | string | null;
  sleep_latency_choice: string | null;
  wake_ups_choice: string | null;
  wake_recovery_choice: string | null;
};

type InvestigationRow = {
  id: string;
  user_id: string;
  factor_name: string;
  factor_classification: string | null;
  investigation_area: string | null;
  status: string;
  threshold_amount_degree: string | null;
  threshold_time_local: string | null;
  completed_at: string | null;
  created_at: string;
};

type CandidateNoteRow = {
  id: string;
  user_id: string;
  note_date: string;
  factor_name: string;
  effect_observed: string;
  note_text: string | null;
  created_at: string;
};

type EngineFeedbackRow = {
  id: string;
  user_id: string;
  local_date: string | null;
  engine_category: string | null;
  engine_protocol: string | null;
  user_agreed: boolean | null;
  missing_reason: string | null;
  created_at: string;
};

function ymd(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function dateKey(row: SleepNightAdminRow) {
  return row.local_date ?? row.created_at.slice(0, 10);
}

function shortUser(userId: string) {
  return userId ? `User ${userId.slice(0, 8)}` : "Unknown user";
}

function fmtDate(value: string | null | undefined) {
  if (!value) return "—";
  const raw = String(value).slice(0, 10);
  const [year, month, day] = raw.split("-").map(Number);

  if (year && month && day) {
    return new Date(year, month - 1, day).toLocaleDateString(undefined, {
      day: "numeric",
      month: "short",
      year: "numeric",
    });
  }

  return raw;
}

function prettyArea(value: string | null | undefined) {
  switch (value) {
    case "bedroom_bed":
      return "Bedroom / bed environment";
    case "house":
      return "House";
    case "food_drink":
      return "Food / drink";
    case "physical_activity":
      return "Physical activity";
    case "environment":
      return "Environment";
    case "other":
      return "Other";
    default:
      return value ? value.replaceAll("_", " ") : "—";
  }
}

function prettyEffect(value: string) {
  if (value === "no_noticeable_effect") return "No noticeable effect";
  if (value === "possible_effect") return "Possible effect";
  return "Not sure yet";
}

function formatThreshold(row: InvestigationRow) {
  const bits = [
    row.threshold_amount_degree,
    row.threshold_time_local ? row.threshold_time_local.slice(0, 5) : null,
  ].filter(Boolean);

  return bits.length ? bits.join(" · ") : "Threshold recorded";
}

function OverviewCard({
  title,
  value,
  note,
}: {
  title: string;
  value: React.ReactNode;
  note: string;
}) {
  return (
    <div className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
      <div className="text-sm font-normal uppercase tracking-wide text-gray-600">{title}</div>
      <div className="mt-2 text-3xl font-medium text-gray-900">{value}</div>
      <div className="mt-2 text-sm leading-relaxed text-gray-600">{note}</div>
    </div>
  );
}

// Dedicated tester activity monitor. All roster and activity queries are protected
// by a database-side administrator check. No sleep measurements are returned here.
type ClosedTestReport = {
  start_date: string;
  end_date: string;
  today: string;
  generated_at: string;
  rounds: string[];
  summary: {
    enrolled: number;
    registered: number;
    confirmed: number;
    profiles: number;
    sleep_users: number;
    sleep_records: number;
    investigations_started: number;
    investigations_completed: number;
    active_today: number | null;
    not_logged_today: number | null;
  };
  daily: { day: string; users_recording: number | null; sleep_records: number | null }[];
  testers: {
    email: string;
    registered_at: string | null;
    confirmed: boolean;
    has_profile: boolean;
    sleep_days: number;
    sleep_records: number;
    last_sleep_day: string | null;
    investigations_started: number;
    investigations_completed: number;
  }[];
};

function sydneyDate() {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Australia/Sydney", year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(new Date());
  const part = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}

function ClosedTestingMonitor() {
  const supabase = useMemo(() => createClient(), []);
  const [start, setStart] = useState(sydneyDate);
  const [report, setReport] = useState<ClosedTestReport | null>(null);
  const [knownRounds, setKnownRounds] = useState<string[]>([]);
  const [emails, setEmails] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      setError(null);
      setReport(null);
      if (!start || start < "2026-01-01" || start > "2100-01-01") {
        setError("Select a valid testing start date.");
        setLoading(false);
        return;
      }
      try {
        const { data, error: rpcError } = await supabase.rpc("sf_closed_test_report", { p_start: start });
        if (cancelled) return;
        if (rpcError) throw rpcError;
        if (!data || typeof data !== "object" || !Array.isArray(data.daily)) {
          throw new Error("The monitoring report is unavailable.");
        }
        const next = data as unknown as ClosedTestReport;
        setReport(next);
        setKnownRounds(next.rounds);
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : String((err as { message?: string })?.message ?? "Could not load tester activity."));
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => { cancelled = true; };
  }, [supabase, start, refresh]);

  function chooseRound(value: string) {
    setStart(value);
    setEmails("");
    setNotice(null);
    setReport(null);
  }

  async function changeRoster(action: "add" | "remove", list: string[]) {
    if (saving || loading || !report || report.start_date !== start) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const { data, error: rpcError } = await supabase.rpc("sf_closed_test_roster", {
        p_start: start, p_emails: list, p_action: action,
      });
      if (rpcError) throw rpcError;
      setNotice(`${Number(data ?? 0)} tester ${action === "add" ? "added" : "removed"} from this round.`);
      if (action === "add") setEmails("");
      setRefresh((n) => n + 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : String((err as { message?: string })?.message ?? "Could not update the tester register."));
    } finally {
      setSaving(false);
    }
  }

  const s = report?.summary;
  const period = report ? `${fmtDate(report.start_date)} – ${fmtDate(report.end_date)}` : "";
  const addList = [...new Set(emails.split(/[\s,;]+/).map((e) => e.trim().toLowerCase()).filter(Boolean))];
  const busy = loading || saving;

  return (
    <section className="mt-7 rounded-2xl border border-blue-200 bg-blue-50/40 p-4 shadow-sm sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-2xl font-medium text-blue-900">Closed Testing Monitor</h2>
          <p className="mt-1 text-sm text-gray-700">Track designated testers over 14 consecutive Sydney calendar days. Participation counts only, not sleep or investigation contents.</p>
        </div>
        <button type="button" disabled={busy} onClick={() => setRefresh((n) => n + 1)} className="rounded-lg border border-blue-200 bg-white px-4 py-2 text-sm font-medium text-blue-900 disabled:opacity-50">Refresh activity</button>
      </div>
      <div className="mt-4 flex flex-wrap items-end gap-3">
        <label className="block text-sm font-medium text-gray-800">
          First day of testing
          <input type="date" min="2026-01-01" max="2100-01-01" value={start} disabled={saving} onChange={(e) => chooseRound(e.target.value)} className="mt-1 block rounded-lg border border-gray-300 bg-white p-2 text-gray-900" />
        </label>
        {knownRounds.length > 0 && (
          <label className="block text-sm font-medium text-gray-800">
            Saved testing rounds
            <select value={knownRounds.includes(start) ? start : ""} disabled={saving} onChange={(e) => { if (e.target.value) chooseRound(e.target.value); }} className="mt-1 block max-w-full rounded-lg border border-gray-300 bg-white p-2 text-gray-900">
              <option value="" disabled>Select a round</option>
              {knownRounds.map((day) => <option key={day} value={day}>{fmtDate(day)}</option>)}
            </select>
          </label>
        )}
        {report && <span className="pb-2 text-sm text-gray-700">{period}</span>}
      </div>
      <p className="mt-2 text-sm text-gray-600">Choose the agreed start date once version 1.1 is available and the cohort is ready. Use the same date when returning. Google Play opt-in is checked separately.</p>
      {error && <p role="alert" className="mt-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-900">{error}</p>}
      {notice && <p role="status" className="mt-4 rounded-lg border border-green-200 bg-green-50 p-3 text-sm text-green-900">{notice}</p>}
      {loading && <p role="status" className="mt-4 text-gray-700">Loading tester activity…</p>}
      {report && s && (
        <>
          <div className="mt-5 rounded-xl border border-blue-200 bg-white p-4">
            <h3 className="text-lg font-medium text-gray-900">Tester register</h3>
            <p className="mt-1 text-sm text-gray-600">Enter the email addresses testers will actually use to register in SleepFixMe, one per line (or separated by commas). These can differ from their Google Play email addresses. Only add consenting testers.</p>
            <textarea aria-label="Tester account email addresses" value={emails} onChange={(e) => setEmails(e.target.value)} disabled={busy} rows={4} className="mt-3 w-full rounded-lg border border-gray-300 bg-white p-3 text-sm text-gray-900" placeholder="tester@example.com" />
            <button type="button" disabled={busy || addList.length === 0 || addList.length > 100} onClick={() => void changeRoster("add", addList)} className="mt-2 rounded-lg bg-blue-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-50">{saving ? "Saving…" : `Add testers${addList.length ? ` (${addList.length})` : ""}`}</button>
            <p className="mt-2 text-xs text-gray-600">Adding an address does not create an app account or enrol anyone in Google Play.</p>
          </div>
          <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <OverviewCard title="Registered testers" value={`${s.registered} / ${s.enrolled}`} note={`${s.confirmed} email-confirmed app accounts; roster is not the Play opt-in count.`} />
            <OverviewCard title="Profiles saved" value={s.profiles} note="Roster accounts with a saved profile, including existing profiles." />
            <OverviewCard title="Recorded sleep today" value={s.active_today ?? "—"} note="Distinct roster members creating a new sleep record today in this round." />
            <OverviewCard title="Not logged today" value={s.not_logged_today ?? "—"} note="Roster members without a new sleep entry today; today is not yet complete." />
            <OverviewCard title="Sleep participants" value={s.sleep_users} note="Distinct testers with at least one new sleep record in this round." />
            <OverviewCard title="Sleep records" value={s.sleep_records} note="New sleep records created during the selected round." />
            <OverviewCard title="Investigations started" value={s.investigations_started} note="New investigations created during the selected round." />
            <OverviewCard title="Investigations completed" value={s.investigations_completed} note="Investigations currently marked completed, with completion dates inside the round." />
          </div>
          <div className="mt-6 rounded-xl border border-gray-200 bg-white p-4">
            <h3 className="text-lg font-medium text-gray-900">14-day participation tracker</h3>
            <p className="mt-1 text-sm text-gray-600">Each number is the distinct testers who created a sleep record that day. A dash denotes a future day. A zero is no recorded submission, not proof of no app use.</p>
            <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-7">
              {report.daily.map((d, i) => (
                <div key={d.day} className={`rounded-lg border p-2 text-center ${d.day === report.today ? "border-blue-500 bg-blue-50" : d.users_recording === null ? "border-gray-200 bg-gray-50" : d.users_recording === 0 ? "border-amber-200 bg-amber-50" : "border-emerald-200 bg-emerald-50"}`}>
                  <div className="text-xs font-medium text-gray-700">Day {i + 1}{d.day === report.today ? " · Today" : ""}</div>
                  <div className="text-xs text-gray-600">{fmtDate(d.day)}</div>
                  <div className="mt-1 text-xl font-medium text-gray-900">{d.users_recording ?? "—"}{d.users_recording !== null ? `/${s.enrolled}` : ""}</div>
                  <div className="text-xs text-gray-600">{d.sleep_records === null ? "Not started" : `${d.sleep_records} records`}</div>
                </div>
              ))}
            </div>
          </div>
          <div className="mt-6 rounded-xl border border-gray-200 bg-white p-4">
            <h3 className="text-lg font-medium text-gray-900">Individual participation</h3>
            <p className="mt-1 text-sm text-gray-600">Use this to follow up with testers who have not registered or contributed. No sleep values, notes or investigation details are displayed.</p>
            {report.testers.length === 0 ? <p className="mt-4 text-sm text-gray-600">No testers added to this round yet.</p> : (
              <div className="mt-4 overflow-x-auto">
                <table className="w-full border-collapse text-left text-sm">
                  <thead><tr className="bg-gray-50 text-gray-700">
                    {['Tester email', 'App account', 'Profile', 'Sleep days', 'Records', 'Last entry day', 'Started', 'Completed', 'Roster'].map((h) => <th key={h} scope="col" className="p-2 font-medium whitespace-nowrap">{h}</th>)}
                  </tr></thead>
                  <tbody>{report.testers.map((t) => (
                    <tr key={t.email} className="border-t border-gray-100 text-gray-900">
                      <td className="p-2 break-all">{t.email}</td>
                      <td className="p-2">{!t.registered_at ? "Not registered" : t.confirmed ? "Confirmed" : "Unconfirmed"}</td>
                      <td className="p-2">{t.has_profile ? "Saved" : "Not saved"}</td>
                      <td className="p-2 whitespace-nowrap">{t.sleep_days}/14</td>
                      <td className="p-2">{t.sleep_records}</td>
                      <td className="p-2 whitespace-nowrap">{fmtDate(t.last_sleep_day)}</td>
                      <td className="p-2">{t.investigations_started}</td>
                      <td className="p-2">{t.investigations_completed}</td>
                      <td className="p-2"><button type="button" disabled={busy} onClick={() => { if (window.confirm(`Remove ${t.email} from this testing round? Their app account and records will not be deleted, but they will no longer count in this round.`)) void changeRoster("remove", [t.email]); }} className="text-sm text-red-700 underline disabled:opacity-50">Remove</button></td>
                    </tr>
                  ))}</tbody>
                </table>
              </div>
            )}
          </div>
          <p className="mt-4 text-xs leading-relaxed text-gray-600">Last refreshed: {new Date(report.generated_at).toLocaleString("en-AU", { timeZone: "Australia/Sydney" })} (Sydney). Counts use stored creation/completion timestamps, not app launches, login history or backdated sleep-night dates. Deleted records and changes to account emails can affect historical counts. The register reflects its current membership; it is not an immutable audit log.</p>
        </>
      )}
    </section>
  );
}

export default function AdminPage() {
  const supabase = useMemo(() => createClient(), []);

  const [loading, setLoading] = useState(true);
  const [accessDenied, setAccessDenied] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [nights, setNights] = useState<SleepNightAdminRow[]>([]);
  const [investigations, setInvestigations] = useState<InvestigationRow[]>([]);
  const [candidateNotes, setCandidateNotes] = useState<CandidateNoteRow[]>([]);
  const [feedback, setFeedback] = useState<EngineFeedbackRow[]>([]);
  const [optionalWarning, setOptionalWarning] = useState<string | null>(null);
  const [overviewRefresh, setOverviewRefresh] = useState(0);
  const [refreshingOverview, setRefreshingOverview] = useState(false);
  const [dateWindow, setDateWindow] = useState<{ today: string; weekStart: string } | null>(null);

  useEffect(() => {
    const now = new Date();
    const weekStartDate = new Date(now);
    weekStartDate.setDate(weekStartDate.getDate() - 6);

    setDateWindow({
      today: ymd(now),
      weekStart: ymd(weekStartDate),
    });
  }, []);

  useEffect(() => {
    let cancelled = false;

    async function loadAdmin() {
      setRefreshingOverview(true);
      setError(null);
      setOptionalWarning(null);

      try {
        const { data: authData, error: authErr } = await supabase.auth.getUser();
        const email = authData?.user?.email ?? "";
        if (cancelled) return;
        if (authErr || email.toLowerCase() !== ADMIN_EMAIL.toLowerCase()) {
          setAccessDenied(true);
          return;
        }
        setAccessDenied(false);

        const [nightRes, investigationRes, feedbackRes] = await Promise.all([
          supabase
            .from("sleep_nights")
            .select(
              "id,user_id,created_at,local_date,sleep_quality,sleep_latency_choice,wake_ups_choice,wake_recovery_choice",
            )
            .order("local_date", { ascending: false, nullsFirst: false })
            .order("created_at", { ascending: false })
            .limit(500),

          // The same database-side administrator guard used by the tester monitor.
          // Only the existing investigation and candidate-note fields are returned.
          supabase.rpc("sf_admin_investigation_overview"),

          supabase
            .from("sleep_engine_feedback")
            .select(
              "id,user_id,local_date,engine_category,engine_protocol,user_agreed,missing_reason,created_at",
            )
            .order("created_at", { ascending: false })
            .limit(200),
        ]);
        if (cancelled) return;
        if (nightRes.error) throw nightRes.error;
        if (investigationRes.error) throw investigationRes.error;

        const report = investigationRes.data as unknown as {
          investigations: InvestigationRow[];
          candidate_notes: CandidateNoteRow[];
        } | null;
        if (!report || !Array.isArray(report.investigations) || !Array.isArray(report.candidate_notes)) {
          throw new Error("The Admin investigation report is unavailable.");
        }
        setNights((nightRes.data ?? []) as unknown as SleepNightAdminRow[]);
        setInvestigations(report.investigations);
        setCandidateNotes(report.candidate_notes);

        if (feedbackRes.error) {
          setFeedback([]);
          setOptionalWarning("Protocol feedback could not be loaded.");
        } else {
          setFeedback((feedbackRes.data ?? []) as unknown as EngineFeedbackRow[]);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : String((err as { message?: string })?.message ?? "Could not load the Admin overview."));
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
          setRefreshingOverview(false);
        }
      }
    }

    loadAdmin();

    return () => {
      cancelled = true;
    };
  }, [supabase, overviewRefresh]);

  const summary = useMemo(() => {
    const weekStart = dateWindow?.weekStart ?? "";
    const today = dateWindow?.today ?? "";

    const userIds = new Set<string>();
    nights.forEach((row) => userIds.add(row.user_id));
    investigations.forEach((row) => userIds.add(row.user_id));
    candidateNotes.forEach((row) => userIds.add(row.user_id));
    feedback.forEach((row) => userIds.add(row.user_id));

    const activeUsersThisWeek = new Set(
      weekStart && today
        ? nights
            .filter((row) => {
              const key = dateKey(row);
              return key >= weekStart && key <= today;
            })
            .map((row) => row.user_id)
        : [],
    );

    const activeInvestigations = investigations.filter((row) => row.status === "active");
    const completedInvestigations = investigations.filter((row) => row.status === "completed");
    const mismatches = feedback.filter((row) => row.user_agreed === false);
    const matches = feedback.filter((row) => row.user_agreed === true);

    return {
      users: userIds.size,
      activeUsersThisWeek: activeUsersThisWeek.size,
      activeInvestigations,
      completedInvestigations,
      mismatches,
      matches,
    };
  }, [nights, investigations, candidateNotes, feedback, dateWindow]);

  if (loading || !dateWindow) {
    return <div className="mx-auto max-w-6xl p-7">Loading admin...</div>;
  }

  if (accessDenied) {
    return (
      <div className="mx-auto max-w-4xl p-7">
        <h1 className="text-3xl font-medium text-blue-900">Admin</h1>
        <p className="mt-3 text-gray-700">Access denied.</p>
      </div>
    );
  }

  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-8">
      <h1 className="text-3xl font-medium tracking-tight text-blue-900">Admin</h1>
      <p className="mt-2 max-w-4xl text-gray-700">
        A practical overview of what people are doing in SleepFix, what they are investigating,
        and where the interpretation engine may be missing something.
      </p>

      {error ? (
        <div className="mt-5 rounded-2xl border border-red-200 bg-red-50 p-4 text-gray-900">
          {error}
        </div>
      ) : null}

      {optionalWarning ? (
        <div className="mt-5 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-gray-900">
          {optionalWarning}
        </div>
      ) : null}

      <ClosedTestingMonitor />

      <div className="mt-7 flex flex-wrap items-center gap-3">
        <button type="button" disabled={refreshingOverview} onClick={() => setOverviewRefresh((n) => n + 1)} className="rounded-lg border border-blue-200 bg-white px-4 py-2 text-sm font-medium text-blue-900 disabled:opacity-50">Refresh overview</button>
        {refreshingOverview && <span role="status" className="text-sm text-gray-700">Refreshing overview…</span>}
      </div>
      {error ? (
        <p role="alert" className="mt-4 rounded-lg border border-red-200 bg-red-50 p-4 text-red-900">The general Admin overview could not be loaded. Refresh the overview to retry. The Closed Testing Monitor is independent.</p>
      ) : (
      <>
      {/* Simple overview */}
      <section className="mt-7 rounded-2xl border border-blue-200 bg-blue-50/40 p-6 shadow-sm">
        <h2 className="text-2xl font-medium text-gray-900">At a glance</h2>
        <p className="mt-1 text-gray-700">
          Just the numbers that are useful for running the app.
        </p>

        <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <OverviewCard
            title="Users"
            value={summary.users}
            note="People who have generated activity in the app."
          />
          <OverviewCard
            title="Active this week"
            value={summary.activeUsersThisWeek}
            note="Users who recorded at least one sleep night in the last 7 days."
          />
          <OverviewCard
            title="Investigating now"
            value={summary.activeInvestigations.length}
            note="Formal investigations currently underway."
          />
          <OverviewCard
            title="Findings recorded"
            value={summary.completedInvestigations.length}
            note="Completed investigations with a recorded result."
          />
        </div>
      </section>

      {/* What needs attention */}
      <section className="mt-7 rounded-2xl border border-amber-200 bg-amber-50/50 p-6 shadow-sm">
        <h2 className="text-2xl font-medium text-gray-900">What needs attention?</h2>
        <p className="mt-1 text-gray-700">
          The most useful admin information is where SleepFix may have misunderstood the user.
        </p>

        {summary.mismatches.length ? (
          <div className="mt-5 grid gap-3">
            {summary.mismatches.slice(0, 8).map((item) => (
              <div key={item.id} className="rounded-xl border border-amber-200 bg-white p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="font-medium text-gray-900">{shortUser(item.user_id)}</div>
                  <div className="text-sm text-gray-600">
                    {fmtDate(item.local_date ?? item.created_at)}
                  </div>
                </div>

                <div className="mt-2 text-sm text-gray-600">
                  SleepFix focus: {item.engine_category ?? "Unknown"}
                  {item.engine_protocol ? ` · ${item.engine_protocol.replace(/^RRSM\b/, "RSM")}` : ""}
                </div>

                <div className="mt-3 rounded-lg bg-gray-50 p-3 text-gray-900">
                  <span className="font-medium">User said something was missing:</span>{" "}
                  {item.missing_reason?.trim() || "No explanation was entered."}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="mt-5 rounded-xl border border-dashed border-amber-300 bg-white p-5 text-gray-700">
            No engine-mismatch notes yet.
          </div>
        )}
      </section>

      {/* Current investigations */}
      <section className="mt-7 rounded-2xl border border-emerald-200 bg-emerald-50/40 p-6 shadow-sm">
        <h2 className="text-2xl font-medium text-gray-900">Current investigations</h2>
        <p className="mt-1 text-gray-700">
          What users are actively trying to understand right now.
        </p>

        {summary.activeInvestigations.length ? (
          <div className="mt-5 grid gap-3 md:grid-cols-2">
            {summary.activeInvestigations.slice(0, 12).map((item) => (
              <div key={item.id} className="rounded-xl border border-emerald-200 bg-white p-4">
                <div className="font-medium text-gray-900">{item.factor_name}</div>
                <div className="mt-1 text-sm text-gray-600">
                  {shortUser(item.user_id)} · {prettyArea(item.investigation_area)}
                </div>
                <div className="mt-2 text-sm text-gray-600">
                  Started {fmtDate(item.created_at)}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="mt-5 rounded-xl border border-dashed border-emerald-300 bg-white p-5 text-gray-700">
            No active investigations at the moment.
          </div>
        )}
      </section>

      {/* Completed findings */}
      <section className="mt-7 rounded-2xl border border-violet-200 bg-violet-50/40 p-6 shadow-sm">
        <h2 className="text-2xl font-medium text-gray-900">Recent findings</h2>
        <p className="mt-1 text-gray-700">
          Completed investigations and the thresholds users decided were useful.
        </p>

        {summary.completedInvestigations.length ? (
          <div className="mt-5 grid gap-3 md:grid-cols-2">
            {summary.completedInvestigations.slice(0, 12).map((item) => (
              <div key={item.id} className="rounded-xl border border-violet-200 bg-white p-4">
                <div className="font-medium text-gray-900">{item.factor_name}</div>
                <div className="mt-1 text-sm text-gray-600">{shortUser(item.user_id)}</div>
                <div className="mt-3">
                  <span className="text-sm font-medium text-gray-600">Recorded threshold: </span>
                  <span className="font-medium text-gray-900">{formatThreshold(item)}</span>
                </div>
                <div className="mt-2 text-sm text-gray-600">
                  Completed {fmtDate(item.completed_at ?? item.created_at)}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="mt-5 rounded-xl border border-dashed border-violet-300 bg-white p-5 text-gray-700">
            No completed investigation findings yet.
          </div>
        )}
      </section>

      {/* Possible factors */}
      <section className="mt-7 rounded-2xl border border-sky-200 bg-sky-50/40 p-6 shadow-sm">
        <h2 className="text-2xl font-medium text-gray-900">Possible factors users are noticing</h2>
        <p className="mt-1 text-gray-700">
          Useful for seeing what people are considering before they decide whether a formal investigation is needed.
        </p>

        {candidateNotes.length ? (
          <div className="mt-5 grid gap-3">
            {candidateNotes.slice(0, 10).map((item) => (
              <div key={item.id} className="rounded-xl border border-sky-200 bg-white p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="font-medium text-gray-900">{item.factor_name}</div>
                    <div className="mt-1 text-sm text-gray-600">
                      {shortUser(item.user_id)} · {fmtDate(item.note_date)}
                    </div>
                  </div>
                  <span className="rounded-full border border-gray-200 bg-gray-50 px-3 py-1 text-sm font-medium text-gray-900">
                    {prettyEffect(item.effect_observed)}
                  </span>
                </div>

                {item.note_text ? (
                  <div className="mt-3 rounded-lg bg-gray-50 p-3 text-sm leading-relaxed text-gray-800">
                    {item.note_text}
                  </div>
                ) : null}
              </div>
            ))}
          </div>
        ) : (
          <div className="mt-5 rounded-xl border border-dashed border-sky-300 bg-white p-5 text-gray-700">
            No possible-factor notes yet.
          </div>
        )}
      </section>

      {/* Protocol feedback */}
      <section className="mt-7 rounded-2xl border border-gray-200 bg-white p-6 shadow-sm">
        <h2 className="text-2xl font-medium text-gray-900">Protocol feedback</h2>
        <p className="mt-1 text-gray-700">
          A simple check of whether users thought SleepFix was focusing on the right thing.
        </p>

        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          <OverviewCard
            title="Matched"
            value={summary.matches.length}
            note='Users who chose "Yes, this matches".'
          />
          <OverviewCard
            title="Something missing"
            value={summary.mismatches.length}
            note='Users who chose "No, something is missing".'
          />
        </div>
      </section>

      {/* Recent sleep activity - collapsed */}
      <details className="mt-7 rounded-2xl border border-gray-200 bg-white shadow-sm">
        <summary className="cursor-pointer p-6">
          <span className="text-xl font-medium text-gray-900">Recent sleep activity</span>
          <span className="ml-3 text-sm text-gray-600">Optional reference</span>
        </summary>

        <div className="border-t border-gray-200 p-6">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="bg-gray-50">
                  <th className="p-3 text-sm font-normal text-gray-600">Date</th>
                  <th className="p-3 text-sm font-normal text-gray-600">User</th>
                  <th className="p-3 text-sm font-normal text-gray-600">Quality</th>
                  <th className="p-3 text-sm font-normal text-gray-600">Latency</th>
                  <th className="p-3 text-sm font-normal text-gray-600">Wake-ups</th>
                  <th className="p-3 text-sm font-normal text-gray-600">Awake after waking</th>
                </tr>
              </thead>
              <tbody>
                {nights.slice(0, 25).map((row) => (
                  <tr key={row.id} className="border-t border-gray-100">
                    <td className="p-3">{fmtDate(dateKey(row))}</td>
                    <td className="p-3">{shortUser(row.user_id)}</td>
                    <td className="p-3">{row.sleep_quality ?? "—"}</td>
                    <td className="p-3">
                      {row.sleep_latency_choice ? `${row.sleep_latency_choice} min` : "—"}
                    </td>
                    <td className="p-3">{row.wake_ups_choice ?? "—"}</td>
                    <td className="p-3">
                      {row.wake_recovery_choice ? `${row.wake_recovery_choice} min` : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </details>
      </>
      )}

      <div className="mt-7 text-sm text-gray-600">
        Admin access is restricted to <span className="font-medium">{ADMIN_EMAIL}</span>.
      </div>
    </main>
  );
}
