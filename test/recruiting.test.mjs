import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import ts from "typescript";

const load = (path, extra = "", modules = {}) => {
  const source = new TextDecoder("utf-8", { fatal: true }).decode(
    readFileSync(new URL(path, import.meta.url)),
  );
  const code = ts.transpileModule(`${source}\n${extra}`, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      jsx: ts.JsxEmit.ReactJSX,
      target: ts.ScriptTarget.ES2022,
    },
  }).outputText;
  const context = {
    exports: {},
    Intl,
    Date,
    FormData,
    require: (name) => modules[name] ?? {},
  };
  vm.runInNewContext(code, context);
  return context.exports;
};
class ApiError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}
const notices = [];
const lib = load("../lib/recruiting.ts", "", {
  "./api": { ApiError },
  "./save-toast": { notifySave: (notice) => notices.push(notice) },
});
const plain = (value) => JSON.parse(JSON.stringify(value));

test("tracking periods cover whole months, including year and leap boundaries", () => {
  assert.deepEqual(plain(lib.periodRange("today", "2026-12-24")), { from: "2026-12-24", to: "2026-12-24" });
  assert.deepEqual(plain(lib.periodRange("week", "2027-01-03")), { from: "2026-12-28", to: "2027-01-03" });
  assert.deepEqual(plain(lib.periodRange("month", "2026-12-24")), { from: "2026-12-01", to: "2026-12-31" });
  assert.deepEqual(plain(lib.periodRange("last-month", "2027-01-31")), { from: "2026-12-01", to: "2026-12-31" });
  assert.deepEqual(plain(lib.periodRange("last-month", "2028-03-31")), { from: "2028-02-01", to: "2028-02-29" });
});

test("appointments become due by the company clock, not the browser's", () => {
  const now = plain(lib.companyNow("Africa/Cairo", new Date("2026-12-24T22:30:00Z")));
  assert.deepEqual(now, { date: "2026-12-25", time: "00:30" });
  const at = (date, time, result = "scheduled") => lib.needsResult({ date, time, result }, now);
  assert.equal(at("2026-12-25", "00:30"), true);
  assert.equal(at("2026-12-25", "00:31"), false);
  assert.equal(at("2026-12-24", "23:59"), true);
  assert.equal(at("2026-12-24", "09:00", "completed"), false);
});

test("calls and meetings offer only the results that apply to them", () => {
  assert.deepEqual(plain(lib.outcomes("call")), ["answered", "no-answer", "call-back"]);
  assert.deepEqual(plain(lib.outcomes("screening")), ["completed", "no-show"]);
  assert.deepEqual(plain(lib.outcomes("interview")), ["completed", "no-show"]);
});

test("stage edits explain what is missing and reordering stays in bounds", () => {
  const stages = [
    { id: "1", name: "New", kind: "open" },
    { id: "2", name: "Hired", kind: "hired" },
  ];
  assert.equal(lib.stageProblem(stages), "");
  assert.match(lib.stageProblem([...stages, { id: "3", name: " new ", kind: "open" }]), /different name/);
  assert.match(lib.stageProblem([...stages, { id: "3", name: " ", kind: "open" }]), /name/);
  assert.match(lib.stageProblem([...stages].reverse()), /first stage/);
  assert.match(lib.stageProblem(stages.slice(0, 1)), /Hired/);
  assert.deepEqual(plain(lib.moveStage(stages, 0, 1)).map((stage) => stage.id), ["2", "1"]);
  assert.equal(lib.moveStage(stages, 0, -1), stages);
  assert.equal(lib.moveStage(stages, 1, 1), stages);
});

test("CV checks accept PDF and Word files up to 5 MB", () => {
  for (const name of ["cv.pdf", "CV.PDF", "cv.doc", "سيرة.docx"])
    assert.equal(lib.cvProblem({ name, size: 5 * 1024 * 1024 }), "");
  assert.match(lib.cvProblem({ name: "cv.png", size: 10 }), /PDF or Word/);
  assert.match(lib.cvProblem({ name: "cv.pdf", size: 5 * 1024 * 1024 + 1 }), /5 MB/);
});

test("an activity still marked scheduled after its time asks for a result", () => {
  const jsx = (type, props) => ({ type, props });
  const { ResultBadge } = load("../app/components/recruiting-shared.tsx", "", {
    "react/jsx-runtime": { jsx, jsxs: jsx },
    react: {},
    "../../lib/api": { ApiError },
    "../../lib/recruiting": lib,
  });
  assert.equal(ResultBadge({ result: "scheduled", overdue: true }).props.children, "Result needed");
  assert.equal(ResultBadge({ result: "scheduled" }).props.children, "Scheduled");
  assert.equal(ResultBadge({ result: "no-show" }).props.children, "No-show");
});
