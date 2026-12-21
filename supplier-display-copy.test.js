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

test("supplier is the only request field copied, into supplierDisplay", () => {
  assert.deepEqual(FormData.REQUEST_FIELD_COPIES, { supplier: "supplierDisplay" });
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
    text: async () => (String(url).includes("supplier") ? "MixCo Pte Ltd\nIsland Concrete" : "Option A")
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
}

test("classic form sends the overridden supplier display with the request", async () => {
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
    concreteGrade: "G40",
    reportGrade: "G40",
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
  document.querySelector('[name="specimenRef1"]').value = "C-01";
  document.querySelector('[name="barcode1"]').value = "BC-001";

  form.requestSubmit();
  await wait(40);

  assert.ok(saved, "the request was saved");
  assert.equal(saved.supplier, "MixCo");
  assert.equal(saved.supplierDisplay, "MixCo Concrete");
});

test("guided form shows the copied supplier on the display question", () => {
  const dom = installPage("guided.html");
  const document = dom.window.document;
  const Guided = require("./guided.js");
  Guided.init(document);
  const form = document.getElementById("cubeRequestForm");

  const shown = () => form.querySelector(".request-grid [data-guided-current] input");
  const next = () => document.getElementById("guidedNext").click();
  const answers = {
    customerBilling: "Acme Billing",
    contact: "Ada",
    concreteGrade: "G40",
    reportGrade: "G40",
    specimenSize: "150 x 150 x 150",
    supplier: "MixCo"
  };
  for (let guard = 0; guard < 20 && shown() && shown().name !== "supplierDisplay"; guard += 1) {
    const control = shown();
    if (answers[control.name] && !control.value) type(control, answers[control.name]);
    next();
  }

  assert.equal(shown().name, "supplierDisplay");
  assert.equal(shown().value, "MixCo", "the display question starts with the supplier");
  assert.match(document.getElementById("guidedHint").textContent, /Filled in from the supplier/);
});
