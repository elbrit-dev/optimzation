"use client";
import { useEffect, useState } from "react";
import { Check, Loader2, Star, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@calendar/components/ui/button";
import { Input } from "@calendar/components/ui/input";
import { Textarea } from "@calendar/components/ui/textarea";
import { callInterviewResult, questionsFor } from "@calendar/lib/calendar/interview-result";

const RESULTS = [
  { value: "Selected", label: "Selected", button: "bg-green-600 text-white hover:bg-green-700", banner: "border-green-300 bg-green-50 text-green-800" },
  { value: "On Hold", label: "On-hold", button: "bg-yellow-400 text-black hover:bg-yellow-500", banner: "border-yellow-300 bg-yellow-50 text-yellow-900" },
  { value: "Rejected", label: "Rejected", button: "bg-red-600 text-white hover:bg-red-700", banner: "border-red-300 bg-red-50 text-red-800" },
];
const LABEL = "text-[11px] font-semibold uppercase tracking-wide text-muted-foreground";
const rupees = (n) => `₹${Number(n).toLocaleString("en-IN")}`;
const showDate = (d) => new Date(`${d}T00:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

/** What's wrong with the CTC range and joining date asked on Selected, or "" when they're fine. */
function selectionProblem({ from, to, joining }) {
  const a = Number(from), b = Number(to);
  if (!from || !to || !joining) return "Enter the CTC range and the joining date.";
  if (!(a > 0) || !(b > 0)) return "The CTC range must be amounts above zero.";
  if (b < a) return "The CTC range's upper amount must not be below the lower one.";
  if (joining < today()) return "The joining date can't be in the past.";
  return "";
}

/** 1 to `max` stars for one question. Pressing the chosen star again clears it. */
function Rating({ value, max, question, disabled, onChange }) {
  return (
    <div role="group" aria-label={`${question}: rating`} className="flex shrink-0 items-center">
      {Array.from({ length: max }, (_, i) => i + 1).map((n) => (
        <button
          key={n}
          type="button"
          aria-pressed={value === n}
          aria-label={`${question}: ${n} out of ${max}`}
          disabled={disabled}
          onClick={() => onChange(value === n ? 0 : n)}
          className="flex size-9 items-center justify-center rounded-md transition enabled:hover:bg-muted disabled:cursor-default"
        >
          <Star className={`size-6 ${n <= value ? "fill-yellow-400 text-yellow-500" : "text-muted-foreground/50"}`} />
        </button>
      ))}
      <span className="w-9 text-right text-xs font-medium text-muted-foreground">{value ? `${value}/${max}` : ""}</span>
    </div>
  );
}

/**
 * Tick / wrong for one question. Pressing the chosen one again clears it. Only for an ERP whose Interview
 * Result API doesn't save ratings yet, and for interviews that were closed with ticks.
 */
function Mark({ ok, question, disabled, onChange }) {
  const option = (value, Icon, name, on) => (
    <button
      type="button"
      aria-pressed={ok === value}
      aria-label={`${question}: ${name}`}
      disabled={disabled}
      onClick={() => onChange(ok === value ? null : value)}
      className={`flex size-9 items-center justify-center rounded-md border transition disabled:cursor-default ${
        ok === value ? on : "border-input bg-background text-muted-foreground enabled:hover:bg-muted"
      }`}
    >
      <Icon className="size-5" strokeWidth={2.5} />
    </button>
  );
  return (
    <div className="flex shrink-0 gap-1.5">
      {option(true, Check, "yes", "border-green-600 bg-green-600 text-white")}
      {option(false, X, "no", "border-red-600 bg-red-600 text-white")}
    </div>
  );
}

/**
 * The interviewer's part of a final interview event: the job's questions (a
 * star rating, with a comment), common notes, and Selected / On-hold / Rejected.
 * Selected also asks the CTC range and the joining date (19 Dec 2026).
 * The result becomes the applicant's status in ERP, which moves their card on
 * the Onboarding Process board. Draws nothing for anyone ERP says may not answer.
 */
export function InterviewResult({ schedule }) {
  const [data, setData] = useState(null);
  const [answers, setAnswers] = useState([]);
  const [notes, setNotes] = useState("");
  const [asking, setAsking] = useState(null);
  const [busy, setBusy] = useState("");
  // Asked when the interviewer selects the candidate (only once ERP saves them: reply.selection_details)
  const [selection, setSelection] = useState({ from: "", to: "", joining: "" });

  const show = (reply) => {
    const saved = Array.isArray(reply.answers) ? reply.answers : [];
    setAnswers(
      questionsFor(reply.role).map((q) => {
        const a = saved.find((s) => s.q === q);
        return { q, rating: a?.rating || 0, ok: a?.ok ?? null, comment: a?.comment ?? "" };
      })
    );
    setNotes(reply.notes || "");
    setData(reply);
  };

  useEffect(() => {
    let live = true;
    callInterviewResult({ action: "get", schedule })
      .then((reply) => live && reply.allowed && show(reply))
      .catch(() => {}); // not set up in this ERP, or offline: the event shows as before
    return () => {
      live = false;
    };
  }, [schedule]);

  if (!data) return null;

  const send = async (action, result) => {
    setBusy(result || action);
    try {
      const details =
        result === "Selected" && data.selection_details ? { ctc_from: selection.from, ctc_to: selection.to, joining_date: selection.joining } : {};
      const reply = await callInterviewResult({ action, schedule, answers: JSON.stringify(answers), notes, ...(result ? { result } : {}), ...details });
      show(reply);
      setAsking(null);
      toast.success(result ? `${reply.applicant}: ${asking.label}. Status and board updated.` : "Notes saved.");
    } catch (error) {
      toast.error(error.message);
    } finally {
      setBusy("");
    }
  };
  const change = (i, patch) => setAnswers((list) => list.map((a, n) => (n === i ? { ...a, ...patch } : a)));
  const locked = Boolean(data.locked);
  const stars = (a) => Boolean(data.rating_max) && !(locked && !a.rating && a.ok !== null);
  // HR can reopen an application in ERP: an earlier result then no longer stands.
  const result = locked || data.result === data.applicant_status ? RESULTS.find((r) => r.value === data.result) : undefined;
  const chosen = result?.value === "Selected" && data.selection?.ctc_from ? data.selection : null;
  const askSelection = asking?.value === "Selected" && Boolean(data.selection_details);
  const problem = askSelection ? selectionProblem(selection) : "";
  const pick = (patch) => setSelection((v) => ({ ...v, ...patch }));

  return (
    <section aria-label="Interview result" className="space-y-4 rounded-lg border p-3">
      {result ? (
        <p className={`rounded-md border px-3 py-2 text-sm font-semibold ${result.banner}`}>Result: {result.label}</p>
      ) : null}
      {chosen ? (
        <dl className="grid grid-cols-2 gap-3 rounded-md border px-3 py-2 text-sm">
          <div>
            <dt className={LABEL}>CTC range</dt>
            <dd className="font-medium text-foreground">
              {rupees(chosen.ctc_from)} – {rupees(chosen.ctc_to)}
            </dd>
          </div>
          <div>
            <dt className={LABEL}>Joining date</dt>
            <dd className="font-medium text-foreground">{showDate(chosen.joining_date)}</dd>
          </div>
        </dl>
      ) : null}
      {locked && data.applicant_status !== data.result ? (
        <p className="text-xs text-muted-foreground">The application is already {data.applicant_status}, so the result can&apos;t be changed here.</p>
      ) : null}

      {answers.length ? (
        <div className="space-y-3">
          <p className={LABEL}>Questions</p>
          {answers.map((a, i) => (
            <div key={a.q} className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                <span className="text-sm font-medium text-foreground">
                  {i + 1}. {a.q}
                </span>
                {stars(a) ? (
                  <Rating value={a.rating} max={data.rating_max} question={a.q} disabled={locked} onChange={(rating) => change(i, { rating, ok: null })} />
                ) : (
                  <Mark ok={a.ok} question={a.q} disabled={locked} onChange={(ok) => change(i, { ok })} />
                )}
              </div>
              <Textarea
                aria-label={`Comments: ${a.q}`}
                placeholder="Comments"
                rows={2}
                maxLength={1000}
                value={a.comment}
                disabled={locked}
                onChange={(e) => change(i, { comment: e.target.value })}
              />
            </div>
          ))}
        </div>
      ) : null}

      <div className="space-y-2">
        <label htmlFor={`interview-notes-${schedule}`} className={LABEL}>
          Common notes
        </label>
        <Textarea
          id={`interview-notes-${schedule}`}
          rows={3}
          maxLength={3000}
          value={notes}
          disabled={locked}
          onChange={(e) => setNotes(e.target.value)}
        />
      </div>

      {locked ? null : asking ? (
        <div role="alertdialog" aria-label="Confirm the result" className="space-y-3 rounded-md bg-muted/60 p-3">
          <p className="text-sm text-foreground">
            Mark <strong>{data.applicant}</strong> as <strong>{asking.label}</strong>? This changes the application status and moves the card on the Onboarding Process board.
            {asking.value === "On Hold" ? "" : " Only HR can change it afterwards."}
          </p>
          {askSelection ? (
            <div className="space-y-3">
              <fieldset className="space-y-1.5">
                <legend className={LABEL}>CTC range (per year, ₹)</legend>
                <div className="flex items-center gap-2">
                  <Input
                    type="number"
                    inputMode="numeric"
                    min="1"
                    step="1000"
                    aria-label="CTC from"
                    placeholder="From"
                    value={selection.from}
                    disabled={Boolean(busy)}
                    onChange={(e) => pick({ from: e.target.value })}
                  />
                  <span className="text-sm text-muted-foreground">to</span>
                  <Input
                    type="number"
                    inputMode="numeric"
                    min="1"
                    step="1000"
                    aria-label="CTC to"
                    placeholder="To"
                    value={selection.to}
                    disabled={Boolean(busy)}
                    onChange={(e) => pick({ to: e.target.value })}
                  />
                </div>
              </fieldset>
              <div className="space-y-1.5">
                <label htmlFor={`joining-date-${schedule}`} className={LABEL}>
                  Joining date
                </label>
                <Input
                  id={`joining-date-${schedule}`}
                  type="date"
                  min={today()}
                  value={selection.joining}
                  disabled={Boolean(busy)}
                  onChange={(e) => pick({ joining: e.target.value })}
                />
              </div>
              {problem && (selection.from || selection.to || selection.joining) ? <p className="text-xs text-red-700">{problem}</p> : null}
            </div>
          ) : null}
          <div className="grid grid-cols-2 gap-2">
            <Button variant="outline" disabled={Boolean(busy)} onClick={() => setAsking(null)}>
              Cancel
            </Button>
            <Button className={asking.button} disabled={Boolean(busy) || Boolean(problem)} onClick={() => send("decide", asking.value)}>
              {busy ? <Loader2 className="size-4 animate-spin" /> : null}
              Yes, {asking.label}
            </Button>
          </div>
        </div>
      ) : (
        <div className="space-y-2">
          <div className="grid grid-cols-3 gap-2">
            {RESULTS.map((r) => (
              <Button key={r.value} className={r.button} disabled={Boolean(busy)} onClick={() => setAsking(r)}>
                {r.label}
              </Button>
            ))}
          </div>
          <Button variant="outline" className="w-full" disabled={Boolean(busy)} onClick={() => send("save")}>
            {busy === "save" ? <Loader2 className="size-4 animate-spin" /> : null}
            Save notes without a result
          </Button>
        </div>
      )}
    </section>
  );
}
