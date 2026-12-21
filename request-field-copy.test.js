const { JSDOM } = require("jsdom");
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");

const FormData = require("./cubesync-form-data.js");

function type(control, value) {
  const win = control.ownerDocument.defaultView;
  control.dispatchEvent(new win.Event("focus"));
  control.value = value;
  control.dispatchEvent(new win.Event("input", { bubbles: true }));
  control.dispatchEvent(new win.Event("change", { bubbles: true }));
}

// Type one character at a time, firing input after each, like a person would.
function typeSlowly(control, value) {
  const win = control.ownerDocument.defaultView;
  control.dispatchEvent(new win.Event("focus"));
  for (let i = 1; i <= value.length; i += 1) {
    control.value = value.slice(0, i);
    control.dispatchEvent(new win.Event("input", { bubbles: true }));
  }
  control.dispatchEvent(new win.Event("change", { bubbles: true }));
}

function plainForm(extra = "") {
  const dom = new JSDOM(`<form id="cubeRequestForm">
    <input type="text" name="supplier">
    <input type="text" name="supplierDisplay" ${extra}>
  </form>`);
  const form = dom.window.document.getElementById("cubeRequestForm");
  FormData.bindRequestFieldCopies(form);
  return { form, supplier: form.elements.supplier, display: form.elements.supplierDisplay };
}

test("the grade is copied into the grade display and the supplier into the supplier display", () => {
  assert.deepEqual(FormData.REQUEST_FIELD_COPIES, {
    concreteGrade: "reportGrade",
    supplier: "supplierDisplay"
  });
});

test("the grade display follows the grade and keeps an override, apart from the supplier", () => {
  const dom = new JSDOM(`<form>
    <input type="text" name="concreteGrade">
    <input type="text" name="reportGrade">
    <input type="text" name="supplier">
    <input type="text" name="supplierDisplay">
  </form>`);
  const form = dom.window.document.querySelector("form");
  FormData.bindRequestFieldCopies(form);
  const { concreteGrade, reportGrade, supplier, supplierDisplay } = form.elements;

  typeSlowly(concreteGrade, "G40");
  assert.equal(reportGrade.value, "G40");
  assert.equal(supplierDisplay.value, "", "the grade does not touch the supplier display");

  type(supplier, "MixCo");
  assert.equal(supplierDisplay.value, "MixCo");
  assert.equal(reportGrade.value, "G40", "the supplier does not touch the grade display");

  type(reportGrade, "Grade 40");
  typeSlowly(concreteGrade, "G45");
  assert.equal(reportGrade.value, "Grade 40", "a grade display typed by the customer is kept");

  type(concreteGrade, "G4");
  type(concreteGrade, "");
  assert.equal(reportGrade.value, "Grade 40");

  type(reportGrade, "");
  type(concreteGrade, "C35/45");
  assert.equal(reportGrade.value, "C35/45", "a cleared grade display follows again");
});

test("typing the supplier fills in the supplier display as it is typed", () => {
  const { supplier, display } = plainForm();
  typeSlowly(supplier, "MixCo");
  assert.equal(display.value, "MixCo");

  typeSlowly(supplier, "MixCo Pte Ltd");
  assert.equal(display.value, "MixCo Pte Ltd", "an untouched copy keeps following");

  type(supplier, "");
  assert.equal(display.value, "", "clearing the supplier clears its untouched copy");
});

test("a supplier display typed by the customer is kept when the supplier changes", () => {
  const { supplier, display } = plainForm();
  type(supplier, "MixCo");
  type(display, "MixCo Concrete (Tuas plant)");

  typeSlowly(supplier, "MixCo Ready-Mix");
  assert.equal(display.value, "MixCo Concrete (Tuas plant)");
  type(supplier, "");
  assert.equal(display.value, "MixCo Concrete (Tuas plant)");
});

// Backspace the supplier one character at a time, firing input after each.
function backspaceAll(control) {
  const win = control.ownerDocument.defaultView;
  control.dispatchEvent(new win.Event("focus"));
  while (control.value) {
    control.value = control.value.slice(0, -1);
    control.dispatchEvent(new win.Event("input", { bubbles: true }));
  }
  control.dispatchEvent(new win.Event("change", { bubbles: true }));
}

test("a shorter supplier display is kept when supplier edits pass through the same text", () => {
  const { supplier, display } = plainForm();
  type(supplier, "MixCo Pte Ltd");
  type(display, "MixCo");

  backspaceAll(supplier);
  assert.equal(display.value, "MixCo", "reaching \"MixCo\" on the way down does not re-attach the copy");

  typeSlowly(supplier, "MixCo Pte Ltd");
  assert.equal(display.value, "MixCo", "typing back up past \"MixCo\" does not either");
});

