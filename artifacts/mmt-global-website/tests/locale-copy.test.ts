import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import { getLocaleCopy, normalizeLocale } from "../src/lib/locale-copy";
import additionalLocales from "../src/lib/additional-locales.json";
import { founderSupplementalTranslations } from "../src/lib/founder-supplemental-i18n";
import { nexusCopy } from "../src/lib/nexus-copy";
import { getFleetCopy } from "../src/lib/fleet-copy";

const files = [
  "lib/i18n.tsx", "pages/corporate-home.tsx", "pages/home.tsx",
  "components/corporate-fleet-section.tsx", "pages/departments.tsx",
  "pages/construction-store-closed.tsx", "pages/construction-shop.tsx",
  "pages/construction-store.tsx", "lib/construction-shop.tsx",
];
let checkedCopies = 0;
function isDirectFounderLocaleMap(node: ts.ObjectLiteralExpression) {
  return ts.isVariableDeclaration(node.parent) &&
    ts.isIdentifier(node.parent.name) &&
    node.parent.name.text === "founderTranslations";
}

function readLocaleMap(file: string, variableName: string) {
  const source = readFileSync(fileURLToPath(new URL(`../src/${file}`, import.meta.url)), "utf8");
  const ast = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  let initializer: ts.Expression | undefined;
  function find(node: ts.Node) {
    if (ts.isVariableDeclaration(node) && node.name.getText(ast) === variableName) initializer = node.initializer;
    ts.forEachChild(node, find);
  }
  find(ast);
  assert.ok(initializer && ts.isObjectLiteralExpression(initializer), `${file}: ${variableName} locale map exists`);
  return new Map(initializer.properties.map((localeEntry) => {
    assert.ok(ts.isPropertyAssignment(localeEntry) && ts.isObjectLiteralExpression(localeEntry.initializer));
    const locale = localeEntry.name.getText(ast).replaceAll('"', "");
    const entries = new Map(localeEntry.initializer.properties.map((property) => {
      assert.ok(ts.isPropertyAssignment(property) && ts.isStringLiteral(property.initializer));
      return [property.name.getText(ast).replaceAll('"', ""), property.initializer.text] as const;
    }));
    return [locale, entries] as const;
  }));
}

for (const file of files) {
  const source = readFileSync(fileURLToPath(new URL(`../src/${file}`, import.meta.url)), "utf8");
  const ast = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  function visit(node: ts.Node) {
    if (ts.isObjectLiteralExpression(node)) {
      // Founder strings already have reviewed per-locale copies; they are not
      // inputs to the generic English-to-Kurmancî/Ukrainian copy translator.
      if (isDirectFounderLocaleMap(node)) return;
      const english = node.properties.find(
        (property): property is ts.PropertyAssignment =>
          ts.isPropertyAssignment(property) && property.name.getText(ast) === "en",
      );
      if (english) {
        const module = { exports: {} };
        const code = ts.transpileModule(`module.exports = ${english.initializer.getText(ast)}`, {
          compilerOptions: { module: ts.ModuleKind.CommonJS },
        }).outputText;
        runInNewContext(code, { module });
        const copies = { tr: module.exports, en: module.exports, ar: module.exports, ru: module.exports };
        for (const locale of ["tr", "en", "ar", "ru"] as const) {
          assert.equal(getLocaleCopy(copies, locale), copies[locale]);
        }
        for (const locale of ["ku", "uk"] as const) {
          const translated = getLocaleCopy(copies, locale);
          assert.deepEqual(Object.keys(translated), Object.keys(module.exports), `${file}: ${locale}`);
          assert.equal(getLocaleCopy(copies, locale), translated, "Locale copies must be cached");
        }
        checkedCopies++;
        return;
      }
    }
    ts.forEachChild(node, visit);
  }
  visit(ast);
}
assert.ok(checkedCopies >= 10, "All public locale dictionaries must be inspected");
const corporateHomeSource = readFileSync(
  fileURLToPath(new URL("../src/pages/corporate-home.tsx", import.meta.url)),
  "utf8",
);
assert.equal(
  [...corporateHomeSource.matchAll(/title: "Cizre \/ Şırnak"/g)].length,
  4,
  "The corporate summary location must be consistent in all core locales",
);
for (const [locale, dictionary] of Object.entries(additionalLocales)) {
  assert.equal(Object.keys(dictionary).length, 393);
  for (const [source, translated] of Object.entries(dictionary)) {
    assert.ok(translated.trim(), `${locale}: empty translation`);
    assert.deepEqual(
      translated.match(/\{[^}]+\}/g)?.sort() ?? [],
      source.match(/\{[^}]+\}/g)?.sort() ?? [],
      `${locale}: changed placeholder in ${source}`,
    );
  }
}
const targets = { en: { id: "gulf", href: "/lojistik", mail: "mailto:office@example.invalid", enabled: false }, tr: {}, ar: {}, ru: {} };
assert.deepEqual(getLocaleCopy(targets, "ku"), targets.en, "Translation must not modify identifiers, URLs or flags");
assert.equal(normalizeLocale("ua"), "uk");
assert.equal(normalizeLocale("ku"), "ku");
assert.equal(normalizeLocale("sorani"), "ckb");
assert.equal(normalizeLocale("ckb"), "ckb");
assert.equal(getLocaleCopy(targets, "ckb"), targets.en, "untranslated Sorani pages use English copy");
assert.equal(normalizeLocale("unknown"), "tr");
assert.throws(() => getLocaleCopy({ en: { label: "UNTRANSLATED TEST LABEL" }, tr: {}, ar: {}, ru: {} }, "uk"), /Missing uk UI translation/);

