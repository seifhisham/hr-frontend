"use client";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { ClipboardList, Check, X, RefreshCw, ChevronLeft, ChevronRight } from "lucide-react";
import {
  api,
  apiPage,
  save,
  dateLabel,
  time,
  type DeductionPolicy,
  type EmployeeRequest,
  type Schedule,
} from "../../lib/api";
import { notifySave } from "../../lib/save-toast";
import { Badge, Field, Modal } from "./modal";

const names = {
  leave: "Normal vacation",
  holiday: "Personal holiday",
  sick: "Sick",
  unpaid: "Unpaid",
  urgent: "Urgent",
  excuse: "Excuse",
  mission: "Mission",
  "forgotten-check-out": "Forgotten check-out",
};
export { names as requestNames };
const stamp = (value: string, timezone: string) =>
  new Intl.DateTimeFormat("en", {
    timeZone: timezone,
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
const dates = (r: EmployeeRequest, timezone: string) =>
  r.proposedCheckOut
    ? stamp(r.proposedCheckOut, r.attendance?.timezone ?? timezone)
    : r.from === r.to
      ? dateLabel(r.from!)
      : `${dateLabel(r.from!)} - ${dateLabel(r.to!)}`;
const deduction = (r: EmployeeRequest) =>
  r.salaryDeductionDays != null
    ? `${r.salaryDeductionDays} salary ${r.salaryDeductionDays === 1 ? "day" : "days"}`
    : r.type === "forgotten-check-out"
      ? "Not applicable"
      : r.status === "pending"
        ? "Awaiting decision"
        : "Not recorded";

function RequestForm({ today, saved }: { today: string; saved: () => void }) {
  const [type, setType] = useState("leave");
  const sameDay = ["sick", "urgent", "mission", "excuse"].includes(type);
  const [shift, setShift] = useState<Schedule | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    let alive = true;
    Promise.all([
      api<{ employee: { scheduleId: string } }>("/auth/me"),
      api<Schedule[]>("/schedules"),
    ])
      .then(([session, rows]) => {
        if (alive)
          setShift(
            rows.find((s) => s.id === session.employee.scheduleId) ?? null,
          );
      })
      .catch((e) => {
        if (alive)
          setError(e instanceof Error ? e.message : "Unable to load shift");
      });
    return () => {
      alive = false;
    };
  }, []);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const element = event.currentTarget;
    const form = new FormData(element);
    setBusy(true);
    setError("");
    try {
      const files = form
        .getAll("attachments")
        .filter((f): f is File => f instanceof File && f.size > 0);
      if (
        files.length > 3 ||
        files.some(
          (f) =>
            f.size > 512 * 1024 ||
            !["application/pdf", "image/png", "image/jpeg"].includes(f.type),
        )
      )
        throw new Error(
          "Attach up to 3 PDF, PNG, or JPEG files, each at most 512 KB.",
        );
      const attachments = await Promise.all(
        files.map(async (file) => ({
          name: file.name,
          mimeType: file.type,
          content: await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(String(reader.result).split(",")[1]);
            reader.onerror = () =>
              reject(new Error("Unable to read attachment"));
            reader.readAsDataURL(file);
          }),
        })),
      );
      await save("/requests", "POST", {
        type,
        ...(!sameDay && { from: form.get("from"), to: form.get("to") }),
        reason: form.get("reason"),
        attachments,
        ...(type === "excuse"
          ? {
              durationMinutes: Number(form.get("durationMinutes")),
              excuseType: form.get("excuseType"),
              shiftId: shift?.id,
            }
          : {}),
      });
      element.reset();
      notifySave({ tone: "success", message: "Request submitted for HR review." });
      saved();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to submit request");
    } finally {
      setBusy(false);
    }
  }
  return (
    <form onSubmit={submit} className="personal-request-form">
      <div className="personal-request-heading">
        <span><ClipboardList size={21} aria-hidden="true" /></span>
        <div><h2>New request</h2><p>Choose a request type and provide the details for review.</p></div>
      </div>
      <p className="personal-request-policy">
        Approved and rejected requests may deduct salary days set by HR. This applies once per request.
      </p>
      <fieldset disabled={busy} className="form-grid">
        <Field label="Request type">
          <select value={type} onChange={(e) => setType(e.target.value)}>
            {["leave", "sick", "unpaid", "urgent", "excuse", "mission"].map(
              (v) => (
                <option key={v} value={v}>
                  {names[v as keyof typeof names]}
                </option>
              ),
            )}
          </select>
        </Field>
        {sameDay ? (
          <p className="personal-request-full">This request applies to today in your company’s timezone.</p>
        ) : (
          <>
            <Field label="From">
              <input name="from" type="date" defaultValue={today} required />
            </Field>
            <Field label="To">
              <input name="to" type="date" defaultValue={today} required />
            </Field>
          </>
        )}
        {type === "excuse" && (
          <>
            <p className="personal-request-allowance">
              Monthly allowance: 4 hours (240 minutes), across at most 3 Excuse
              requests. Pending and approved requests count; rejected or
              withdrawn requests release the allowance.
            </p>
            <Field label="Duration (minutes)">
              <input
                name="durationMinutes"
                type="number"
                min={1}
                max={240}
                defaultValue={15}
                required
              />
            </Field>
            <Field label="Excuse type">
              <select name="excuseType">
                <option value="leaving-early">Leaving early</option>
                <option value="arriving-late">Arriving late</option>
                <option value="during-shift">During shift</option>
              </select>
            </Field>
            <Field label="Shift">
              <select required disabled={!shift}>
                {shift ? (
                  <option value={shift.id}>
                    {shift.name}: {shift.start} - {shift.end}
                  </option>
                ) : (
                  <option value="">Loading assigned shift...</option>
                )}
              </select>
            </Field>
          </>
        )}
        <div className="personal-request-full">
        <Field label="Description">
          <textarea
            name="reason"
            required={type !== "excuse"}
            minLength={type === "excuse" ? undefined : 5}
            maxLength={type === "excuse" ? 120 : 500}
            rows={3}
          />
        </Field>
        </div>
        <div className="personal-request-full">
        <Field label="Attachments (up to 3, 512 KB each)">
          <input
            name="attachments"
            type="file"
            accept="application/pdf,image/png,image/jpeg"
            multiple
          />
        </Field>
        </div>
      </fieldset>
      {error && (
        <p className="message error" role="alert">
          {error}
        </p>
      )}
      <div className="personal-request-actions">
      <button
        className="button primary"
        disabled={busy || (type === "excuse" && !shift)}
      >
        {busy ? "Submitting..." : "Submit request"}
      </button>
      </div>
    </form>
  );
}

