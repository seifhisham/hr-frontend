"use client";
import { useEffect, useState } from "react";
import { api, dateLabel, type Branch } from "../../lib/api";
import {
  kindLabels,
  metricLabels,
  periodRange,
  periods,
  type ActivityKind,
  type ActivityResult,
  type Job,
  type Metric,
  type Page,
  type Period,
  type RecruitingReport,
  type TrackedRecord,
} from "../../lib/recruiting";
import { Field, Modal } from "./modal";
import { Pager } from "./pager";
import {
  LoadState,
  ResultBadge,
  reportAccessError,
  useLoad,
} from "./recruiting-shared";

const activityMetrics: Metric[] = [
  "screenings",
  "calls",
  "interviews",
  "noShows",
  "cancelled",
  "rescheduled",
  "scheduled",
];
const outcomeMetrics: Metric[] = [
  "candidatesAdded",
  "offers",
  "hires",
  "rejected",
  "withdrawn",
];
const callMetrics: Metric[] = [
  "callsAnswered",
  "callsNoAnswer",
  "callsCallBack",
];
const columns = [...activityMetrics, ...outcomeMetrics];

type Selection = { metric: Metric; userId?: string; name?: string };

function Records({
  selection,
  query,
  range,
  openCandidate,
  close,
  onError,
}: {
  selection: Selection;
  query: string;
  range: string;
  openCandidate: (id: string) => void;
  close: () => void;
  onError: (error: unknown) => void;
}) {
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [version, setVersion] = useState(0);
  const params = new URLSearchParams(query);
  params.set("metric", selection.metric);
  if (selection.userId) params.set("userId", selection.userId);
  params.set("limit", String(pageSize));
  params.set("offset", String((page - 1) * pageSize));
  const { data, loading, error } = useLoad<Page<TrackedRecord>>(
    `/recruiting/report/records?${params}`,
    version,
    onError,
  );
  return (
    <Modal
      title={`${callMetrics.includes(selection.metric) ? "Calls: " : ""}${metricLabels[selection.metric]}${selection.name ? ` / ${selection.name}` : ""}`}
      close={close}
      className="recruiting-modal"
    >
      <div className="recruiting-detail" aria-busy={loading}>
        <p className="muted">{range}</p>
        {!data ? (
          <LoadState
            loading={loading}
            error={error}
            what="records"
            retry={() => setVersion((value) => value + 1)}
          />
        ) : (
          <>
            <ol className="recruiting-timeline">
              {data.rows.map((row) => (
                <li key={`${row.source}-${row.id}`}>
                  <div className="recruiting-activity-line">
                    <button
                      type="button"
                      className="text-button"
                      onClick={() => openCandidate(row.candidateId)}
                    >
                      {row.candidateName}
                    </button>
                    {row.source === "activity" && (
                      <ResultBadge result={row.result as ActivityResult} />
                    )}
                  </div>
                  <small>
                    {dateLabel(row.date)} / {row.userName} / {row.jobTitle},{" "}
                    {row.branchName}
                    {row.source === "activity" &&
                      ` / ${kindLabels[row.kind as ActivityKind]}`}
                  </small>
                  {row.detail && <p>{row.detail}</p>}
                </li>
              ))}
            </ol>
            <Pager
              label="Record pages"
              noun={["record", "records"]}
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
          </>
        )}
      </div>
    </Modal>
  );
}

function Count({
  value,
  label,
  open,
}: {
  value: number;
  label: string;
  open: () => void;
}) {
  return value ? (
    <button
      type="button"
      className="recruiting-count"
      aria-label={`${label}: ${value}. Show records`}
      onClick={open}
    >
      {value}
    </button>
  ) : (
    <span className="recruiting-zero">0</span>
  );
}