test("a loaded supplier display that differs from the supplier is kept the same way", () => {
  const { supplier, display } = plainForm();
  supplier.value = "MixCo Pte Ltd";
  display.value = "MixCo";

  backspaceAll(supplier);
  assert.equal(display.value, "MixCo");
});

test("a supplier display typed back to match the supplier follows it again", () => {
  const { supplier, display } = plainForm();
  type(supplier, "MixCo");
  type(display, "MixCo (Tuas)");
  type(display, "MixCo");

  typeSlowly(supplier, "Island Concrete");
  assert.equal(display.value, "Island Concrete");
});

test("clearing an overridden supplier display lets it follow the supplier again", () => {
  const { supplier, display } = plainForm();
  type(supplier, "MixCo");
  type(display, "Custom name");
  type(display, "");

  type(supplier, "Island Concrete");
  assert.equal(display.value, "Island Concrete");
});

test("an empty supplier display is filled even after the supplier was typed first", () => {
  const { supplier, display } = plainForm();
  type(display, "Something");
  type(display, "");
  type(supplier, "Island Concrete");
  assert.equal(display.value, "Island Concrete");
});

test("values loaded without events are re-read when the supplier is focused", () => {
  const { supplier, display } = plainForm();

  // A saved form whose display is still the copy follows the next change.
  supplier.value = "MixCo";
  display.value = "MixCo";
  type(supplier, "Island Concrete");
  assert.equal(display.value, "Island Concrete");

  // A saved form whose display was overridden keeps it.
  supplier.value = "MixCo";
  display.value = "MixCo (Woodlands)";
  type(supplier, "Island Concrete");
  assert.equal(display.value, "MixCo (Woodlands)");
});

test("a supplier display turned off by the field settings is left alone", () => {
  const { supplier, display } = plainForm("disabled");
  type(supplier, "MixCo");
  assert.equal(display.value, "");
});

test("a read-only supplier display is left alone", () => {
  const { supplier, display } = plainForm("readonly");
  type(supplier, "MixCo");
  assert.equal(display.value, "");
});

test("binding again does not stack listeners and missing fields are ignored", () => {
  const { form, supplier, display } = plainForm();
  FormData.bindRequestFieldCopies(form);
  assert.equal(supplier.dataset.cubesyncCopyBound, "true");
  type(supplier, "MixCo");
  assert.equal(display.value, "MixCo");

  const other = new JSDOM(`<form><input name="supplier"></form>`).window.document.querySelector("form");
  assert.doesNotThrow(() => FormData.bindRequestFieldCopies(other));
  assert.doesNotThrow(() => FormData.bindRequestFieldCopies(null));
});

// ---- Every public form version (classic, glassmorphic, guided) ----

function installPage(file) {
  const html = fs.readFileSync(file, "utf8");
  const dom = new JSDOM(html, { url: `http://localhost/${file}` });
  global.window = dom.window;
  global.document = dom.window.document;
  global.navigator = dom.window.navigator;
  global.URLSearchParams = dom.window.URLSearchParams;
  global.Event = dom.window.Event;
  global.localStorage = dom.window.localStorage;
  global.scrollTo = () => {};
  global.window.scrollTo = () => {};
  global.window.Element.prototype.scrollIntoView = () => {};
  global.window.fetch = async (url) => ({
    ok: true,
    text: async () => {
      if (String(url).includes("supplier")) return "MixCo Pte Ltd\nIsland Concrete";
      if (String(url).includes("Grade")) return "C35/45\nG40";
      return "Option A";
    }
  });
  global.window.CubeSyncBarcode = require("./barcode.js");
  global.window.CubeSyncFormMarkup = require("./cubesync-form-markup.js");
  global.window.CubeSyncFormData = FormData;
  global.window.CubeSyncFormPrefs = require("./cubesync-form-prefs.js");
  global.window.CubeSyncFormHistory = require("./cubesync-form-history.js");
  global.window.CubeSyncAutocomplete = require("./cubesync-autocomplete.js");
  global.window.CubeSyncTableManager = require("./cubesync-table-manager.js");
  global.window.CubeSyncEnv = { RECAPTCHA_SITE_KEY: "test-site-key" };
  global.window.grecaptcha = { render: () => 0, getResponse: () => "test-token", reset: () => {} };

  delete require.cache[require.resolve("./app.js")];
  require("./app.js");
  dom.window.dispatchEvent(new dom.window.Event("DOMContentLoaded"));
  return dom;
}

const wait = (ms = 20) => new Promise((resolve) => setTimeout(resolve, ms));

