import { test } from "node:test";
import assert from "node:assert/strict";
import { formDiagnosticText } from "../baby-buddy-dashboard/frontend/src/utils/formDiagnostics.js";
import { translate } from "../baby-buddy-dashboard/frontend/src/utils/i18nCore.js";

const en = key => translate(key, {}, "en");
const fr = key => translate(key, {}, "fr");

test("a copied form report has its version and fixed labels, not details from Baby Buddy", () => {
  const report = formDiagnosticText({
    error: { status: 504, code: "request_unconfirmed_write", detail: "private token; 2026-10-25T02:30:00; child=678", message: "private note" },
    activity: "sleep",
    operation: "timer",
    version: "1.7.3",
  }, en);
  assert.match(report, /Dashboard version: 1\.7\.3/);
  assert.match(report, /Reason: unconfirmed/);
  assert.match(report, /HTTP status: 504/);
  assert.match(report, /Activity: Sleep/);
  assert.match(report, /Stage: Server request/);
  assert.doesNotMatch(report, /private|2026|678/);
});

test("the report allowlists the form fields, reason and UTC offsets", () => {
  const report = formDiagnosticText({
    activity: "feeding",
    version: "1.7.3 /home/secret",
    details: {
      key: "form.error.privateChild",
      status: 400,
      fields: ["start", "private child"],
      diagnostic: {
        operation: "edit", stage: "form",
        offsets: [
          { field: "start", source: "submitted", offset: "UTC+02:00" },
          { field: "end", source: "stored", offset: "exact-private-timestamp" },
        ],
      },
    },
  }, fr);
  assert.match(report, /Motif: invalid/);
  assert.match(report, /Champs: Début/);
  assert.match(report, /UTC\+02:00/);
  assert.match(report, /rien envoyé/);
  assert.doesNotMatch(report, /secret|private/);
  assert.equal(formDiagnosticText({}, fr), "");
});
