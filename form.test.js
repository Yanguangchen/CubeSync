const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const { JSDOM } = require("jsdom");

const TESTING_TEAM_COLUMNS = [
  ["weightKg", "WEIGHT AS RECEIVED (kg)"],
  ["loadKn", "LOAD (kN)"],
  ["strength", "COMPRESSIVE STRENGTH (N/mm²)"],
  ["failureMode", "MODE OF FAILURE"]
];

function expectedBarcodeInputCount(html) {
  const staticCount = (html.match(/data-barcode-input/g) || []).length;
  const seedMatch = html.match(/data-initial-result-rows="(\d+)"/);
  if (seedMatch) {
    return parseInt(seedMatch[1], 10);
  }
  return staticCount;
}

function readBundledCss(file) {
  const baseDir = path.dirname(file);
  let content = fs.readFileSync(file, "utf8");
  for (const match of content.matchAll(/@import url\("([^"]+)"\)/g)) {
    content += "\n" + fs.readFileSync(path.join(baseDir, match[1]), "utf8");
  }
  return content;
}

function assertConcreteForm(html) {
  assert.match(html, /CONCRETE CUBE TEST REQUEST FORM/);
  assert.match(html, /TEST RESULTS/);
  assert.match(html, /Size \*/);
  assert.match(html, /Mean Slump/);
  assert.match(html, /Specified Slump/);
  for (const [field, label] of TESTING_TEAM_COLUMNS) {
    assert.match(html, new RegExp(`data-result-field="${field}">${label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}</th>`));
  }
  assert.match(html, /assets\/logo\.png/);
  assert.match(html, /barcode\.js/);
  assert.match(html, /app\.js/);
  assert.match(html, /id="cubeRequestForm"[^>]*novalidate/);
  assert.equal(expectedBarcodeInputCount(html), 3);
}

function assertBlankTestingTeamInputs(html, expectedRows) {
  const document = new JSDOM(html).window.document;

  for (const [field] of TESTING_TEAM_COLUMNS) {
    const inputs = document.querySelectorAll(`[name^="${field}"]`);
    assert.equal(inputs.length, expectedRows, `${field} should exist once per static result row`);
    inputs.forEach((input) => {
      assert.equal(input.value, "");
      assert.equal(input.hasAttribute("value"), false);
      assert.equal(input.hasAttribute("placeholder"), false);
      assert.equal(input.readOnly, true, `${input.name} should be uneditable on the original public form`);
      assert.equal(input.disabled, false, `${input.name} must still submit`);
    });
  }
}