for (const file of ["index.html", "glassmorphic.html", "guided.html"]) {
  test(`${file}: typing or picking a supplier fills in the supplier display`, async () => {
    const dom = installPage(file);
    const form = dom.window.document.getElementById("cubeRequestForm");
    const supplier = form.elements.supplier;
    const display = form.elements.supplierDisplay;
    await wait();

    typeSlowly(supplier, "Mix");
    assert.equal(display.value, "Mix");

    // Picking from the supplier suggestions copies the picked name.
    const item = Array.from(form.querySelectorAll(".erp-dropdown-item"))
      .find((li) => li.textContent === "MixCo Pte Ltd");
    assert.ok(item, "the supplier suggestions are shown");
    item.dispatchEvent(new dom.window.MouseEvent("mousedown", { bubbles: true, cancelable: true }));
    assert.equal(supplier.value, "MixCo Pte Ltd");
    assert.equal(display.value, "MixCo Pte Ltd");
    assert.equal(display.readOnly, false, "the display stays editable");
    assert.equal(display.disabled, false);

    // The customer can override the copy, and the override is kept.
    type(display, "MixCo (Tuas)");
    type(supplier, "Island Concrete");
    assert.equal(supplier.value, "Island Concrete");
    assert.equal(display.value, "MixCo (Tuas)");
  });

  test(`${file}: typing or picking a grade fills in the grade display`, async () => {
    const dom = installPage(file);
    const form = dom.window.document.getElementById("cubeRequestForm");
    const grade = form.elements.concreteGrade;
    const display = form.elements.reportGrade;
    await wait();

    typeSlowly(grade, "C35");
    assert.equal(display.value, "C35");

    const item = Array.from(form.querySelectorAll(".erp-dropdown-item"))
      .find((li) => li.textContent === "C35/45");
    assert.ok(item, "the grade suggestions are shown");
    item.dispatchEvent(new dom.window.MouseEvent("mousedown", { bubbles: true, cancelable: true }));
    assert.equal(grade.value, "C35/45");
    assert.equal(display.value, "C35/45");
    assert.equal(display.readOnly, false, "the grade display stays editable");
    assert.equal(display.disabled, false);

    type(display, "Grade C35/45");
    type(grade, "G40");
    assert.equal(grade.value, "G40");
    assert.equal(display.value, "Grade C35/45");
  });
}

test("classic form sends the overridden display values with the request", async () => {
  const dom = installPage("index.html");
  const document = dom.window.document;
  let saved = null;
  dom.window.CubeSyncFirestore = {
    savePublicCubeRequest: async (payload) => {
      saved = payload;
      return "doc-1";
    }
  };
  const values = {
    customerBilling: "Acme Billing",
    contact: "Ada",
    locationRepresented: "Level 3",
    dateOfCast: "2026-12-01",
    specimenSize: "150 x 150 x 150",
    personInCharge: "Pat",
    managerInCharge: "Mo"
  };
  Object.entries(values).forEach(([name, value]) => {
    document.querySelector(`[name="${name}"]`).value = value;
  });
  const form = document.getElementById("cubeRequestForm");
  type(form.elements.supplier, "MixCo");
  type(form.elements.supplierDisplay, "MixCo Concrete");
  type(form.elements.concreteGrade, "G40");
  assert.equal(form.elements.reportGrade.value, "G40");
  type(form.elements.reportGrade, "Grade 40");
  document.querySelector('[name="specimenRef1"]').value = "C-01";
  document.querySelector('[name="barcode1"]').value = "BC-001";

  form.requestSubmit();
  await wait(40);

  assert.ok(saved, "the request was saved");
  assert.equal(saved.supplier, "MixCo");
  assert.equal(saved.supplierDisplay, "MixCo Concrete");
  assert.equal(saved.concreteGrade, "G40");
  assert.equal(saved.reportGrade, "Grade 40");
});

// Start the guided form and answer its questions until `name` is on screen.
function walkGuidedTo(name) {
  const dom = installPage("guided.html");
  const document = dom.window.document;
  require("./guided.js").init(document);
  const form = document.getElementById("cubeRequestForm");
  const shown = () => form.querySelector(".request-grid [data-guided-current] input");
  const answers = {
    customerBilling: "Acme Billing",
    contact: "Ada",
    concreteGrade: "G40",
    specimenSize: "150 x 150 x 150",
    supplier: "MixCo"
  };
  for (let guard = 0; guard < 20 && shown() && shown().name !== name; guard += 1) {
    const control = shown();
    if (answers[control.name] && !control.value) type(control, answers[control.name]);
    document.getElementById("guidedNext").click();
  }
  return { control: shown(), hint: document.getElementById("guidedHint").textContent };
}

test("guided form shows the copied grade on the grade display question", () => {
  const { control, hint } = walkGuidedTo("reportGrade");
  assert.equal(control.name, "reportGrade");
  assert.equal(control.value, "G40", "the grade display question starts with the grade");
  assert.match(hint, /Filled in from the grade/);
});

test("guided form shows the copied supplier on the display question", () => {
  const { control, hint } = walkGuidedTo("supplierDisplay");
  assert.equal(control.name, "supplierDisplay");
  assert.equal(control.value, "MixCo", "the display question starts with the supplier");
  assert.match(hint, /Filled in from the supplier/);
});
