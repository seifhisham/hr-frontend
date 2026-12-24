import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import ts from "typescript";

test("request component source is valid UTF-8", () => {
  const bytes = readFileSync(new URL("../app/components/requests.tsx", import.meta.url));
  assert.doesNotThrow(() => new TextDecoder("utf-8", { fatal: true }).decode(bytes));
});

const code = ts.transpileModule(
  readFileSync(new URL("../app/components/requests.tsx", import.meta.url), "utf8"),
  { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022 } },
).outputText;

function render({ size = 25, status = "pending", cursor = [], loaded = true, count = 25, total, requestType } = {}) {
  const calls = [];
  const updates = [];
  const saves = [];
  const listKey = JSON.stringify([0, 0, false, false, status, size]);
  const key = JSON.stringify([listKey, cursor.at(-1)]);
  const states = [status, size, null, 0, { key: listKey, cursors: cursor }, loaded ? { key, total, rows: Array.from({ length: count }, (_, i) => ({ id: String(i), submittedAt: "2026-10-14T10:00:00Z" })) } : null];
  if (requestType) states.push(requestType, { id: "shift" }, false, "");
  let index = 0;
  const jsx = (type, props) => ({ type, props });
  const context = {
    exports: {}, URLSearchParams,
    FormData: class {
      constructor(form) { this.form = form; }
      get(name) { return this.form.fields[name] ?? null; }
      getAll() { return []; }
    },
    require: (name) => name === "react" ? {
      useState: () => { const i = index++; return [states[i], (value) => updates.push([i, value])]; },
      useEffect: (effect) => effect(),
    } : name === "react/jsx-runtime" ? { jsx, jsxs: jsx } : name === "../../lib/api" ? {
      dateLabel: (value) => value,
      save: async (...args) => saves.push(args),
      api: async (path) => { calls.push(path); return []; },
      apiPage: async (path) => { calls.push(path); return { rows: [], total: null }; },
    } : name === "../../lib/save-toast" ? { notifySave: () => {} } : {},
  };
  vm.runInNewContext(code, context);
  const tree = context.exports.Requests({ revision: 0, onError: () => {}, timezone: "UTC", own: Boolean(requestType), today: "2026-10-04" });
  const nodes = [];
  function visit(node) {
    if (Array.isArray(node)) return node.forEach(visit);
    if (!node || typeof node !== "object") return;
    nodes.push(node);
    if (requestType && node.type?.name === "RequestForm") visit(node.type(node.props));
    visit(node.props?.children);
  }
  visit(tree);
  return { calls, updates, nodes, saves };
}

test("request toolbar sends selected page size and status with its cursor", () => {
  const { calls, nodes } = render({ size: 100, cursor: ["previous"], count: 7 });
  const query = new URLSearchParams(calls[0].split("?")[1]);
  assert.equal(query.get("limit"), "100");
  assert.equal(query.get("status"), "pending");
  assert.equal(query.get("before"), "previous");
  assert.equal(nodes.find((n) => n.props?.className === "request-page-number").props.children.join(""), "Page 2");
  const next = nodes.find((n) => n.type === "button" && n.props.children?.[0] === "Next");
  assert.equal(next.props.disabled, true);
});

test("request toolbar disables navigation while loading and selects filters", () => {
  const { nodes, updates } = render({ loaded: false, cursor: ["previous"] });
  const nav = nodes.find((n) => n.type === "nav");
  assert.ok(nav.props.children.filter((n) => n.type === "button").every((n) => n.props.disabled));
  const approved = nodes.find((n) => n.type === "button" && n.props.children?.[1] === "Approved");
  approved.props.onClick();
  assert.deepEqual(updates[0], [0, "approved"]);
  const select = nodes.find((n) => n.type === "select");
  select.props.onChange({ target: { value: "50" } });
  assert.deepEqual(updates[1], [1, 50]);
  assert.equal(new URLSearchParams(render({ status: "", size: 50 }).calls[0].split("?")[1]).has("before"), false);
});

test("request toolbar shows the total and stops at the last full page", () => {
  const text = (nodes, className) => [nodes.find((n) => n.props?.className === className).props.children].flat(Infinity).join("");
  const next = (nodes) => nodes.find((n) => n.type === "button" && n.props.children?.[0] === "Next");
  const last = render({ size: 25, cursor: ["a"], count: 25, total: 50 });
  assert.equal(text(last.nodes, "request-page-number"), "Page 2 of 2");
  assert.match(text(last.nodes, "request-result-count"), /Showing 26–50 of 50 requests/);
  assert.equal(next(last.nodes).props.disabled, true);
  const more = render({ size: 25, cursor: [], count: 25, total: 51 });
  assert.equal(text(more.nodes, "request-page-number"), "Page 1 of 3");
  assert.equal(next(more.nodes).props.disabled, false);
});


test("personal requests send dates only for date-range types", async () => {
  for (const requestType of ["leave", "unpaid", "sick", "urgent", "mission", "excuse"]) {
    const { nodes, saves } = render({ requestType });
    const isRange = requestType === "leave" || requestType === "unpaid";
    const dateFields = nodes.filter((node) => node.props?.type === "date");
    assert.equal(dateFields.length, isRange ? 2 : 0);
    const form = nodes.find((node) => node.type === "form");
    await form.props.onSubmit({
      preventDefault() {},
      currentTarget: {
        fields: { from: "2026-10-04", to: "2026-10-05", reason: "Test reason" },
        reset() {},
      },
    });
    const [path, method, body] = saves[0];
    assert.equal(path, "/requests");
    assert.equal(method, "POST");
    assert.equal(body.type, requestType);
    assert.equal("from" in body, isRange);
    assert.equal("to" in body, isRange);
  }
});