test("original digital form keeps the PDF form sections and ten barcode inputs", () => {
  const html = fs.readFileSync("index.html", "utf8");
  const css = readBundledCss("css/styles.css");

  assert.match(html, /css\/styles\.css/);
  assert.match(css, /html \{\s*font-family: Arial, sans-serif;/);
  assert.match(css, /body \{[\s\S]*font-family: Arial, sans-serif;/);
  assert.match(css, /button,\s*input,\s*select \{[\s\S]*font-family: Arial, sans-serif;/);
  assertConcreteForm(html);
  assertBlankTestingTeamInputs(html, 3);
});

test("original form stays full width after its stylesheet loads", () => {
  const css = readBundledCss("css/styles.css");

  assert.match(css, /\.sheet\s*\{\s*width:\s*calc\(100vw - 24px\)/);
  assert.doesNotMatch(css, /\.sheet\s*\{\s*width:\s*min\(1180px/);
  assert.match(css, /\.table-wrap\s*\{[^}]*overflow-x:\s*hidden/);
  assert.match(css, /\.results-table\s*\{[^}]*width:\s*100%[^}]*min-width:\s*0[^}]*max-width:\s*100%/);
  assert.doesNotMatch(css, /\.results-table\s*\{[^}]*min-width:\s*1440px/);
});

test("both forms map configurable result fields to matching column tracks", () => {
  for (const file of ["index.html", "glassmorphic.html"]) {
    const document = new JSDOM(fs.readFileSync(file, "utf8")).window.document;
    const headerFields = Array.from(document.querySelectorAll(".results-table thead [data-result-field]"),
      (cell) => cell.dataset.resultField);
    const columnFields = Array.from(document.querySelectorAll(".results-table col[data-result-field]"),
      (column) => column.dataset.resultField);

    assert.deepEqual(columnFields, headerFields, `${file} should collapse the same tracks as hidden result cells`);
  }
});

test("glassmorphic digital form uses Outfit and keeps barcode inputs", () => {
  const html = fs.readFileSync("glassmorphic.html", "utf8");
  const css = readBundledCss("css/glassmorphic.css");

  assert.match(html, /css\/glassmorphic\.css/);
  assert.match(html, /cubesync-form-markup\.js/);
  assert.match(html, /fonts\.googleapis\.com/);
  assert.match(html, /Outfit/);
  assert.match(css, /font-family: "Outfit"/);
  assert.match(css, /backdrop-filter: blur/);
  assertConcreteForm(html);
});

test("both printable forms hide test-result editing controls", () => {
  const originalCss = readBundledCss("css/styles.css");
  const glassCss = readBundledCss("css/glassmorphic.css");

  for (const css of [originalCss, glassCss]) {
    assert.match(css, /@media print[\s\S]*\.add-row-btn,[\s\S]*\.result-actions\s*\{[\s\S]*display:\s*none/);
  }
});

test("both printable forms use the compact print type scale", () => {
  const originalCss = readBundledCss("css/styles.css");
  const glassCss = readBundledCss("css/glassmorphic.css");

  for (const css of [originalCss, glassCss]) {
    const printCss = css.slice(css.indexOf("@media print"));
    assert.match(css, /--print-form-font-size:\s*8px/);
    assert.match(css, /--print-title-font-size:\s*12px/);
    assert.match(css, /--print-table-font-size:\s*6px/);
    assert.match(printCss, /form\s*\{[^}]*font-size:\s*var\(--print-form-font-size\)/);
    assert.match(printCss, /\.contact-block[^}]*font-size:\s*var\(--print-form-font-size\)/);
    assert.match(printCss, /h1\s*\{[^}]*font-size:\s*var\(--print-title-font-size\)/);
    assert.match(printCss, /\.field-row span\s*\{[^}]*font-size:\s*var\(--print-form-font-size\)/);
    assert.match(printCss, /\.field-row input,[\s\S]*\.internal-use input\s*\{[^}]*font-size:\s*var\(--print-form-font-size\)/);
    assert.match(printCss, /\.results-table\s*\{[^}]*font-size:\s*var\(--print-table-font-size\)/);
    assert.match(printCss, /\.results-table th\s*\{[^}]*font-size:\s*var\(--print-table-font-size\)/);
  }
});

test("original print fields wrap current values instead of clipping overflow", () => {
  const css = readBundledCss("css/styles.css");
  const printCss = css.slice(css.indexOf("@media print"));

  assert.match(printCss, /\.field-row\[data-print-value\]::after\s*\{[^}]*content:\s*attr\(data-print-value\)[^}]*white-space:\s*pre-wrap[^}]*overflow-wrap:\s*anywhere/);
  assert.match(printCss, /\.results-table td\[data-print-value\]::after\s*\{[^}]*content:\s*attr\(data-print-value\)[^}]*white-space:\s*pre-wrap[^}]*overflow-wrap:\s*anywhere/);
  assert.match(printCss, /\.results-table th\s*\{[^}]*overflow:\s*visible[^}]*overflow-wrap:\s*anywhere/);
  assert.match(printCss, /\.results-table td\s*\{[^}]*height:\s*34px[^}]*overflow:\s*visible/);
});

