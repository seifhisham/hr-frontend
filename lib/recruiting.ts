import { ApiError } from "./api";
import { notifySave } from "./save-toast";

export type StageKind = "open" | "offer" | "hired" | "rejected" | "withdrawn";
export type Stage = { id: string; name: string; kind: StageKind };
export type StageList = { revision: number; stages: Stage[] };
export type JobStatus = "open" | "on-hold" | "closed";
export type Job = {
  id: string;
  branchId: string;
  branchName: string;
  title: string;
  department: string;
  description: string;
  openings: number;
  status: JobStatus;
  candidates: number;
  revision: number;
};
export type Candidate = {
  id: string;
  jobId: string;
  jobTitle: string;
  branchId: string;
  branchName: string;
  name: string;
  email: string;
  phone: string;
  source: string;
  notes: string;
  cvLink: string;
  cvFile: { name: string; size: number; uploadedAt: string } | null;
  nextStep: string;
  nextStepDate: string | null;
  stageId: string;
  stageName: string;
  stageKind: StageKind;
  addedBy: string;
  addedOn: string;
  revision: number;
};
export type ActivityKind = "screening" | "call" | "interview";
export type ActivityResult =
  | "scheduled"
  | "completed"
  | "answered"
  | "no-answer"
  | "call-back"
  | "no-show"
  | "cancelled"
  | "rescheduled"
  | "void";
export type Activity = {
  id: string;
  candidateId: string;
  candidateName: string;
  jobTitle: string;
  branchName: string;
  kind: ActivityKind;
  result: ActivityResult;
  date: string;
  time: string;
  notes: string;
  rescheduledFrom: string | null;
  userName: string;
  revision: number;
};
export type CandidateDetail = Candidate & {
  activities: Activity[];
  moves: {
    id: string;
    from: string | null;
    to: string;
    kind: StageKind;
    reason: string;
    by: string;
    at: string;
  }[];
};
export type Page<T> = { total: number; rows: T[] };

export const metricLabels = {
  screenings: "Screenings",
  calls: "Calls",
  callsAnswered: "Answered",
  callsNoAnswer: "No answer",
  callsCallBack: "Call back later",
  interviews: "Interviews",
  noShows: "No-shows",
  cancelled: "Cancelled",
  rescheduled: "Rescheduled",
  scheduled: "Awaiting result",
  candidatesAdded: "Candidates added",
  offers: "Offers",
  hires: "Hires",
  rejected: "Rejected",
  withdrawn: "Withdrawn",
} as const;
export type Metric = keyof typeof metricLabels;
export type RecruitingReport = {
  totals: Record<Metric, number>;
  users: { userId: string; name: string; counts: Record<Metric, number> }[];
};
export type TrackedRecord = {
  id: string;
  source: "candidate" | "activity" | "move";
  kind: string;
  result: string;
  detail: string;
  date: string;
  candidateId: string;
  candidateName: string;
  jobTitle: string;
  branchName: string;
  userName: string;
};

export const stageKindLabels: Record<StageKind, string> = {
  open: "In progress",
  offer: "Offer",
  hired: "Hired",
  rejected: "Rejected",
  withdrawn: "Withdrawn",
};
export const jobStatusLabels: Record<JobStatus, string> = {
  open: "Open",
  "on-hold": "On hold",
  closed: "Closed",
};
export const kindLabels: Record<ActivityKind, string> = {
  screening: "Screening",
  call: "Call",
  interview: "Interview",
};
export const resultLabels: Record<ActivityResult, string> = {
  scheduled: "Scheduled",
  completed: "Completed",
  answered: "Answered",
  "no-answer": "No answer",
  "call-back": "Call back later",
  "no-show": "No-show",
  cancelled: "Cancelled",
  rescheduled: "Rescheduled",
  void: "Recorded by mistake",
};

/** Results that record something that has already taken place. */
export const outcomes = (kind: ActivityKind): ActivityResult[] =>
  kind === "call"
    ? ["answered", "no-answer", "call-back"]
    : ["completed", "no-show"];

/** The company's wall clock, whatever time zone the browser is in. */
export function companyNow(timezone: string, now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);
  const part = (type: string) =>
    parts.find((item) => item.type === type)!.value;
  return {
    date: `${part("year")}-${part("month")}-${part("day")}`,
    time: `${part("hour")}:${part("minute")}`,
  };
}

export function needsResult(
  activity: Pick<Activity, "result" | "date" | "time">,
  now: { date: string; time: string },
) {
  return (
    activity.result === "scheduled" &&
    `${activity.date} ${activity.time}` <= `${now.date} ${now.time}`
  );
}

export const periods = {
  today: "Today",
  week: "Last 7 days",
  month: "This month",
  "last-month": "Last month",
} as const;
export type Period = keyof typeof periods;
export function periodRange(period: Period, today: string) {
  const shift = (days: number) =>
    new Date(Date.parse(`${today}T00:00:00Z`) + days * 86400000)
      .toISOString()
      .slice(0, 10);
  if (period === "today") return { from: today, to: today };
  if (period === "week") return { from: shift(-6), to: today };
  // Whole months, so appointments booked for later this month are included.
  const [year, month] = today.split("-").map(Number);
  const first = period === "month" ? month - 1 : month - 2;
  const day = (date: Date) => date.toISOString().slice(0, 10);
  return {
    from: day(new Date(Date.UTC(year, first, 1))),
    to: day(new Date(Date.UTC(year, first + 1, 0))),
  };
}

/** Reorders a stage; out-of-range moves leave the list unchanged. */
export function moveStage(stages: Stage[], index: number, by: -1 | 1) {
  const target = index + by;
  if (target < 0 || target >= stages.length) return stages;
  const next = [...stages];
  [next[index], next[target]] = [next[target], next[index]];
  return next;
}

export function stageProblem(stages: Stage[]) {
  const names = stages.map((stage) => stage.name.trim().toLowerCase());
  if (names.some((name) => !name)) return "Give every stage a name.";
  if (new Set(names).size !== names.length)
    return "Each stage needs a different name.";
  if (stages[0]?.kind !== "open")
    return "The first stage must be an in-progress stage. New candidates start there.";
  if (!stages.some((stage) => stage.kind === "hired"))
    return "Keep at least one stage with the type Hired.";
  return "";
}

const MAX_CV_BYTES = 5 * 1024 * 1024;
export function cvProblem(file: { name: string; size: number }) {
  if (!/\.(pdf|docx?)$/i.test(file.name))
    return "Choose a PDF or Word file for the CV.";
  if (file.size > MAX_CV_BYTES) return "The CV must be no larger than 5 MB.";
  return "";
}
export const cvUrl = (candidateId: string) =>
  `/api/recruiting/candidates/${candidateId}/cv`;

export async function uploadCv(
  candidateId: string,
  file: File,
): Promise<Candidate> {
  notifySave(null);
  try {
    const body = new FormData();
    body.set("cv", file);
    const response = await fetch(cvUrl(candidateId), {
      method: "PUT",
      body,
      credentials: "same-origin",
      cache: "no-store",
    });
    const data = await response.json().catch(() => null);
    if (!response.ok)
      throw new ApiError(
        data?.message ?? "Could not upload the CV. Please try again.",
        response.status,
      );
    notifySave({ tone: "success", message: "CV uploaded successfully." });
    return data as Candidate;
  } catch (error) {
    notifySave({
      tone: "error",
      message: `The CV was not saved: ${error instanceof Error ? error.message : "Please try again."}`,
    });
    throw error;
  }
}
