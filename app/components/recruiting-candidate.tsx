"use client";
import { useState, type FormEvent } from "react";
import {
  CalendarPlus,
  Download,
  ExternalLink,
  FileText,
  Pencil,
  Trash2,
} from "lucide-react";
import { dateLabel, save, send } from "../../lib/api";
import {
  companyNow,
  cvProblem,
  cvUrl,
  kindLabels,
  needsResult,
  outcomes,
  resultLabels,
  uploadCv,
  type Activity,
  type ActivityKind,
  type ActivityResult,
  type Candidate,
  type CandidateDetail,
  type Job,
  type Stage,
} from "../../lib/recruiting";
import { Field, Modal } from "./modal";
import {
  LoadState,
  ResultBadge,
  StageBadge,
  errorText,
  reportAccessError,
  useLoad,
} from "./recruiting-shared";

type Shared = { onError: (error: unknown) => void };

/** Runs a save, showing its problem inside the form that started it. */
function useSave(onError: (error: unknown) => void) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function run(work: () => Promise<void>) {
    setBusy(true);
    setError("");
    try {
      await work();
    } catch (problem) {
      setError(errorText(problem));
      reportAccessError(problem, onError);
    } finally {
      setBusy(false);
    }
  }
  return { busy, error, setError, run };
}

