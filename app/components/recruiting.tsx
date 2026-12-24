"use client";
import { useState, type FormEvent } from "react";
import { ArrowDown, ArrowUp, Pencil, Plus, Trash2 } from "lucide-react";
import { dateLabel, save, type Branch } from "../../lib/api";
import {
  companyNow,
  jobStatusLabels,
  kindLabels,
  moveStage,
  needsResult,
  resultLabels,
  stageKindLabels,
  stageProblem,
  type Activity,
  type Candidate,
  type Job,
  type JobStatus,
  type Page,
  type Stage,
  type StageKind,
  type StageList,
} from "../../lib/recruiting";
import { Field, Modal } from "./modal";
import { Pager } from "./pager";
import { CandidateForm, CandidateModal } from "./recruiting-candidate";
import {
  LoadState,
  ResultBadge,
  StageBadge,
  errorText,
  reportAccessError,
  useLoad,
} from "./recruiting-shared";
import { RecruitingTracking } from "./recruiting-tracking";

type Shared = { onError: (error: unknown) => void };

function JobForm({
  job,
  branches,
  departments,
  saved,
  close,
  onError,
}: Shared & {
  job: Job | null;
  branches: Branch[];
  departments: string[];
  saved: () => void;
  close: () => void;
}) {
  const [id] = useState(() => job?.id ?? crypto.randomUUID());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const choices = branches.filter(
    (branch) => branch.active || branch.id === job?.branchId,
  );
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const value = (name: string) => String(form.get(name) ?? "").trim();
    const input = {
      // A disabled select is left out of the form data.
      branchId: value("branchId") || job?.branchId,
      title: value("title"),
      department: value("department"),
      description: value("description"),
      openings: Number(value("openings")),
      status: value("status"),
    };
    setBusy(true);
    setError("");
    try {
      await (job
        ? save(`/recruiting/jobs/${id}`, "PATCH", {
            expectedRevision: job.revision,
            job: input,
          })
        : save("/recruiting/jobs", "POST", { id, job: input }));
      saved();
      close();
    } catch (problem) {
      setError(errorText(problem));
      reportAccessError(problem, onError);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal title={job ? "Edit job opening" : "New job opening"} close={close}>
      <form onSubmit={submit}>
        <fieldset className="form-grid recruiting-fieldset" disabled={busy}>
          <Field label="Job title">
            <input
              name="title"
              defaultValue={job?.title}
              maxLength={120}
              required
            />
          </Field>
          <Field
            label={
              job?.candidates ? "Branch (fixed once it has candidates)" : "Branch"
            }
          >
            <select
              name="branchId"
              defaultValue={
                job?.branchId ?? (choices.length === 1 ? choices[0].id : "")
              }
              disabled={!!job?.candidates}
              required
            >
              <option value="">Select a branch</option>
              {choices.map((branch) => (
                <option key={branch.id} value={branch.id}>
                  {branch.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Department (optional)">
            <select name="department" defaultValue={job?.department ?? ""}>
              <option value="">No department</option>
              {[
                ...new Set([
                  ...departments,
                  ...(job?.department ? [job.department] : []),
                ]),
              ].map((name) => (
                <option key={name}>{name}</option>
              ))}
            </select>
          </Field>
          <Field label="People needed">
            <input
              name="openings"
              type="number"
              min={1}
              max={1000}
              step={1}
              defaultValue={job?.openings ?? 1}
              required
            />
          </Field>
          <Field label="Status">
            <select name="status" defaultValue={job?.status ?? "open"}>
              {Object.entries(jobStatusLabels).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </Field>
          <div className="field full">
            <Field label="Description (optional)">
              <textarea
                name="description"
                rows={4}
                defaultValue={job?.description}
                maxLength={4000}
              />
            </Field>
          </div>
        </fieldset>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <footer className="modal-footer">
          <button type="button" className="button secondary" onClick={close}>
            Cancel
          </button>
          <button className="button primary" disabled={busy}>
            {busy ? "Saving…" : "Save job opening"}
          </button>
        </footer>
      </form>
    </Modal>
  );
}

const jobTones: Record<JobStatus, string> = {
  open: "good",
  "on-hold": "warn",
  closed: "",
};

function Jobs({
  jobs,
  edit,
  showCandidates,
}: {
  jobs: Job[];
  edit: (job: Job | "new") => void;
  showCandidates: (job: Job) => void;
}) {
  return (
    <>
      <div className="sales-section-heading">
        <div>
          <h3>Job openings</h3>
          <p>Candidates are added to a job opening and follow its branch.</p>
        </div>
        <button className="button primary" onClick={() => edit("new")}>
          <Plus size={16} aria-hidden="true" />
          New job opening
        </button>
      </div>
      {jobs.length ? (
        <div className="table-wrap recruiting-table">
          <table>
            <thead>
              <tr>
                <th>Job</th>
                <th>Branch</th>
                <th>Status</th>
                <th>People needed</th>
                <th>Candidates</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {jobs.map((job) => (
                <tr key={job.id}>
                  <td>
                    <strong>{job.title}</strong>
                    <small>{job.department || "No department"}</small>
                  </td>
                  <td data-label="Branch">{job.branchName}</td>
                  <td data-label="Status">
                    <span className={`recruiting-badge ${jobTones[job.status]}`}>
                      {jobStatusLabels[job.status]}
                    </span>
                  </td>
                  <td data-label="People needed">{job.openings}</td>
                  <td data-label="Candidates">
                    {job.candidates ? (
                      <button
                        className="recruiting-count"
                        aria-label={`Show ${job.candidates} candidates for ${job.title}`}
                        onClick={() => showCandidates(job)}
                      >
                        {job.candidates}
                      </button>
                    ) : (
                      <span className="recruiting-zero">0</span>
                    )}
                  </td>
                  <td>
                    <button
                      className="button secondary"
                      aria-label={`Edit ${job.title}`}
                      onClick={() => edit(job)}
                    >
                      <Pencil size={15} aria-hidden="true" />
                      Edit
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="empty">
          No job openings yet. Create one to start adding candidates.
        </p>
      )}
    </>
  );
}

function Candidates({
  jobs,
  stages,
  jobId,
  setJobId,
  version,
  add,
  open,
  onError,
}: Shared & {
  jobs: Job[];
  stages: Stage[];
  jobId: string;
  setJobId: (id: string) => void;
  version: string;
  add: () => void;
  open: (id: string) => void;
}) {
  const [stageId, setStageId] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [attempt, setAttempt] = useState(0);
  const params = new URLSearchParams({
    limit: String(pageSize),
    offset: String((page - 1) * pageSize),
    ...(jobId ? { jobId } : {}),
    ...(stageId ? { stageId } : {}),
    ...(search ? { search } : {}),
  });
  const { data, loading, error } = useLoad<Page<Candidate>>(
    `/recruiting/candidates?${params}`,
    `${version}/${attempt}`,
    onError,
  );
  const canAdd = jobs.some((job) => job.status !== "closed");
  return (
    <>
      <div className="sales-filter-panel">
        <form
          className="report-controls recruiting-filters"
          onSubmit={(event) => {
            event.preventDefault();
            setSearch(
              String(
                new FormData(event.currentTarget).get("search") ?? "",
              ).trim(),
            );
            setPage(1);
          }}
        >
          <Field label="Search">
            <input
              name="search"
              type="search"
              placeholder="Name, phone or email"
              maxLength={120}
              onChange={(event) => {
                if (!event.target.value) {
                  setSearch("");
                  setPage(1);
                }
              }}
            />
          </Field>
          <Field label="Job opening">
            <select
              value={jobId}
              onChange={(event) => {
                setJobId(event.target.value);
                setPage(1);
              }}
            >
              <option value="">All job openings</option>
              {jobs.map((job) => (
                <option key={job.id} value={job.id}>
                  {job.title} / {job.branchName}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Stage">
            <select
              value={stageId}
              onChange={(event) => {
                setStageId(event.target.value);
                setPage(1);
              }}
            >
              <option value="">All stages</option>
              {stages.map((stage) => (
                <option key={stage.id} value={stage.id}>
                  {stage.name}
                </option>
              ))}
            </select>
          </Field>
          <button className="button secondary">Search</button>
          <button
            type="button"
            className="button primary"
            onClick={add}
            disabled={!canAdd}
          >
            <Plus size={16} aria-hidden="true" />
            Add candidate
          </button>
        </form>
        {!canAdd && (
          <p className="sales-filter-note">
            Create a job opening first, then add candidates to it.
          </p>
        )}
      </div>
      {!data ? (
        <LoadState
          loading={loading}
          error={error}
          what="candidates"
          retry={() => setAttempt((value) => value + 1)}
        />
      ) : data.total && !data.rows.length ? (
        <div className="empty">
          <p>This page no longer has candidates.</p>
          <button className="button secondary" onClick={() => setPage(1)}>
            Go to the first page
          </button>
        </div>
      ) : data.rows.length ? (
        <div aria-busy={loading} className={loading ? "recruiting-stale" : ""}>
          <div className="table-wrap recruiting-table">
            <table>
              <thead>
                <tr>
                  <th>Candidate</th>
                  <th>Stage</th>
                  <th>Job opening</th>
                  <th>Next step</th>
                  <th>Added</th>
                </tr>
              </thead>
              <tbody>
                {data.rows.map((row) => (
                  <tr key={row.id}>
                    <td>
                      <button
                        className="text-button"
                        onClick={() => open(row.id)}
                      >
                        {row.name}
                      </button>
                      <small>
                        {row.phone || row.email || "No contact details"}
                      </small>
                    </td>
                    <td data-label="Stage">
                      <StageBadge name={row.stageName} kind={row.stageKind} />
                    </td>
                    <td data-label="Job opening">
                      {row.jobTitle}
                      <small>{row.branchName}</small>
                    </td>
                    <td data-label="Next step">
                      {row.nextStep || "Not set"}
                      {row.nextStepDate && (
                        <small>{dateLabel(row.nextStepDate)}</small>
                      )}
                    </td>
                    <td data-label="Added">
                      {dateLabel(row.addedOn)}
                      <small>{row.addedBy}</small>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pager
            label="Candidate pages"
            noun={["candidate", "candidates"]}
            page={page}
            pages={Math.max(1, Math.ceil(data.total / pageSize))}
            start={(page - 1) * pageSize}
            shown={data.rows.length}
            total={data.total}
            pageSize={pageSize}
            onPage={setPage}
            onPageSize={(size) => {
              setPageSize(size);
              setPage(1);
            }}
          />
        </div>
      ) : (
        <p className="empty">
          {jobId || stageId || search
            ? "No candidates match these filters."
            : "No candidates yet."}
        </p>
      )}
    </>
  );
}

function Appointments({
  timezone,
  version,
  open,
  onError,
}: Shared & {
  timezone: string;
  version: string;
  open: (id: string) => void;
}) {
  const [result, setResult] = useState("scheduled");
  const [kind, setKind] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [attempt, setAttempt] = useState(0);
  const [now] = useState(() => companyNow(timezone));
  const params = new URLSearchParams({
    limit: String(pageSize),
    offset: String((page - 1) * pageSize),
    ...(result ? { result } : {}),
    ...(kind ? { kind } : {}),
  });
  const { data, loading, error } = useLoad<Page<Activity>>(
    `/recruiting/activities?${params}`,
    `${version}/${attempt}`,
    onError,
  );
  return (
    <>
      <div className="sales-filter-panel">
        <div className="report-controls recruiting-filters">
          <Field label="Show">
            <select
              value={result}
              onChange={(event) => {
                setResult(event.target.value);
                setPage(1);
              }}
            >
              <option value="scheduled">Scheduled, awaiting a result</option>
              <option value="">All activities</option>
              {Object.entries(resultLabels)
                .filter(([value]) => value !== "scheduled")
                .map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
            </select>
          </Field>
          <Field label="Activity">
            <select
              value={kind}
              onChange={(event) => {
                setKind(event.target.value);
                setPage(1);
              }}
            >
              <option value="">Screenings, calls and interviews</option>
              {Object.entries(kindLabels).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </Field>
        </div>
      </div>
      {!data ? (
        <LoadState
          loading={loading}
          error={error}
          what="activities"
          retry={() => setAttempt((value) => value + 1)}
        />
      ) : data.rows.length ? (
        <div aria-busy={loading} className={loading ? "recruiting-stale" : ""}>
          <div className="table-wrap recruiting-table">
            <table>
              <thead>
                <tr>
                  <th>Candidate</th>
                  <th>When</th>
                  <th>Activity</th>
                  <th>Result</th>
                  <th>Recorded by</th>
                </tr>
              </thead>
              <tbody>
                {data.rows.map((row) => (
                  <tr key={row.id}>
                    <td>
                      <button
                        className="text-button"
                        onClick={() => open(row.candidateId)}
                      >
                        {row.candidateName}
                      </button>
                      <small>
                        {row.jobTitle} / {row.branchName}
                      </small>
                    </td>
                    <td data-label="When">
                      {dateLabel(row.date)}, {row.time}
                    </td>
                    <td data-label="Activity">
                      {kindLabels[row.kind]}
                      {row.notes && <small>{row.notes}</small>}
                    </td>
                    <td data-label="Result">
                      <ResultBadge
                        result={row.result}
                        overdue={needsResult(row, now)}
                      />
                    </td>
                    <td data-label="Recorded by">{row.userName}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pager
            label="Activity pages"
            noun={["activity", "activities"]}
            page={page}
            pages={Math.max(1, Math.ceil(data.total / pageSize))}
            start={(page - 1) * pageSize}
            shown={data.rows.length}
            total={data.total}
            pageSize={pageSize}
            onPage={setPage}
            onPageSize={(size) => {
              setPageSize(size);
              setPage(1);
            }}
          />
        </div>
      ) : (
        <p className="empty">
          {result === "scheduled"
            ? "Nothing is waiting for a result. Open a candidate to schedule a screening, call or interview."
            : "No activities match these filters."}
        </p>
      )}
    </>
  );
}

function Stages({
  list,
  saved,
  onError,
}: Shared & { list: StageList; saved: () => void }) {
  const [stages, setStages] = useState(list.stages);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const change = (index: number, fields: Partial<Stage>) =>
    setStages(
      stages.map((stage, position) =>
        position === index ? { ...stage, ...fields } : stage,
      ),
    );
  const changed = JSON.stringify(stages) !== JSON.stringify(list.stages);
  async function submit(event: FormEvent) {
    event.preventDefault();
    const problem = stageProblem(stages);
    setError(problem);
    if (problem) return;
    setBusy(true);
    try {
      await save("/recruiting/stages", "PUT", {
        expectedRevision: list.revision,
        stages: stages.map((stage) => ({ ...stage, name: stage.name.trim() })),
      });
      saved();
    } catch (problem) {
      setError(errorText(problem));
      reportAccessError(problem, onError);
    } finally {
      setBusy(false);
    }
  }
  return (
    <form className="sales-filter-panel" onSubmit={submit}>
      <div className="sales-section-heading recruiting-first-heading">
        <div>
          <h3>Hiring stages</h3>
          <p>
            New candidates start in the first stage. The type decides what a
            stage counts as in tracking, whatever you name it. A stage that
            still has candidates cannot be removed or change type.
          </p>
        </div>
      </div>
      <ol className="recruiting-stages">
        {stages.map((stage, index) => (
          <li key={stage.id}>
            <Field label={`Stage ${index + 1}`}>
              <input
                value={stage.name}
                maxLength={60}
                required
                disabled={busy}
                onChange={(event) =>
                  change(index, { name: event.target.value })
                }
              />
            </Field>
            <Field label="Type">
              <select
                value={stage.kind}
                disabled={busy}
                onChange={(event) =>
                  change(index, { kind: event.target.value as StageKind })
                }
              >
                {Object.entries(stageKindLabels).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </Field>
            <div className="recruiting-stage-actions">
              <button
                type="button"
                className="icon-button"
                aria-label={`Move ${stage.name || `stage ${index + 1}`} up`}
                disabled={busy || index === 0}
                onClick={() => setStages(moveStage(stages, index, -1))}
              >
                <ArrowUp size={17} />
              </button>
              <button
                type="button"
                className="icon-button"
                aria-label={`Move ${stage.name || `stage ${index + 1}`} down`}
                disabled={busy || index === stages.length - 1}
                onClick={() => setStages(moveStage(stages, index, 1))}
              >
                <ArrowDown size={17} />
              </button>
              <button
                type="button"
                className="icon-button"
                aria-label={`Remove ${stage.name || `stage ${index + 1}`}`}
                disabled={busy || stages.length <= 2}
                onClick={() =>
                  setStages(stages.filter((item) => item.id !== stage.id))
                }
              >
                <Trash2 size={17} />
              </button>
            </div>
          </li>
        ))}
      </ol>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <div className="recruiting-actions">
        <button
          type="button"
          className="button secondary"
          disabled={busy || stages.length >= 20}
          onClick={() =>
            setStages([
              ...stages,
              { id: crypto.randomUUID(), name: "", kind: "open" },
            ])
          }
        >
          <Plus size={16} aria-hidden="true" />
          Add stage
        </button>
        <button className="button primary" disabled={busy || !changed}>
          {busy ? "Saving…" : "Save stages"}
        </button>
      </div>
    </form>
  );
}

type Tab = "tracking" | "candidates" | "appointments" | "jobs" | "stages";
const tabs: { id: Tab; label: string; admin?: boolean }[] = [
  { id: "tracking", label: "Tracking", admin: true },
  { id: "candidates", label: "Candidates" },
  { id: "appointments", label: "Appointments" },
  { id: "jobs", label: "Job openings" },
  { id: "stages", label: "Stages", admin: true },
];

export function Recruiting({
  admin,
  today,
  timezone,
  branches,
  departments,
  revision,
  onError,
}: Shared & {
  admin: boolean;
  today: string;
  timezone: string;
  branches: Branch[];
  departments: string[];
  revision: number;
}) {
  const [tab, setTab] = useState<Tab>(admin ? "tracking" : "candidates");
  const [local, setLocal] = useState(0);
  const [jobId, setJobId] = useState("");
  const [jobEditor, setJobEditor] = useState<Job | "new" | null>(null);
  const [adding, setAdding] = useState(false);
  const [candidateId, setCandidateId] = useState("");
  const refresh = () => setLocal((value) => value + 1);
  const version = `${revision}/${local}`;
  const jobs = useLoad<Job[]>("/recruiting/jobs", version, onError);
  const stages = useLoad<StageList>("/recruiting/stages", version, onError);
  const ready = jobs.data && stages.data;
  return (
    <section className="section recruiting-page">
      <nav className="recruiting-tabs" aria-label="Recruiting sections">
        {tabs
          .filter((item) => admin || !item.admin)
          .map((item) => (
            <button
              key={item.id}
              className="request-status-button"
              aria-pressed={tab === item.id}
              onClick={() => setTab(item.id)}
            >
              {item.label}
            </button>
          ))}
      </nav>
      {!ready ? (
        <LoadState
          loading={jobs.loading || stages.loading}
          error={jobs.error || stages.error}
          what="recruiting"
          retry={refresh}
        />
      ) : (
        <>
          {tab === "tracking" && admin && (
            <RecruitingTracking
              today={today}
              branches={branches}
              jobs={jobs.data!}
              version={version}
              hidden={!!candidateId}
              openCandidate={setCandidateId}
              onError={onError}
            />
          )}
          {tab === "candidates" && (
            <Candidates
              jobs={jobs.data!}
              stages={stages.data!.stages}
              jobId={jobId}
              setJobId={setJobId}
              version={version}
              add={() => setAdding(true)}
              open={setCandidateId}
              onError={onError}
            />
          )}
          {tab === "appointments" && (
            <Appointments
              timezone={timezone}
              version={version}
              open={setCandidateId}
              onError={onError}
            />
          )}
          {tab === "jobs" && (
            <Jobs
              jobs={jobs.data!}
              edit={setJobEditor}
              showCandidates={(job) => {
                setJobId(job.id);
                setTab("candidates");
              }}
            />
          )}
          {tab === "stages" && admin && (
            <Stages
              key={stages.data!.revision}
              list={stages.data!}
              saved={refresh}
              onError={onError}
            />
          )}
          {jobEditor && (
            <JobForm
              job={jobEditor === "new" ? null : jobEditor}
              branches={branches}
              departments={departments}
              saved={refresh}
              close={() => setJobEditor(null)}
              onError={onError}
            />
          )}
          {adding && (
            <Modal title="Add candidate" close={() => setAdding(false)}>
              <CandidateForm
                candidate={null}
                jobs={jobs.data!}
                saved={(id) => {
                  setAdding(false);
                  refresh();
                  setCandidateId(id);
                }}
                cancel={() => setAdding(false)}
                onError={onError}
              />
            </Modal>
          )}
          {candidateId && (
            <CandidateModal
              key={candidateId}
              id={candidateId}
              jobs={jobs.data!}
              stages={stages.data!.stages}
              timezone={timezone}
              changed={refresh}
              close={() => setCandidateId("")}
              onError={onError}
            />
          )}
        </>
      )}
    </section>
  );
}