export function RecruitingTracking({
  today,
  branches,
  jobs,
  version,
  hidden,
  openCandidate,
  onError,
}: {
  today: string;
  branches: Branch[];
  jobs: Job[];
  version: string;
  /** True while a candidate opened from the records is shown on top. */
  hidden: boolean;
  openCandidate: (id: string) => void;
  onError: (error: unknown) => void;
}) {
  const [range, setRange] = useState(() => periodRange("month", today));
  const [userId, setUserId] = useState("");
  const [branchId, setBranchId] = useState("");
  const [jobId, setJobId] = useState("");
  const [people, setPeople] = useState<{ id: string; name: string }[]>([]);
  const [selection, setSelection] = useState<Selection | null>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let alive = true;
    api<{ id: string; name: string }[]>("/hr-accounts")
      .then((rows) => {
        if (alive) setPeople(rows);
      })
      .catch((error) => reportAccessError(error, onError));
    return () => {
      alive = false;
    };
  }, [onError]);
  const valid = !!range.from && !!range.to && range.from <= range.to;
  const query = new URLSearchParams({
    ...range,
    ...(userId ? { userId } : {}),
    ...(branchId ? { branchId } : {}),
    ...(jobId ? { jobId } : {}),
  }).toString();
  const { data, loading, error } = useLoad<RecruitingReport>(
    valid ? `/recruiting/report?${query}` : null,
    `${version}/${attempt}`,
    onError,
  );
  const chosen = (Object.keys(periods) as Period[]).find((period) => {
    const option = periodRange(period, today);
    return option.from === range.from && option.to === range.to;
  });
  const rangeText = valid
    ? range.from === range.to
      ? dateLabel(range.from)
      : `${dateLabel(range.from)} to ${dateLabel(range.to)}`
    : "";
  const tile = (metric: Metric) => (
    <div className="recruiting-tile" key={metric}>
      <span>{metricLabels[metric]}</span>
      <Count
        value={data!.totals[metric]}
        label={metricLabels[metric]}
        open={() => setSelection({ metric })}
      />
    </div>
  );
  return (
    <>
      <div className="sales-filter-panel">
        <div
          className="recruiting-tabs"
          role="group"
          aria-label="Reporting period"
        >
          {(Object.keys(periods) as Period[]).map((period) => (
            <button
              type="button"
              key={period}
              className="request-status-button"
              aria-pressed={chosen === period}
              onClick={() => setRange(periodRange(period, today))}
            >
              {periods[period]}
            </button>
          ))}
        </div>
        <div className="report-controls">
          <Field label="From">
            <input
              type="date"
              value={range.from}
              onChange={(event) =>
                setRange({ ...range, from: event.target.value })
              }
            />
          </Field>
          <Field label="To">
            <input
              type="date"
              value={range.to}
              onChange={(event) =>
                setRange({ ...range, to: event.target.value })
              }
            />
          </Field>
          <Field label="HR user">
            <select
              value={userId}
              onChange={(event) => setUserId(event.target.value)}
            >
              <option value="">All HR users</option>
              {people.map((person) => (
                <option key={person.id} value={person.id}>
                  {person.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Branch">
            <select
              value={branchId}
              onChange={(event) => {
                setBranchId(event.target.value);
                setJobId("");
              }}
            >
              <option value="">All branches</option>
              {branches.map((branch) => (
                <option key={branch.id} value={branch.id}>
                  {branch.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Job opening">
            <select
              value={jobId}
              onChange={(event) => setJobId(event.target.value)}
            >
              <option value="">All job openings</option>
              {jobs
                .filter((job) => !branchId || job.branchId === branchId)
                .map((job) => (
                  <option key={job.id} value={job.id}>
                    {job.title} / {job.branchName}
                  </option>
                ))}
            </select>
          </Field>
        </div>
      </div>
      {!valid ? (
        <p className="error" role="alert">
          Choose a start date that is not after the end date.
        </p>
      ) : !data ? (
        <LoadState
          loading={loading}
          error={error}
          what="recruiting activity"
          retry={() => setAttempt((value) => value + 1)}
        />
      ) : (
        <div aria-busy={loading} className={loading ? "recruiting-stale" : ""}>
          <div className="sales-section-heading">
            <div>
              <h3>Totals</h3>
              <p>{rangeText}. Select a number to see the records behind it.</p>
            </div>
          </div>
          <div className="recruiting-tiles">{columns.map(tile)}</div>
          <div className="recruiting-split">
            <strong>Call results</strong>
            {callMetrics.map((item) => (
              <span key={item}>
                {metricLabels[item]}
                <Count
                  value={data.totals[item]}
                  label={`Calls, ${metricLabels[item]}`}
                  open={() => setSelection({ metric: item })}
                />
              </span>
            ))}
          </div>
          <div className="sales-section-heading">
            <div>
              <h3>By HR user</h3>
              <p>
                Activities count for the person who logged or booked them. Stage
                changes count for the person who made them, unless they were
                undone.
              </p>
            </div>
          </div>
          {data.users.length ? (
            <div className="table-wrap recruiting-table recruiting-report">
              <table>
                <thead>
                  <tr>
                    <th>HR user</th>
                    {columns.map((metric) => (
                      <th key={metric}>{metricLabels[metric]}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {data.users.map((row) => (
                    <tr key={row.userId}>
                      <td>
                        <strong>{row.name}</strong>
                      </td>
                      {columns.map((metric) => (
                        <td key={metric} data-label={metricLabels[metric]}>
                          <Count
                            value={row.counts[metric]}
                            label={`${row.name}, ${metricLabels[metric]}`}
                            open={() =>
                              setSelection({
                                metric,
                                userId: row.userId,
                                name: row.name,
                              })
                            }
                          />
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="empty">No HR users or recruiting work to show.</p>
          )}
        </div>
      )}
      {selection && !hidden && (
        <Records
          selection={selection}
          query={query}
          range={rangeText}
          openCandidate={openCandidate}
          close={() => setSelection(null)}
          onError={onError}
        />
      )}
    </>
  );
}