test("original form print layout gives test results the full printable width", () => {
  const html = fs.readFileSync("index.html", "utf8");
  const css = readBundledCss("css/styles.css");
  const printCss = css.slice(css.indexOf("@media print"));

  assert.match(html, /cdn\.botpress\.cloud\/webchat\/v3\.6\/inject\.js/);
  assert.match(css, /body\.is-printing \.bpFABMessagePreview,[\s\S]*body\.is-printing \.bpChatContainer,[\s\S]*body\.is-printing iframe\[title="Botpress"\]\s*\{[^}]*display:\s*none\s*!important/);
  assert.match(printCss, /\.bpFab,[\s\S]*\.bpFABMessagePreview,[\s\S]*\.bpChatContainer,[\s\S]*iframe\[title="Botpress"\]\s*\{[^}]*display:\s*none\s*!important/);
  assert.match(printCss, /html,\s*body\s*\{[^}]*width:\s*100%[^}]*zoom:\s*1/);
  assert.match(printCss, /\.sheet\s*\{[^}]*width:\s*100%[^}]*max-width:\s*none[^}]*page-break-inside:\s*auto/);
  assert.match(printCss, /\.form-header\s*\{[^}]*grid-template-columns:\s*318px minmax\(0, 1fr\) 300px/);
  assert.match(printCss, /\.request-grid\s*\{[^}]*grid-template-columns:\s*repeat\(3, minmax\(0, 1fr\)\)/);
  assert.match(printCss, /\.field-row\s*\{[^}]*grid-column:\s*auto[^}]*grid-template-columns:\s*140px minmax\(0, 1fr\)/);
  assert.match(printCss, /\.results-section,\s*\.table-wrap\s*\{[^}]*width:\s*100%[^}]*max-width:\s*none/);
  assert.match(printCss, /\.results-table\s*\{[^}]*width:\s*100%[^}]*max-width:\s*none[^}]*font-size:\s*var\(--print-table-font-size\)/);
  assert.match(printCss, /\.results-table td\s*\{[^}]*min-width:\s*0[^}]*overflow:\s*visible/);
  assert.match(printCss, /\.results-table thead\s*\{[^}]*display:\s*table-header-group/);
});

test("barcode cells keep compact entry fields and previews inside their columns", () => {
  const app = fs.readFileSync("app.js", "utf8");
  const originalCss = readBundledCss("css/styles.css");
  const originalPrintCss = originalCss.slice(originalCss.indexOf("@media print"));
  const glassCss = readBundledCss("css/glassmorphic.css");

  assert.match(app, /has-barcode/);
  assert.match(app, /preview\.innerHTML = ""/);
  assert.match(app, /height:\s*64/);
  assert.match(app, /moduleWidth:\s*1\.45/);
  assert.match(originalCss, /\.results-table \.barcode-cell > input[\s\S]*max-width:\s*150px/);
  assert.match(originalCss, /\.barcode-cell\s*\{[^}]*overflow:\s*hidden/);
  assert.match(originalCss, /\.barcode-preview[\s\S]*display:\s*none/);
  assert.match(originalCss, /\.barcode-cell\.has-barcode \.barcode-preview[\s\S]*display:\s*flex/);
  assert.match(originalCss, /--barcode-cell-padding:\s*3px/);
  assert.match(originalCss, /--barcode-input-margin:\s*0 auto 1px/);
  assert.match(originalCss, /--barcode-preview-margin-top:\s*1px/);
  assert.match(originalCss, /--barcode-preview-height:\s*28px/);
  assert.match(originalCss, /--barcode-svg-height:\s*22px/);
  assert.match(originalPrintCss, /\.barcode-preview\s*\{[^}]*height:\s*30px/);
  assert.match(originalCss, /\.barcode-preview\s*\{[^}]*overflow:\s*hidden/);
  assert.match(originalCss, /\.barcode-preview svg\s*\{[^}]*width:\s*100%[^}]*max-width:\s*100%[^}]*object-fit:\s*contain/);
  assert.match(glassCss, /\.results-table \.barcode-cell > input[\s\S]*max-width:\s*150px/);
  assert.match(glassCss, /\.barcode-cell\s*\{[^}]*overflow:\s*hidden/);
  assert.match(glassCss, /\.barcode-preview[\s\S]*display:\s*none/);
  assert.match(glassCss, /\.barcode-cell\.has-barcode \.barcode-preview[\s\S]*display:\s*flex/);
  assert.match(glassCss, /\.barcode-preview[\s\S]*height:\s*52px/);
  assert.match(glassCss, /\.barcode-preview\s*\{[^}]*overflow:\s*hidden/);
  assert.match(glassCss, /\.barcode-preview svg\s*\{[^}]*width:\s*100%[^}]*max-width:\s*100%[^}]*object-fit:\s*contain/);
});