const expectedLocales = ["tr", "en", "ar", "ru", "ku", "uk", "ckb"];
const appSource = readFileSync(fileURLToPath(new URL("../src/App.tsx", import.meta.url)), "utf8");
assert.match(appSource, /locale === "ckb" \? clerkLocalizations\.en : clerkLocalizations\[locale\]/);
const i18nSource = readFileSync(fileURLToPath(new URL("../src/lib/i18n.tsx", import.meta.url)), "utf8");
assert.match(i18nSource, /document\.documentElement\.dir = locale === "ar" \|\| locale === "ckb" \? "rtl" : "ltr"/);
const constructionShopSource = readFileSync(fileURLToPath(new URL("../src/lib/construction-shop.tsx", import.meta.url)), "utf8");
assert.match(constructionShopSource, /locale === "ar" \|\| locale === "ckb" \? "rtl" : "ltr"/);
const directFounderCopies = readLocaleMap("lib/i18n.tsx", "founderTranslations");
assert.deepEqual([...directFounderCopies.keys()].sort(), [...expectedLocales].sort());
const founderKeys = [...directFounderCopies.get("en")!.keys()].sort();
for (const locale of expectedLocales) {
  const translations = directFounderCopies.get(locale)!;
  assert.deepEqual([...translations.keys()].sort(), founderKeys, `${locale}: founder UI key coverage`);
  assert.ok([...translations.values()].every((value) => value.trim()), `${locale}: nonempty founder UI copy`);
}
assert.ok([...directFounderCopies.get("ckb")!.values()].some((value) => /[\u0600-\u06FF]/.test(value)));
assert.ok([...directFounderCopies.get("ckb")!.values()].every((value) => !value.includes("\uFFFD")));

const supplementalKeys = Object.keys(founderSupplementalTranslations.en).sort();
assert.deepEqual(Object.keys(founderSupplementalTranslations).sort(), [...expectedLocales].sort());
for (const locale of expectedLocales) {
  assert.deepEqual(Object.keys(founderSupplementalTranslations[locale]).sort(), supplementalKeys, `${locale}: supplemental UI key coverage`);
  assert.ok(Object.values(founderSupplementalTranslations[locale]).every((value) => value.trim()), `${locale}: nonempty supplemental UI copy`);
}
assert.ok(Object.values(founderSupplementalTranslations.ckb).some((value) => /[\u0600-\u06FF]/.test(value)));
const nexusKeys = Object.keys(nexusCopy.en).sort();
for (const locale of expectedLocales) {
  assert.deepEqual(Object.keys(nexusCopy[locale]).sort(), nexusKeys, `${locale}: Nexus copy key coverage`);
  assert.ok(Object.values(nexusCopy[locale]).every((value) => value.trim()), `${locale}: nonempty Nexus copy`);
}
assert.ok(Object.values(nexusCopy.ckb).some((value) => /[\u0600-\u06FF]/.test(value)));
const fleetCopyKeys = Object.keys(getFleetCopy("en")).sort();
for (const locale of expectedLocales as Array<"tr" | "en" | "ar" | "ru" | "ku" | "uk" | "ckb">) {
  const copy = getFleetCopy(locale);
  assert.deepEqual(Object.keys(copy).sort(), fleetCopyKeys, `${locale}: fleet UI key coverage`);
  assert.ok(Object.values(copy).every((value) => value.trim()), `${locale}: nonempty fleet UI copy`);
}
assert.ok(Object.values(getFleetCopy("ckb")).some((value) => /[\u0600-\u06FF]/.test(value)));
assert.doesNotMatch(getFleetCopy("ku").title, /[\u0600-\u06FF]/);
assert.match(appSource, /path="\/staff\/lojistik-filo"/);
const fleetPageSource = readFileSync(fileURLToPath(new URL("../src/pages/staff-fleet-assets.tsx", import.meta.url)), "utf8");
assert.match(fleetPageSource, /useGetFleetTenants/);
assert.match(fleetPageSource, /useGetTenantFleetAssets/);
assert.match(fleetPageSource, /useCreateTenantFleetAsset/);
assert.match(fleetPageSource, /useUpdateTenantFleetAsset/);
console.log(`MMT locales: ${checkedCopies} translated-copy dictionaries; 393 KU/UA strings; 7 complete founder/fleet locale maps; placeholders, RTL/LTR, and routes passed.`);
