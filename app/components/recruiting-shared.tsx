"use client";
import { useEffect, useState } from "react";
import { ApiError, api } from "../../lib/api";
import {
  resultLabels,
  type ActivityResult,
  type StageKind,
} from "../../lib/recruiting";

export const errorText = (error: unknown) =>
  error instanceof Error
    ? error.message
    : "Something went wrong. Please try again.";

/** Session and access failures belong to the dashboard; the rest are shown in place. */
export function reportAccessError(
  error: unknown,
  onError: (error: unknown) => void,
) {
  if (error instanceof ApiError && [401, 403, 503].includes(error.status))
    onError(error);
}

/** Loads a path and keeps the previous data visible while a newer request runs. */
export function useLoad<T>(
  path: string | null,
  version: string | number,
  onError: (error: unknown) => void,
) {
  const key = `${path}#${version}`;
  const [state, setState] = useState<{
    key: string;
    data: T | null;
    error: string;
  }>({ key: "", data: null, error: "" });
  useEffect(() => {
    if (!path) return;
    let alive = true;
    api<T>(path)
      .then((data) => {
        if (alive) setState({ key, data, error: "" });
      })
      .catch((error) => {
        if (!alive) return;
        setState({ key, data: null, error: errorText(error) });
        reportAccessError(error, onError);
      });
    return () => {
      alive = false;
    };
  }, [path, key, onError]);
  return { ...state, loading: !!path && state.key !== key };
}

const resultTones: Partial<Record<ActivityResult, string>> = {
  completed: "good",
  answered: "good",
  scheduled: "info",
  "no-show": "bad",
  "no-answer": "warn",
  "call-back": "warn",
};
export function ResultBadge({
  result,
  overdue = false,
}: {
  result: ActivityResult;
  overdue?: boolean;
}) {
  return (
    <span
      className={`recruiting-badge ${overdue ? "warn" : (resultTones[result] ?? "")}`}
    >
      {overdue ? "Result needed" : resultLabels[result]}
    </span>
  );
}

const stageTones: Record<StageKind, string> = {
  open: "info",
  offer: "warn",
  hired: "good",
  rejected: "bad",
  withdrawn: "",
};
export function StageBadge({ name, kind }: { name: string; kind: StageKind }) {
  return <span className={`recruiting-badge ${stageTones[kind]}`}>{name}</span>;
}

export function LoadState({
  loading,
  error,
  what,
  retry,
}: {
  loading: boolean;
  error: string;
  what: string;
  retry: () => void;
}) {
  if (loading) return <p role="status">Loading {what}…</p>;
  if (!error) return null;
  return (
    <div className="recruiting-failure" role="alert">
      <p className="error">{error}</p>
      <button type="button" className="button secondary" onClick={retry}>
        Try again
      </button>
    </div>
  );
}