export function Requests({
  employeeId,
  timezone,
  revision,
  changed,
  onError,
  own = false,
  manager = false,
  today,
}: {
  employeeId: string | null;
  timezone: string;
  revision: number;
  changed: () => Promise<void>;
  onError: (error: unknown) => void;
  own?: boolean;
  manager?: boolean;
  today?: string;
}) {
  const [status, setStatus] = useState("pending");
  const [pageSize, setPageSize] = useState(50);
  const [review, setReview] = useState<EmployeeRequest | null>(null);
  const [version, setVersion] = useState(0);
  const listKey = JSON.stringify([revision, version, own, manager, status, pageSize]);
  const [pagination, setPagination] = useState<{
    key: string;
    cursors: string[];
  }>({ key: "", cursors: [] });
  const cursors = pagination.key === listKey ? pagination.cursors : [];
  const before = cursors.at(-1);
  const pageKey = JSON.stringify([listKey, before]);
  const [result, setResult] = useState<{
    key: string;
    rows: EmployeeRequest[];
    total?: number | null;
    error?: boolean;
  } | null>(null);
  const loaded = result?.key === pageKey;
  const rows = loaded ? result.rows : [];
  const total = loaded ? (result.total ?? null) : null;
  const start = cursors.length * pageSize;
  const pages = total === null ? null : Math.max(1, Math.ceil(total / pageSize));
  const hasNext =
    total === null ? rows.length >= pageSize : start + rows.length < total;
  useEffect(() => {
    let alive = true;
    const path = manager
      ? "/requests/managed"
      : own
        ? "/requests/me"
        : "/requests";
    const query = new URLSearchParams({
      limit: String(pageSize),
      ...(status ? { status } : {}),
      ...(before ? { before } : {}),
    });
    apiPage<EmployeeRequest>(`${path}?${query}`)
      .then((page) => {
        if (alive)
          setResult({ key: pageKey, rows: page.rows, total: page.total });
      })
      .catch((e) => {
        if (alive) {
          setResult({ key: pageKey, rows: [], error: true });
          onError(e);
        }
      });
    return () => {
      alive = false;
    };
  }, [pageKey, before, status, onError, own, manager, pageSize]);
  const filtered = rows;
  return (
    <section className={`section ${own ? "personal-requests-page" : ""}`}>
      {own && (
        <RequestForm today={today!} saved={() => setVersion((v) => v + 1)} />
      )}
      {own && (
        <div className="personal-request-history-heading">
          <div><h2>Request history</h2><p>Track decisions and open a request to view details or withdraw it.</p></div>
          <span className="personal-request-deductions">
            Salary deductions on this page: <strong>{rows.reduce((total, r) => total + (r.salaryDeductionDays ?? 0), 0)} days</strong>
          </span>
        </div>
      )}
      <div className="request-filters">
        <div className="request-status-group" role="group" aria-label="Request status">
          {[
            ["", "All requests"],
            ["pending", "Pending"],
            ["approved", "Approved"],
            ["rejected", "Rejected"],
            ["withdrawn", "Withdrawn"],
          ].map(([value, label]) => (
            <button
              key={value}
              type="button"
              className="request-status-button"
              aria-pressed={status === value}
              onClick={() => setStatus(value)}
            >
              {value && <span className={`request-status-dot ${value}`} aria-hidden="true" />}
              {label}
            </button>
          ))}
        </div>
        <div className="request-list-controls">
          <span className="request-result-count" role="status">
            {loaded
              ? result.error
                ? "Unable to load requests"
                : total !== null
                  ? total === 0
                    ? "0 requests"
                    : `Showing ${start + 1}–${start + rows.length} of ${total} ${total === 1 ? "request" : "requests"}`
                  : `${rows.length} ${rows.length === 1 ? "request" : "requests"} on this page`
              : "Loading requests…"}
          </span>
          <label className="request-page-size">
            Per page
            <select value={pageSize} onChange={(e) => setPageSize(Number(e.target.value))}>
              <option value={25}>25</option>
              <option value={50}>50</option>
              <option value={100}>100</option>
            </select>
          </label>
          <button
            type="button"
            className="button secondary"
            disabled={!loaded}
            onClick={() => setVersion((v) => v + 1)}
          >
            <RefreshCw size={16} aria-hidden="true" />
            Refresh
          </button>
          <nav className="request-pagination" aria-label="Request pages">
            <button
              type="button"
              className="button secondary"
              disabled={!loaded || !cursors.length}
              onClick={() => setPagination({ key: listKey, cursors: [] })}
            >
              First
            </button>
            <button
              type="button"
              className="button secondary"
              disabled={!loaded || !cursors.length}
              onClick={() => setPagination({ key: listKey, cursors: cursors.slice(0, -1) })}
            >
              <ChevronLeft size={16} aria-hidden="true" />
              Previous
            </button>
            <span className="request-page-number">
              Page {cursors.length + 1}
              {pages !== null ? ` of ${pages}` : ""}
            </span>
            <button
              type="button"
              className="button secondary"
              disabled={!loaded || !hasNext || !rows.length}
              onClick={() => setPagination({ key: listKey, cursors: [...cursors, rows[rows.length - 1].id] })}
            >
              Next
              <ChevronRight size={16} aria-hidden="true" />
            </button>
          </nav>
        </div>
      </div>
      <div className="table-wrap" aria-busy={!loaded}>
        <table>
          <thead>
            <tr>
              <th>Employee</th>
              <th>Request</th>
              <th>Dates / proposed departure</th>
              <th>Submitted</th>
              <th>Status</th>
              <th>Salary deduction</th>
              <th>Manager review</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {filtered.map((r) => (
              <tr key={r.id}>
                <td>
                  <strong>{r.employeeName}</strong>
                  <div>{r.nationalId}</div>
                </td>
                <td>{names[r.type]}</td>
                <td>{dates(r, timezone)}</td>
                <td>{stamp(r.submittedAt, timezone)}</td>
                <td>
                  <Badge value={r.status} />
                </td>
                <td>{deduction(r)}</td>
                <td>
                  {r.managerStage === "pending"
                    ? "Awaiting manager"
                    : r.managerStage === "approved" ||
                        r.managerStage === "rejected"
                      ? `Manager ${r.managerStage}`
                      : "Not required"}
                </td>
                <td>
                  <button
                    className="icon-button"
                    title="Review request"
                    aria-label={`Review request from ${r.employeeName}`}
                    onClick={() => setReview(r)}
                  >
                    <ClipboardList size={18} />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!filtered.length && (
        <div className="empty">
          <ClipboardList size={28} />
          <strong>
            {loaded
              ? result.error
                ? "Unable to load requests. Refresh to retry."
                : status ? `No ${status} requests` : "No requests yet"
              : "Loading requests"}
          </strong>
        </div>
      )}
      {review && (
        <RequestReview
          request={review}
          timezone={timezone}
          canWithdraw={!!own && review.status === "pending"}
          canManagerReview={
            manager &&
            review.managerStage === "pending" &&
            review.managerEmployeeId === employeeId
          }
          canDecide={
            !own &&
            !manager &&
            review.employeeId !== employeeId &&
            review.managerStage !== "pending" &&
            (review.managerStage === "not-required" ||
              review.managerReview?.employeeId !== employeeId)
          }
          close={() => setReview(null)}
          saved={async () => {
            setVersion((v) => v + 1);
            await changed();
          }}
        />
      )}
    </section>
  );
}

export function RequestReview({
  request,
  timezone,
  extra,
  canDecide,
  canWithdraw,
  canManagerReview,
  close,
  saved,
}: {
  request: EmployeeRequest;
  timezone: string;
  canDecide: boolean;
  canWithdraw: boolean;
  canManagerReview: boolean;
  close: () => void;
  saved: () => Promise<void>;
  /** Extra read-only fields, shown after the salary deduction. */
  extra?: ReactNode;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [shifts, setShifts] = useState<Schedule[]>([]);
  const [rule, setRule] = useState<
    DeductionPolicy["requests"][keyof DeductionPolicy["requests"]] | null
  >(null);
  useEffect(() => {
    let alive = true;
    if (canDecide && request.status === "pending")
      api<DeductionPolicy>("/deduction-policy")
        .then((policy) => {
          if (alive) setRule(policy.requests[request.type]);
        })
        // The decision itself still applies the server's rules.
        .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [canDecide, request.status, request.type]);
  useEffect(() => {
    let alive = true;
    if (request.type === "excuse")
      api<Schedule[]>("/schedules")
        .then((rows) => {
          if (alive) setShifts(rows);
        })
        .catch((e) => {
          if (alive)
            setError(e instanceof Error ? e.message : "Unable to load shift");
        });
    return () => {
      alive = false;
    };
  }, [request.type]);
  async function decide(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const button = (event.nativeEvent as SubmitEvent)
      .submitter as HTMLButtonElement;
    setBusy(true);
    setError("");
    try {
      const action = button.value;
      await save(
        `/requests/${request.id}/${action === "withdraw" || action === "reopen" ? action : canManagerReview ? "manager-review" : "decision"}`,
        "PATCH",
        {
          ...(action === "withdraw" || action === "reopen"
            ? {}
            : { status: action }),
          reason: form.get("reason"),
        },
      );
      close();
      await saved();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to save decision");
    } finally {
      setBusy(false);
    }
  }
  const canReopen =
    canDecide &&
    request.status === "approved" &&
    request.type !== "forgotten-check-out";
  const canChange = canWithdraw || canReopen;
  const shift = shifts.find((s) => s.id === request.shiftId);
  return (
    <Modal
      title={names[request.type]}
      close={() => {
        if (!busy) close();
      }}
    >
      <form onSubmit={decide}>
        <div className="form-grid">
          <Field label="Employee">
            <span>
              {request.employeeName} ({request.nationalId})
            </span>
          </Field>
          <Field label="Status">
            <Badge value={request.status} />
          </Field>
          <Field label="Manager review">
            <span>
              {request.managerStage === "pending"
                ? "Awaiting direct manager"
                : request.managerStage === "approved" ||
                    request.managerStage === "rejected"
                  ? `Manager recommended ${request.managerStage}`
                  : "Not required"}
            </span>
          </Field>
          {request.managerReview && (
            <Field
              label={
                request.managerStage === "pending"
                  ? "Previous recommendation (new review required)"
                  : "Manager recommendation"
              }
            >
              <span>
                {request.managerReview.reviewedBy},{" "}
                {stamp(request.managerReview.reviewedAt, timezone)}:{" "}
                {request.managerReview.reason}
              </span>
            </Field>
          )}
          {canManagerReview && (
            <p>
              This records your recommendation. HR gives the final decision and
              applies any salary deduction.
            </p>
          )}
          <Field label="Salary deduction">
            <span>{deduction(request)}</span>
          </Field>
          {extra}
          {canDecide && request.status === "pending" && (
            <p>
              {rule
                ? `Under the current deduction rules, approval deducts ${rule.approved} and rejection deducts ${rule.rejected} salary ${rule.rejected === 1 ? "day" : "days"}.`
                : "Approval or rejection applies the current deduction rules."}{" "}
              This applies once per request, regardless of its length.
            </p>
          )}
          {request.attendance && (
            <>
              <Field label="Workday">
                <span>{dateLabel(request.attendance.workDate)}</span>
              </Field>
              <Field label="Recorded check-in">
                <span>
                  {time(
                    request.attendance.checkIn,
                    request.attendance.timezone,
                  )}{" "}
                  ({request.attendance.timezone})
                </span>
              </Field>
            </>
          )}
          <Field
            label={
              request.proposedCheckOut
                ? "Proposed departure"
                : "Requested dates"
            }
          >
            <span>{dates(request, timezone)}</span>
          </Field>
          {request.type === "excuse" && (
            <>
              <Field label="Duration">
                <span>{request.durationMinutes} minutes</span>
              </Field>
              <Field label="Excuse type">
                <span>{request.excuseType?.replaceAll("-", " ")}</span>
              </Field>
              <Field label="Shift">
                <span>
                  {shift
                    ? `${shift.name}: ${shift.start} - ${shift.end}`
                    : request.shiftId}
                </span>
              </Field>
            </>
          )}
          <Field label="Employee description">
            <span className="request-reason">
              {request.reason || "No description"}
            </span>
          </Field>
          {!!request.attachments?.length && (
            <Field label="Attachments">
              {request.attachments.map((file, i) => (
                <a
                  key={i}
                  download={file.name}
                  href={`data:${file.mimeType};base64,${file.content}`}
                >
                  {file.name}
                </a>
              ))}
            </Field>
          )}
          {request.lastChange && (
            <Field label="Last change">
              <span>
                {request.lastChange.action === "withdraw"
                  ? "Withdrawn"
                  : "Reopened"}{" "}
                by {request.lastChange.by},{" "}
                {stamp(request.lastChange.at, timezone)}:{" "}
                {request.lastChange.reason}
              </span>
            </Field>
          )}
          {canReopen && (
            <p>
              Reopening removes the approval and its salary deduction until a
              new decision. The employee can withdraw and submit a replacement
              if the details need changing.
            </p>
          )}
          {(request.status === "pending" && (canDecide || canManagerReview)) ||
          canChange ? (
            <Field
              label={
                canChange
                  ? "Change reason"
                  : canManagerReview
                    ? "Manager review reason"
                    : "Decision reason"
              }
            >
              <textarea
                name="reason"
                required
                minLength={5}
                maxLength={500}
                rows={3}
                autoFocus
                disabled={busy}
              />
            </Field>
          ) : (
            request.decisionReason && (
              <Field label="Decision">
                <span className="request-reason">
                  {request.decisionReason}
                  <br />
                  {request.decidedBy}, {stamp(request.decidedAt!, timezone)}
                </span>
              </Field>
            )
          )}
        </div>
        {error && (
          <div className="message error" role="alert">
            {error}
          </div>
        )}
        <footer className="modal-footer">
          <button
            type="button"
            className="button secondary"
            onClick={close}
            disabled={busy}
          >
            Close
          </button>
          {canChange && (
            <button
              type="submit"
              value={canWithdraw ? "withdraw" : "reopen"}
              className="button secondary"
              disabled={busy}
            >
              {canWithdraw ? "Withdraw request" : "Reopen for correction"}
            </button>
          )}
          {request.status === "pending" && (canDecide || canManagerReview) && (
            <>
              <button
                type="submit"
                value="rejected"
                className="button secondary"
                disabled={busy}
              >
                <X size={17} />
                {canManagerReview ? "Recommend rejection" : "Reject"}
              </button>
              <button
                type="submit"
                value="approved"
                className="button primary"
                disabled={busy}
              >
                <Check size={17} />
                {canManagerReview ? "Recommend approval" : "Approve"}
              </button>
            </>
          )}
        </footer>
      </form>
    </Modal>
  );
}
