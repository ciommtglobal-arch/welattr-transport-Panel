import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const source = await readFile(
  new URL("../src/pages/b2b-join.tsx", import.meta.url),
  "utf8",
);

test("business profile session draft excludes personal and registration details", () => {
  const form = source.slice(
    source.indexOf("function VerificationForm("),
    source.indexOf("function VerifiedPublisher("),
  );
  const writer = form.match(/const draft: BusinessProfileDraftStorage = \{([\s\S]*?)\};/);
  assert.ok(writer);
  for (const sensitiveField of ["legalName", "publicName", "contactName", "phone", "email", "registrationNumber"]) {
    assert.doesNotMatch(writer[1], new RegExp(`\\b${sensitiveField}\\b`));
  }
  for (const safeField of ["businessType", "field", "roles"]) {
    assert.match(writer[1], new RegExp(`\\b${safeField}\\b`));
  }
  assert.match(form, /businessType: draft\.businessType/);
  assert.match(form, /field: draft\.field/);
  assert.match(form, /roles: Array\.isArray\(draft\.roles\)/);
});

test("listing session draft excludes names, location, salary, and social handles", () => {
  const publisher = source.slice(source.indexOf("function VerifiedPublisher("));
  const hydrate = publisher.match(/const draft = JSON\.parse\(stored\)[\s\S]*?return \{([\s\S]*?)\n      \};/);
  const writer = publisher.match(/JSON\.stringify\(\{([\s\S]*?)\} satisfies ListingDraftStorage\)/);
  assert.ok(hydrate);
  assert.ok(writer);
  for (const sensitiveField of ["fullName", "location", "salary", "socials"]) {
    assert.doesNotMatch(hydrate[1], new RegExp(`draft\\.${sensitiveField}\\b`));
    assert.doesNotMatch(writer[1], new RegExp(`\\b${sensitiveField}\\b`));
  }
  for (const safeField of ["role", "title", "description", "employmentType", "experience"]) {
    assert.match(hydrate[1], new RegExp(`draft\\.${safeField}\\b`));
    assert.match(writer[1], new RegExp(`\\b${safeField}\\b`));
  }
});