test("specimen ref column is at least as wide as the barcode on screen, and the barcode keeps its width in print", () => {
  const columnWidth = (css, name) => Number(css.match(new RegExp(`\\.${name}\\s*\\{\\s*width:\\s*([\\d.]+)%`))[1]);

  for (const file of ["css/styles.css", "css/glassmorphic.css"]) {
    const css = fs.readFileSync(file, "utf8");
    const printStart = css.indexOf("@media print");
    const screenCss = css.slice(0, printStart);
    const printCss = css.slice(printStart);

    assert.ok(columnWidth(screenCss, "col-marking") >= 9, `${file} specimen ref column`);
    assert.ok(columnWidth(screenCss, "col-marking") >= columnWidth(screenCss, "col-barcode"), file);
    assert.equal(columnWidth(printCss, "col-barcode"), 12, `${file} printed barcode column`);
  }
});

test("slump fields are not marked required in either HTML form", () => {
  const fs = require("node:fs");
  const index = fs.readFileSync("index.html", "utf8");
  const glass = fs.readFileSync("glassmorphic.html", "utf8");

  for (const html of [index, glass]) {
    assert.doesNotMatch(html, /name="slumpMeasured"[^>]*required/,
      "slumpMeasured must not have required attribute");
    assert.doesNotMatch(html, /name="slumpSpecified"[^>]*required/,
      "slumpSpecified must not have required attribute");
  }
});

test("both forms treat result age as a day count used to derive date of test", () => {
  const index = fs.readFileSync("index.html", "utf8");
  const markup = fs.readFileSync("cubesync-form-markup.js", "utf8");
  const tableManager = fs.readFileSync("cubesync-table-manager.js", "utf8");

  assert.match(index, /type="number" name="age1"[^>]*min="0"[^>]*step="1"[^>]*aria-label="Row 1 age in days"/);
  assert.match(index, /type="date" name="dateOfTest1"[^>]*aria-label="Row 1 date of test"/);
  assert.match(markup, /age:\s*\{\s*type:\s*"number",\s*min:\s*"0",\s*step:\s*"1",\s*ariaSuffix:\s*"age in days"/);
  assert.match(tableManager, /computeRowDateOfTest/);
  assert.doesNotMatch(
    tableManager,
    /age\.value\s*=\s*diffDays/,
    "age must remain the entered day count, not be overwritten from date of test"
  );
});

test("both public forms lock testing-team result fields and dashboard does not", () => {
  const index = fs.readFileSync("index.html", "utf8");
  const glass = fs.readFileSync("glassmorphic.html", "utf8");
  const dashboard = fs.readFileSync("dashboard.html", "utf8");
  const originalCss = readBundledCss("css/styles.css");
  const glassCss = readBundledCss("css/glassmorphic.css");

  for (const [file, html] of [["index.html", index], ["glassmorphic.html", glass]]) {
    assert.match(html, /class="results-table"[^>]*data-lock-testing-team/, `${file} should lock testing-team fields`);
  }
  assert.doesNotMatch(
    dashboard,
    /data-lock-testing-team/,
    "dashboard edit form must keep testing-team fields editable"
  );

  for (const css of [originalCss, glassCss]) {
    assert.match(css, /\.results-table td > input\[readonly\]/);
  }
});

test("both form stylesheets enforce [hidden] with !important so author display rules cannot reveal disabled fields", () => {
  const originalCss = readBundledCss("css/styles.css");
  const glassCss = readBundledCss("css/glassmorphic.css");

  assert.match(originalCss, /\[hidden\]\s*\{[^}]*display\s*:\s*none\s*!important/);
  assert.match(glassCss, /\[hidden\]\s*\{[^}]*display\s*:\s*none\s*!important/);
});