export function CandidateForm({
  candidate,
  jobs,
  saved,
  cancel,
  onError,
}: Shared & {
  candidate: Candidate | null;
  jobs: Job[];
  saved: (id: string) => void;
  cancel: () => void;
}) {
  // The same ID on every attempt means a retry can never add the person twice.
  const [id] = useState(() => candidate?.id ?? crypto.randomUUID());
  const [created, setCreated] = useState(false);
  const { busy, error, setError, run } = useSave(onError);
  const choices = jobs.filter((job) =>
    candidate
      ? job.id === candidate.jobId ||
        (job.branchId === candidate.branchId && job.status !== "closed")
      : job.status !== "closed",
  );
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const value = (name: string) => String(form.get(name) ?? "").trim();
    const file = form.get("cv");
    const cv = file instanceof File && file.size ? file : null;
    const problem = cv && cvProblem(cv);
    if (problem) return setError(problem);
    const input = {
      jobId: value("jobId"),
      name: value("name"),
      email: value("email"),
      phone: value("phone"),
      source: value("source"),
      notes: value("notes"),
      cvLink: value("cvLink"),
      nextStep: value("nextStep"),
      nextStepDate: value("nextStepDate") || null,
    };
    void run(async () => {
      if (candidate)
        await save(`/recruiting/candidates/${id}`, "PATCH", {
          expectedRevision: candidate.revision,
          candidate: input,
        });
      else if (!created) {
        await save("/recruiting/candidates", "POST", { id, candidate: input });
        setCreated(true);
      }
      if (cv) await uploadCv(id, cv);
      saved(id);
    });
  }
  return (
    <form onSubmit={submit}>
      <fieldset
        className="form-grid recruiting-fieldset"
        disabled={busy || created}
      >
        <Field label="Full name">
          <input
            name="name"
            defaultValue={candidate?.name}
            maxLength={120}
            required
          />
        </Field>
        <Field label="Job opening">
          <select
            name="jobId"
            defaultValue={
              candidate?.jobId ?? (choices.length === 1 ? choices[0].id : "")
            }
            required
          >
            <option value="">Select a job opening</option>
            {choices.map((job) => (
              <option key={job.id} value={job.id}>
                {job.title} / {job.branchName}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Phone (optional)">
          <input
            name="phone"
            type="tel"
            defaultValue={candidate?.phone}
            maxLength={40}
          />
        </Field>
        <Field label="Email (optional)">
          <input
            name="email"
            type="email"
            defaultValue={candidate?.email}
            maxLength={254}
          />
        </Field>
        <Field label="Source (optional)">
          <input
            name="source"
            list="recruiting-sources"
            defaultValue={candidate?.source}
            maxLength={120}
          />
        </Field>
        <datalist id="recruiting-sources">
          {["LinkedIn", "Job board", "Referral", "Walk-in", "Agency"].map(
            (name) => (
              <option key={name} value={name} />
            ),
          )}
        </datalist>
        <Field label="CV link (optional)">
          <input
            name="cvLink"
            type="url"
            placeholder="https://"
            defaultValue={candidate?.cvLink}
            maxLength={2000}
          />
        </Field>
        <Field label="Next step (optional)">
          <input
            name="nextStep"
            defaultValue={candidate?.nextStep}
            maxLength={500}
          />
        </Field>
        <Field label="Next step date (optional)">
          <input
            name="nextStepDate"
            type="date"
            defaultValue={candidate?.nextStepDate ?? ""}
          />
        </Field>
        <div className="field full">
          <Field label="Notes (optional)">
            <textarea
              name="notes"
              rows={3}
              defaultValue={candidate?.notes}
              maxLength={4000}
            />
          </Field>
        </div>
      </fieldset>
      <div className="recruiting-file">
        <Field
          label={
            candidate?.cvFile
              ? "Replace the CV file (PDF or Word, up to 5 MB)"
              : "CV file (optional, PDF or Word, up to 5 MB)"
          }
        >
          <input name="cv" type="file" accept=".pdf,.doc,.docx" disabled={busy} />
        </Field>
      </div>
      {error && (
        <p className="error" role="alert">
          {created ? `The candidate is saved, but not the CV. ${error}` : error}
        </p>
      )}
      <footer className="modal-footer">
        <button
          type="button"
          className="button secondary"
          onClick={() => (created ? saved(id) : cancel())}
          disabled={busy}
        >
          {created ? "Continue without a CV file" : "Cancel"}
        </button>
        <button className="button primary" disabled={busy}>
          {busy
            ? "Saving…"
            : created
              ? "Upload again"
              : candidate
                ? "Save changes"
                : "Add candidate"}
        </button>
      </footer>
    </form>
  );
}

function ActivityForm({
  candidate,
  timezone,
  saved,
  cancel,
  onError,
}: Shared & {
  candidate: Candidate;
  timezone: string;
  saved: () => void;
  cancel: () => void;
}) {
  const [id] = useState(() => crypto.randomUUID());
  const [now] = useState(() => companyNow(timezone));
  const [kind, setKind] = useState<ActivityKind>("screening");
  const ended = ["hired", "rejected", "withdrawn"].includes(
    candidate.stageKind,
  );
  const [result, setResult] = useState<ActivityResult>(
    ended ? "completed" : "scheduled",
  );
  const { busy, error, run } = useSave(onError);
  const results: ActivityResult[] = [
    ...(ended ? [] : (["scheduled"] as const)),
    ...outcomes(kind),
  ];
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    void run(async () => {
      await save("/recruiting/activities", "POST", {
        id,
        candidateId: candidate.id,
        kind,
        result,
        date: form.get("date"),
        time: form.get("time"),
        notes: String(form.get("notes") ?? "").trim(),
      });
      saved();
    });
  }
  return (
    <form onSubmit={submit}>
      <fieldset className="form-grid recruiting-fieldset" disabled={busy}>
        <Field label="Activity">
          <select
            value={kind}
            onChange={(event) => {
              const next = event.target.value as ActivityKind;
              setKind(next);
              if (result !== "scheduled") setResult(outcomes(next)[0]);
            }}
          >
            {Object.entries(kindLabels).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Result">
          <select
            value={result}
            onChange={(event) =>
              setResult(event.target.value as ActivityResult)
            }
          >
            {results.map((value) => (
              <option key={value} value={value}>
                {value === "scheduled"
                  ? "Schedule for later"
                  : resultLabels[value]}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Date">
          <input
            name="date"
            type="date"
            defaultValue={now.date}
            min={result === "scheduled" ? now.date : undefined}
            max={result === "scheduled" ? undefined : now.date}
            required
          />
        </Field>
        <Field label={`Time (${timezone})`}>
          <input
            name="time"
            type="time"
            defaultValue={now.time}
            key={result === "scheduled" ? "later" : "past"}
            required
          />
        </Field>
        <div className="field full">
          <Field label="Notes (optional)">
            <textarea name="notes" rows={3} maxLength={2000} />
          </Field>
        </div>
      </fieldset>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <footer className="modal-footer">
        <button
          type="button"
          className="button secondary"
          onClick={cancel}
          disabled={busy}
        >
          Cancel
        </button>
        <button className="button primary" disabled={busy}>
          {busy
            ? "Saving…"
            : result === "scheduled"
              ? "Schedule"
              : "Save activity"}
        </button>
      </footer>
    </form>
  );
}

function ActivityEditor({
  activity,
  timezone,
  saved,
  cancel,
  onError,
}: Shared & {
  activity: Activity;
  timezone: string;
  saved: () => void;
  cancel: () => void;
}) {
  const [now] = useState(() => companyNow(timezone));
  const [newId] = useState(() => crypto.randomUUID());
  const open = activity.result === "scheduled";
  const due = needsResult(activity, now);
  const [result, setResult] = useState<ActivityResult>(
    open ? (due ? outcomes(activity.kind)[0] : "rescheduled") : activity.result,
  );
  const { busy, error, run } = useSave(onError);
  const results: ActivityResult[] = open
    ? [
        ...(due ? outcomes(activity.kind) : []),
        "rescheduled",
        "cancelled",
        "scheduled",
        "void",
      ]
    : [...outcomes(activity.kind), "cancelled", "void"];
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    void run(async () => {
      if (result === "rescheduled")
        await save(`/recruiting/activities/${activity.id}/reschedule`, "POST", {
          expectedRevision: activity.revision,
          id: newId,
          date: form.get("date"),
          time: form.get("time"),
        });
      else
        await save(`/recruiting/activities/${activity.id}`, "PATCH", {
          expectedRevision: activity.revision,
          result,
          notes: String(form.get("notes") ?? "").trim(),
        });
      saved();
    });
  }
  return (
    <form className="recruiting-inline-form" onSubmit={submit}>
      <Field label="What happened?">
        <select
          value={result}
          onChange={(event) => setResult(event.target.value as ActivityResult)}
          disabled={busy}
        >
          {results.map((value) => (
            <option key={value} value={value}>
              {value === "rescheduled"
                ? "Move to another time"
                : value === "scheduled"
                  ? "Still scheduled (edit notes only)"
                  : resultLabels[value]}
            </option>
          ))}
        </select>
      </Field>
      {result === "rescheduled" ? (
        <div className="recruiting-pair">
          <Field label="New date">
            <input
              name="date"
              type="date"
              min={now.date}
              required
              disabled={busy}
            />
          </Field>
          <Field label="New time">
            <input
              name="time"
              type="time"
              defaultValue={activity.time}
              required
              disabled={busy}
            />
          </Field>
        </div>
      ) : (
        <Field
          label={result === "void" ? "Why is this a mistake?" : "Notes (optional)"}
        >
          <textarea
            name="notes"
            rows={2}
            maxLength={2000}
            minLength={result === "void" ? 5 : undefined}
            required={result === "void"}
            defaultValue={activity.notes}
            disabled={busy}
          />
        </Field>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <div className="recruiting-actions">
        <button className="button primary" disabled={busy}>
          {busy ? "Saving…" : "Save result"}
        </button>
        <button
          type="button"
          className="button secondary"
          onClick={cancel}
          disabled={busy}
        >
          Cancel
        </button>
      </div>
    </form>
  );
}

function StageMover({
  candidate,
  stages,
  saved,
  onError,
}: Shared & { candidate: Candidate; stages: Stage[]; saved: () => void }) {
  const [stageId, setStageId] = useState("");
  const { busy, error, run } = useSave(onError);
  const target = stages.find((stage) => stage.id === stageId);
  const reasonNeeded =
    target?.kind === "rejected" || target?.kind === "withdrawn";
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    void run(async () => {
      await save(`/recruiting/candidates/${candidate.id}/stage`, "PATCH", {
        expectedRevision: candidate.revision,
        stageId,
        reason: String(form.get("reason") ?? "").trim(),
      });
      setStageId("");
      saved();
    });
  }
  return (
    <form className="recruiting-inline-form" onSubmit={submit}>
      <Field label="Move to stage">
        <select
          value={stageId}
          onChange={(event) => setStageId(event.target.value)}
          disabled={busy}
          required
        >
          <option value="">Select a stage</option>
          {stages
            .filter((stage) => stage.id !== candidate.stageId)
            .map((stage) => (
              <option key={stage.id} value={stage.id}>
                {stage.name}
              </option>
            ))}
        </select>
      </Field>
      {target && (
        <>
          <Field label={reasonNeeded ? "Reason" : "Comment (optional)"}>
            <input
              name="reason"
              maxLength={500}
              minLength={reasonNeeded ? 3 : undefined}
              required={reasonNeeded}
              disabled={busy}
            />
          </Field>
          <button className="button primary" disabled={busy}>
            {busy ? "Moving…" : `Move to ${target.name}`}
          </button>
        </>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </form>
  );
}

export function CandidateModal({
  id,
  jobs,
  stages,
  timezone,
  close,
  changed,
  onError,
}: Shared & {
  id: string;
  jobs: Job[];
  stages: Stage[];
  timezone: string;
  close: () => void;
  changed: () => void;
}) {
  const [version, setVersion] = useState(0);
  const [mode, setMode] = useState<"view" | "edit" | "activity">("view");
  const [editing, setEditing] = useState("");
  const [removing, setRemoving] = useState(false);
  const [now] = useState(() => companyNow(timezone));
  const { data, loading, error } = useLoad<CandidateDetail>(
    `/recruiting/candidates/${id}`,
    version,
    onError,
  );
  const cv = useSave(onError);
  const reload = () => {
    setMode("view");
    setEditing("");
    setRemoving(false);
    setVersion((value) => value + 1);
    changed();
  };
  const stamp = (value: string) =>
    new Intl.DateTimeFormat("en", {
      timeZone: timezone,
      dateStyle: "medium",
      timeStyle: "short",
    }).format(new Date(value));
  return (
    <Modal
      title={
        mode === "edit"
          ? "Edit candidate"
          : mode === "activity"
            ? `New activity / ${data?.name ?? ""}`
            : (data?.name ?? "Candidate")
      }
      close={close}
      className="recruiting-modal"
    >
      {!data ? (
        <div className="recruiting-detail">
          <LoadState
            loading={loading}
            error={error}
            what="candidate"
            retry={() => setVersion((value) => value + 1)}
          />
        </div>
      ) : mode === "edit" ? (
        <CandidateForm
          candidate={data}
          jobs={jobs}
          saved={reload}
          cancel={() => setMode("view")}
          onError={onError}
        />
      ) : mode === "activity" ? (
        <ActivityForm
          candidate={data}
          timezone={timezone}
          saved={reload}
          cancel={() => setMode("view")}
          onError={onError}
        />
      ) : (
        <div className="recruiting-detail" aria-busy={loading}>
          <div className="recruiting-detail-top">
            <div>
              <StageBadge name={data.stageName} kind={data.stageKind} />
              <p>
                {data.jobTitle} / {data.branchName}
              </p>
              <small>
                Added by {data.addedBy} on {dateLabel(data.addedOn)}
              </small>
            </div>
            <div className="recruiting-actions">
              <button
                className="button primary"
                onClick={() => setMode("activity")}
              >
                <CalendarPlus size={16} aria-hidden="true" />
                Log or schedule
              </button>
              <button
                className="button secondary"
                onClick={() => setMode("edit")}
              >
                <Pencil size={16} aria-hidden="true" />
                Edit
              </button>
            </div>
          </div>
          <div className="recruiting-columns">
            <section>
              <h3>Details</h3>
              <dl className="recruiting-facts">
                <div>
                  <dt>Phone</dt>
                  <dd>
                    {data.phone ? (
                      <a href={`tel:${data.phone.replace(/[^+\d]/g, "")}`}>
                        {data.phone}
                      </a>
                    ) : (
                      "Not added"
                    )}
                  </dd>
                </div>
                <div>
                  <dt>Email</dt>
                  <dd>
                    {data.email ? (
                      <a href={`mailto:${data.email}`}>{data.email}</a>
                    ) : (
                      "Not added"
                    )}
                  </dd>
                </div>
                <div>
                  <dt>Source</dt>
                  <dd>{data.source || "Not added"}</dd>
                </div>
                <div>
                  <dt>Next step</dt>
                  <dd>
                    {data.nextStep || "Not set"}
                    {data.nextStepDate && ` (${dateLabel(data.nextStepDate)})`}
                  </dd>
                </div>
                <div>
                  <dt>CV</dt>
                  <dd>
                    {data.cvLink && (
                      <a
                        href={data.cvLink}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        <ExternalLink size={14} aria-hidden="true" /> Open CV
                        link
                      </a>
                    )}
                    {data.cvFile && (
                      <span className="recruiting-cv">
                        <a href={cvUrl(data.id)} download={data.cvFile.name}>
                          <Download size={14} aria-hidden="true" />{" "}
                          {data.cvFile.name}
                        </a>
                        {removing ? (
                          <span className="recruiting-actions">
                            <button
                              type="button"
                              className="button secondary"
                              disabled={cv.busy}
                              onClick={() =>
                                void cv.run(async () => {
                                  await send(
                                    `/recruiting/candidates/${data.id}/cv`,
                                    "DELETE",
                                  );
                                  reload();
                                })
                              }
                            >
                              Remove file
                            </button>
                            <button
                              type="button"
                              className="button secondary"
                              onClick={() => setRemoving(false)}
                            >
                              Keep
                            </button>
                          </span>
                        ) : (
                          <button
                            type="button"
                            className="icon-button"
                            aria-label="Remove CV file"
                            title="Remove CV file"
                            onClick={() => setRemoving(true)}
                          >
                            <Trash2 size={15} />
                          </button>
                        )}
                      </span>
                    )}
                    {!data.cvLink && !data.cvFile && (
                      <span>
                        <FileText size={14} aria-hidden="true" /> No CV. Add one
                        with Edit.
                      </span>
                    )}
                    {cv.error && (
                      <span className="error" role="alert">
                        {cv.error}
                      </span>
                    )}
                  </dd>
                </div>
              </dl>
              {data.notes && (
                <p className="recruiting-notes">{data.notes}</p>
              )}
              <StageMover
                key={data.revision}
                candidate={data}
                stages={stages}
                saved={reload}
                onError={onError}
              />
              <h3>Stage history</h3>
              <ol className="recruiting-timeline">
                {data.moves.map((move) => (
                  <li key={move.id}>
                    <strong>
                      {move.from
                        ? `${move.from} → ${move.to}`
                        : `Added in ${move.to}`}
                    </strong>
                    {move.reason && <p>{move.reason}</p>}
                    <small>
                      {move.by}, {stamp(move.at)}
                    </small>
                  </li>
                ))}
              </ol>
            </section>
            <section>
              <h3>Activities</h3>
              {!data.activities.length && (
                <p className="muted">
                  No screenings, calls or interviews yet.
                </p>
              )}
              <ol className="recruiting-timeline">
                {data.activities.map((activity) => (
                  <li key={activity.id}>
                    <div className="recruiting-activity-line">
                      <strong>{kindLabels[activity.kind]}</strong>
                      <ResultBadge
                        result={activity.result}
                        overdue={needsResult(activity, now)}
                      />
                    </div>
                    <small>
                      {dateLabel(activity.date)}, {activity.time} /{" "}
                      {activity.userName}
                    </small>
                    {activity.notes && editing !== activity.id && (
                      <p>{activity.notes}</p>
                    )}
                    {editing === activity.id ? (
                      <ActivityEditor
                        activity={activity}
                        timezone={timezone}
                        saved={reload}
                        cancel={() => setEditing("")}
                        onError={onError}
                      />
                    ) : (
                      activity.result !== "rescheduled" && (
                        <button
                          type="button"
                          className="text-button"
                          onClick={() => setEditing(activity.id)}
                        >
                          {activity.result === "scheduled"
                            ? "Record result or reschedule"
                            : "Correct"}
                        </button>
                      )
                    )}
                  </li>
                ))}
              </ol>
            </section>
          </div>
        </div>
      )}
    </Modal>
  );
}
