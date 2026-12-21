(function (root, factory) {
  const exported = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = exported;
  } else {
    root.CubeSyncFormData = exported;
    if (exported && exported.Observability) {
      root.CubeSyncObservability = exported.Observability;
      if (typeof exported.Observability.installGlobalErrorHandlers === "function") {
        exported.Observability.installGlobalErrorHandlers(root);
      }
    }
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const COLLECTION_NAME = "cubeRequests";
  const SETTINGS_COLLECTION = "settings";
  const FORM_FIELD_CONFIG_DOC_ID = "formFieldConfig";
  const FORM_FIELD_CONFIG_STORAGE_KEY = "cubesync-form-field-config";
  const FORM_FIELDS = [
    "projectErp",
    "customerBilling",
    "projectNameOnReport",
    "clientNameOnReport",
    "contact",
    "enableManualCubeJobNumber",
    "cubeJobNumber",
    "quote",
    "testItem",
    "concreteGrade",
    "reportGrade",
    "supplier",
    "supplierDisplay",
    "locationRepresented",
    "additionalInformation",
    "dateOfCast",
    "slumpMeasured",
    "specimenSize",
    "slumpSpecified",
    "personInCharge",
    "managerInCharge"
  ];
  const REQUIRED_FORM_FIELDS = [
    "customerBilling",
    "contact",
    "supplier",
    "supplierDisplay",
    "locationRepresented",
    "dateOfCast",
    "concreteGrade",
    "reportGrade",
    "specimenSize",
    "personInCharge",
    "managerInCharge"
  ];
  const RESULT_FIELDS = [
    "setNo",
    "size",
    "specimenRef",
    "barcode",
    "specifiedSlump",
    "meanSlump",
    "resultGrade",
    "resultDateOfCast",
    "age",
    "dateOfTest",
    "weightKg",
    "loadKn",
    "strength",
    "failureMode",
    "invoiceNumber"
  ];
  const DROPDOWN_OPTION_FIELDS = [
    "projectErp",
    "customerBilling",
    "supplier",
    "concreteGrade",
    "personInCharge",
    "managerInCharge",
    "testItem",
    "specimenSize"
  ];
  // CubeSync issues certificates only for compressive strength of hardened
  // concrete cubes under BS EN 12390-3: 2019.  Any other value would cite
  // the wrong standard on issued certificates, so the field is always locked
  // to this string and made read-only on every public form.
  const FIXED_TEST_ITEM_VALUE =
    "Civil - Hardened Concrete - Compressive strength of cube - BS EN 12390-3: 2019";

  // Submissions after 6pm Singapore time (UTC+8) are for the next day's work:
  // the lab does not process requests until the following morning, so the cast
  // date defaults to tomorrow to avoid staff manually correcting it every time.
  const SGT_OFFSET_MS = 8 * 60 * 60 * 1000; // Singapore Standard Time: UTC+8
  const AFTER_HOURS_CUTOFF = 18; // 6pm

  function getDefaultCastDate(now) {
    const ts = (now != null) ? new Date(now).getTime() : Date.now();
    const sgDate = new Date(ts + SGT_OFFSET_MS);
    if (sgDate.getUTCHours() >= AFTER_HOURS_CUTOFF) {
      sgDate.setUTCDate(sgDate.getUTCDate() + 1);
    }
    return sgDate.toISOString().slice(0, 10);
  }

  const RESULT_FIELD_LABELS = {
    setNo: "Set No",
    size: "Size",
    specimenRef: "Specimen Ref #",
    barcode: "Barcode",
    specifiedSlump: "Specified Slump",
    meanSlump: "Mean Slump",
    resultGrade: "Concrete Grade",
    resultDateOfCast: "Date Of Cast",
    age: "Age",
    dateOfTest: "Date Of Test",
    weightKg: "WEIGHT AS RECEIVED (kg)",
    loadKn: "LOAD (kN)",
    strength: "COMPRESSIVE STRENGTH (N/mm²)",
    failureMode: "MODE OF FAILURE",
    invoiceNumber: "Invoice Number"
  };
  const NUMBER_FIELDS = new Set([
    "__customNumber",
    "setNo",
    "age",
    "weightKg",
    "loadKn",
    "strength"
  ]);
  const CHECKBOX_FIELDS = new Set([
    "enableManualCubeJobNumber"
  ]);
  const REQUEST_FIELD_LABELS = {
    projectErp: "Project (ERP)",
    customerBilling: "Customer (Billing)",
    projectNameOnReport: "Project Name on Report",
    clientNameOnReport: "Client Name on Report",
    contact: "Contact",
    enableManualCubeJobNumber: "Enable Manual Cube Job #",
    cubeJobNumber: "Cube Job #",
    quote: "Quote",
    testItem: "Test Item",
    supplier: "Supplier Of Concrete",
    supplierDisplay: "Supplier Of Concrete Display",
    locationRepresented: "Location",
    additionalInformation: "Additional Info",
    dateOfCast: "Date of cast",
    concreteGrade: "Concrete Grade",
    reportGrade: "Report Grade",
    specimenSize: "Size",
    slumpMeasured: "Mean Slump",
    slumpSpecified: "Specified Slump",
    personInCharge: "Person In Charge",
    managerInCharge: "Manager In Charge"
  };
  const FORM_FIELD_FALLBACKS = {
    projectErp: ["projectErp", "projectCode"],
    customerBilling: ["customerBilling", "client"],
    projectNameOnReport: ["projectNameOnReport", "project"],
    clientNameOnReport: ["clientNameOnReport", "client"],
    cubeJobNumber: ["cubeJobNumber", "reportNo"],
    testItem: ["testItem", "method"],
    supplierDisplay: ["supplierDisplay", "supplier"],
    dateOfCast: ["dateOfCast", "dateTimeSampled", "internalDate"],
    reportGrade: ["reportGrade", "concreteGrade", "grade"]
  };
  // Request fields copied into another field as the customer fills them in:
  // source field name → field that gets the copy. See bindRequestFieldCopies.
  const REQUEST_FIELD_COPIES = {
    concreteGrade: "reportGrade",
    supplier: "supplierDisplay"
  };
  const CUSTOM_FIELD_TYPES = ["text", "number", "date", "checkbox", "textarea"];
  const MAX_CUSTOM_REQUEST_FIELDS = 25;
  const CUSTOM_FIELD_ID_PATTERN = /^[a-z][a-zA-Z0-9_]{0,31}$/;
  const RESERVED_FIELD_IDS = new Set([
    ...FORM_FIELDS,
    ...RESULT_FIELDS,
    "customFields",
    "extraFields",
    "results",
    "template",
    "status",
    "id",
    "createdAt",
    "updatedAt",
    "erpStatus",
    "rpaStatus",
    "rpaSets",
    "attemptCount"
  ]);

  function normalizeText(value) {
    return String(value == null ? "" : value).trim();
  }

  function normalizeValue(field, value) {
    const text = normalizeText(value);

    if (!NUMBER_FIELDS.has(field)) {
      return text;
    }

    if (!text) {
      return null;
    }

    const number = Number(text);
    return Number.isFinite(number) ? number : null;
  }

  function readFormValue(form, field) {
    const control = form.elements[field];
    if (control && CHECKBOX_FIELDS.has(field)) {
      return Boolean(control.checked);
    }

    return control ? normalizeValue(field, control.value) : normalizeValue(field, "");
  }

  function hasRowValue(row) {
    return RESULT_FIELDS.some((field) => {
      if (field === "setNo") {
        return false;
      }
      const value = row[field];
      return value !== "" && value !== null;
    });
  }

  function collectResultRows(form) {
    return Array.from(form.querySelectorAll(".results-table tbody tr"))
      .map((row) => RESULT_FIELDS.reduce((result, field) => {
        const input = row.querySelector(`[name^="${field}"]`);
        result[field] = normalizeValue(field, input ? input.value : "");
        return result;
      }, {}))
      .filter(hasRowValue);
  }

  function normalizeCustomFields(fields) {
    if (!Array.isArray(fields)) {
      return [];
    }

    const allowed = new Set(DROPDOWN_OPTION_FIELDS);
    const customFields = [];

    fields.forEach((field) => {
      const normalized = normalizeText(field);
      if (allowed.has(normalized) && !customFields.includes(normalized)) {
        customFields.push(normalized);
      }
    });

    return customFields;
  }

  function collectCustomFields(form) {
    return normalizeCustomFields(DROPDOWN_OPTION_FIELDS.filter((field) => {
      const control = form.elements[field];
      return Boolean(
        control &&
        control.dataset &&
        control.dataset.freeTextEntry === "true" &&
        normalizeText(control.value)
      );
    }));
  }

  function applyFreeTextFlags(form, customFieldNames) {
    if (!form) {
      return;
    }

    normalizeCustomFields(customFieldNames).forEach((field) => {
      const control = form.elements[field];
      if (control && normalizeText(control.value)) {
        control.dataset.freeTextEntry = "true";
      }
    });
  }

  function isDropdownFreeTextField(customFieldNames, fieldKey) {
    return normalizeCustomFields(customFieldNames).includes(fieldKey);
  }

  // Derive free-text flags from the stored values themselves, independent of
  // the capture-time `customFields` metadata. A dropdown field whose saved
  // value is not present in its known option list is treated as free text.
  // optionsByField is a map of { fieldKey: string[] } of allowed options.
  // Fields without a non-empty option list are skipped (we can't tell), so a
  // missing option file never floods the dashboard with false positives.
  function deriveFreeTextDropdownFields(data, optionsByField) {
    if (!data || !optionsByField || typeof optionsByField !== "object") {
      return [];
    }

    const derived = DROPDOWN_OPTION_FIELDS.filter((field) => {
      const options = optionsByField[field];
      if (!Array.isArray(options) || options.length === 0) {
        return false;
      }

      const value = normalizeText(getCubeRequestFormValue(data, field));
      if (!value) {
        return false;
      }

      const target = value.toLowerCase();
      return !options.some((option) => normalizeText(option).toLowerCase() === target);
    });

    return normalizeCustomFields(derived);
  }

  function mergeFreeTextDropdownFields() {
    const merged = [];

    Array.prototype.forEach.call(arguments, (list) => {
      normalizeCustomFields(list).forEach((field) => {
        if (!merged.includes(field)) {
          merged.push(field);
        }
      });
    });

    return normalizeCustomFields(merged);
  }

  // Decide which dropdown fields to flag for human review on the dashboard.
  //
  // Preferred signal is value-based: a field is flagged only when its stored
  // value is NOT one of the known options. This avoids false positives when a
  // user typed a value that is actually a valid option (the capture-time
  // `customFields` metadata flags any typed value, even valid ones), and avoids
  // misses caused by browser-local option caches.
  //
  // When no option list is available for a field (e.g. the option file failed
  // to load), fall back to the capture-time metadata so behavior degrades
  // gracefully instead of showing nothing.
  function resolveFreeTextDropdownFields(data, optionsByField, metadataFields) {
    const metadata = normalizeCustomFields(metadataFields);
    const options = optionsByField && typeof optionsByField === "object" ? optionsByField : {};

    const flagged = DROPDOWN_OPTION_FIELDS.filter((field) => {
      const list = options[field];

      if (Array.isArray(list) && list.length > 0) {
        const value = normalizeText(getCubeRequestFormValue(data, field));
        if (!value) {
          return false;
        }

        const target = value.toLowerCase();
        return !list.some((option) => normalizeText(option).toLowerCase() === target);
      }

      return metadata.includes(field);
    });

    return normalizeCustomFields(flagged);
  }

  // For a form being promoted (e.g. set to "Ready"), return the free-text values
  // that should be added to the shared/canonical option lists, keyed by field.
  // A field is included only when it is currently flagged as free text and has a
  // non-empty value — i.e. a novel value worth promoting to a suggestion.
  function collectFlaggedDropdownValues(data, optionsByField, metadataFields) {
    const flagged = resolveFreeTextDropdownFields(data, optionsByField, metadataFields);
    const values = {};

    flagged.forEach((field) => {
      const value = normalizeText(getCubeRequestFormValue(data, field));
      if (value) {
        values[field] = value;
      }
    });

    return values;
  }

  // --- Shared dropdown option normalization ------------------------------
  // These back the get/add/save dropdown-option store in firestore.js so the
  // normalization rules are unit-testable. Trim, drop blanks, de-duplicate
  // case-insensitively (first occurrence wins, order preserved).
  function normalizeDropdownOptionList(list) {
    const seen = new Set();
    const result = [];
    (Array.isArray(list) ? list : []).forEach((entry) => {
      const value = normalizeText(entry);
      const key = value.toLowerCase();
      if (value && !seen.has(key)) {
        seen.add(key);
        result.push(value);
      }
    });
    return result;
  }

  // Read path: keep only known fields whose value is an array; normalize each.
  function readSharedDropdownOptions(data) {
    const options = {};
    if (!data || typeof data !== "object") {
      return options;
    }
    DROPDOWN_OPTION_FIELDS.forEach((field) => {
      if (Array.isArray(data[field])) {
        options[field] = normalizeDropdownOptionList(data[field]);
      }
    });
    return options;
  }

  // Append path: whitelist fields, accept a single value or an array, drop
  // fields that normalize to nothing. Returns { field: string[] }.
  function buildSharedDropdownAddValues(valuesByField) {
    const additions = {};
    if (!valuesByField || typeof valuesByField !== "object") {
      return additions;
    }
    DROPDOWN_OPTION_FIELDS.forEach((field) => {
      if (!(field in valuesByField)) {
        return;
      }
      const raw = valuesByField[field];
      const values = normalizeDropdownOptionList(Array.isArray(raw) ? raw : [raw]);
      if (values.length) {
        additions[field] = values;
      }
    });
    return additions;
  }

  // Replace path: whitelist fields with array values; normalize each list.
  function buildSharedDropdownSaveValues(optionsByField) {
    const clean = {};
    if (!optionsByField || typeof optionsByField !== "object") {
      return clean;
    }
    DROPDOWN_OPTION_FIELDS.forEach((field) => {
      if (Array.isArray(optionsByField[field])) {
        clean[field] = normalizeDropdownOptionList(optionsByField[field]);
      }
    });
    return clean;
  }

  function isRequestFieldFilled(field, value) {
    if (NUMBER_FIELDS.has(field)) {
      return typeof value === "number" && Number.isFinite(value);
    }

    return normalizeText(value) !== "";
  }

  function defaultFormFieldConfig() {
    return {
      requestFields: Object.fromEntries(FORM_FIELDS.map((field) => [field, true])),
      resultFields: Object.fromEntries(RESULT_FIELDS.map((field) => [field, true])),
      requestLabels: {},
      resultLabels: {},
      customRequestFields: [],
      showResultsSection: true
    };
  }

  function isValidCustomFieldId(id) {
    return typeof id === "string" &&
      CUSTOM_FIELD_ID_PATTERN.test(id) &&
      !RESERVED_FIELD_IDS.has(id);
  }

  function slugifyCustomFieldId(label) {
    const slug = normalizeText(label)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .slice(0, 32);

    if (!slug || !/^[a-z]/.test(slug)) {
      return "";
    }

    return slug;
  }

  function normalizeCustomFieldDefinition(raw) {
    if (!raw || typeof raw !== "object") {
      return null;
    }

    let id = normalizeText(raw.id);
    const label = normalizeText(raw.label);
    if (!id && label) {
      id = slugifyCustomFieldId(label);
    }

    if (!isValidCustomFieldId(id) || !label) {
      return null;
    }

    const type = CUSTOM_FIELD_TYPES.includes(raw.type) ? raw.type : "text";
    const formLabel = normalizeText(raw.formLabel);

    return {
      id,
      label,
      type,
      required: Boolean(raw.required),
      enabled: raw.enabled !== false,
      formLabel: formLabel || ""
    };
  }

  function normalizeCustomRequestFields(raw) {
    if (!Array.isArray(raw)) {
      return [];
    }

    const seen = new Set();
    const fields = [];

    raw.forEach((item) => {
      const def = normalizeCustomFieldDefinition(item);
      if (!def || seen.has(def.id)) {
        return;
      }

      seen.add(def.id);
      fields.push(def);
    });

    return fields.slice(0, MAX_CUSTOM_REQUEST_FIELDS);
  }

  function customFieldInputName(id) {
    return `custom__${id}`;
  }

  function getCustomFieldFormLabel(def) {
    return normalizeText(def.formLabel) || def.label || def.id;
  }

  function getCustomRequestFields(config) {
    return normalizeFormFieldConfig(config).customRequestFields;
  }

  function getEnabledCustomRequestFields(config) {
    return getCustomRequestFields(config).filter((def) => def.enabled !== false);
  }

  function normalizeLabelOverrides(rawLabels, fields, defaultLabels) {
    const labels = {};
    if (!rawLabels || typeof rawLabels !== "object") {
      return labels;
    }

    fields.forEach((field) => {
      const value = rawLabels[field];
      if (typeof value !== "string") {
        return;
      }

      const trimmed = value.trim();
      if (trimmed && trimmed !== (defaultLabels[field] || field)) {
        labels[field] = trimmed;
      }
    });

    return labels;
  }

  function normalizeFormFieldConfig(raw) {
    const defaults = defaultFormFieldConfig();
    if (!raw || typeof raw !== "object") {
      return defaults;
    }

    const requestFields = { ...defaults.requestFields };
    const resultFields = { ...defaults.resultFields };

    if (raw.requestFields && typeof raw.requestFields === "object") {
      FORM_FIELDS.forEach((field) => {
        if (typeof raw.requestFields[field] === "boolean") {
          requestFields[field] = raw.requestFields[field];
        }
      });
    }

    if (raw.resultFields && typeof raw.resultFields === "object") {
      RESULT_FIELDS.forEach((field) => {
        if (typeof raw.resultFields[field] === "boolean") {
          resultFields[field] = raw.resultFields[field];
        }
      });
    }

    return {
      requestFields,
      resultFields,
      requestLabels: normalizeLabelOverrides(raw.requestLabels, FORM_FIELDS, REQUEST_FIELD_LABELS),
      resultLabels: normalizeLabelOverrides(raw.resultLabels, RESULT_FIELDS, RESULT_FIELD_LABELS),
      customRequestFields: normalizeCustomRequestFields(raw.customRequestFields),
      showResultsSection: raw.showResultsSection !== false
    };
  }

  function getRequestFieldLabel(config, field) {
    const normalized = normalizeFormFieldConfig(config);
    return normalized.requestLabels[field] || REQUEST_FIELD_LABELS[field] || field;
  }

  function getResultFieldLabel(config, field) {
    const normalized = normalizeFormFieldConfig(config);
    return normalized.resultLabels[field] || RESULT_FIELD_LABELS[field] || field;
  }

  function getActiveRequiredFormFields(config) {
    const normalized = normalizeFormFieldConfig(config);
    return REQUIRED_FORM_FIELDS.filter((field) => normalized.requestFields[field] !== false);
  }

  function isRequestFieldEnabled(config, field) {
    return normalizeFormFieldConfig(config).requestFields[field] !== false;
  }

  function isResultFieldEnabled(config, field) {
    return normalizeFormFieldConfig(config).resultFields[field] !== false;
  }

  function findRequestFieldRow(form, field) {
    const control = form.elements[field];
    if (!control || typeof control.closest !== "function") {
      return null;
    }

    return control.closest(".field-row, .toggle-row, label");
  }

  function getRequestFieldStep(form, field) {
    const control = form.elements[field];
    if (!control || typeof control.closest !== "function") {
      return null;
    }

    const step = control.closest(".form-step");
    if (!step || !step.dataset.step) {
      return null;
    }

    return parseInt(step.dataset.step, 10);
  }

  function syncNativeFormConstraints(form, options) {
    if (!form) {
      return;
    }

    const activeStep = options && options.activeStep;
    const normalized = normalizeFormFieldConfig(options && options.config);
    const activeRequired = getActiveRequiredFormFields(options && options.config);

    FORM_FIELDS.forEach((field) => {
      const control = form.elements[field];
      if (!control || control.type === "checkbox") {
        return;
      }

      const enabled = normalized.requestFields[field] !== false;
      const fieldStep = getRequestFieldStep(form, field);
      const onActiveStep = activeStep == null || fieldStep == null || fieldStep === activeStep;
      const shouldRequire = enabled && activeRequired.includes(field) && onActiveStep;

      if (shouldRequire) {
        control.setAttribute("required", "");
      } else {
        control.removeAttribute("required");
      }
    });
  }

  function applyRequestFieldState(form, field, enabled) {
    const row = findRequestFieldRow(form, field);
    const control = form.elements[field];

    if (row) {
      row.hidden = !enabled;
      row.classList.toggle("field-disabled", !enabled);
    }

    if (!control) {
      return;
    }

    if (!enabled) {
      control.disabled = true;
      control.dataset.configDisabled = "true";
      control.removeAttribute("required");
      if (control.type === "checkbox") {
        control.checked = false;
      } else if (control.type !== "hidden") {
        control.value = "";
      }
      return;
    }

    delete control.dataset.configDisabled;
    if (control.type === "checkbox") {
      control.disabled = false;
      return;
    }

    control.disabled = false;
  }

  function applyResultColumnState(table, columnIndex, enabled) {
    const headerCell = table.querySelector(`thead th:nth-child(${columnIndex + 1})`);
    if (headerCell) {
      headerCell.hidden = !enabled;
      headerCell.classList.toggle("field-disabled", !enabled);
    }

    table.querySelectorAll("tbody tr").forEach((row) => {
      const cell = row.cells[columnIndex];
      if (!cell) {
        return;
      }

      cell.hidden = !enabled;
      cell.classList.toggle("field-disabled", !enabled);
      cell.querySelectorAll("input, select, textarea, button").forEach((input) => {
        input.disabled = !enabled;
        if (!enabled) {
          input.dataset.configDisabled = "true";
        } else {
          delete input.dataset.configDisabled;
        }
      });
    });
  }

  function applyResultFieldState(table, field, enabled) {
    const columnTrack = table.querySelector(`col[data-result-field="${field}"]`);
    if (columnTrack) {
      columnTrack.hidden = !enabled;
      columnTrack.classList.toggle("field-disabled", !enabled);
    }

    const markedCells = table.querySelectorAll(`[data-result-field="${field}"]`);
    if (markedCells.length) {
      markedCells.forEach((cell) => {
        cell.hidden = !enabled;
        cell.classList.toggle("field-disabled", !enabled);
        cell.querySelectorAll("input, select, textarea, button").forEach((input) => {
          input.disabled = !enabled;
          if (!enabled) {
            input.dataset.configDisabled = "true";
          } else {
            delete input.dataset.configDisabled;
          }
        });
      });
      return;
    }

    const index = RESULT_FIELDS.indexOf(field);
    if (index >= 0) {
      applyResultColumnState(table, index, enabled);
    }
  }

  function findRequestFieldLabelSpan(form, field) {
    const control = form.elements[field];
    if (!control || typeof control.closest !== "function") {
      return null;
    }

    const row = control.closest("label, .field-row");
    if (!row || typeof row.querySelector !== "function") {
      return null;
    }

    return row.querySelector("span");
  }

  function decoratedLabel(baseText, existingText) {
    const existing = String(existingText == null ? "" : existingText);
    const suffix = `${/\*/.test(existing) ? " *" : ""}${/:/.test(existing) ? " :" : ""}`;
    return `${baseText}${suffix}`;
  }

  function applyRequestFieldLabel(form, field, customLabel) {
    const span = findRequestFieldLabelSpan(form, field);
    if (!span) {
      return;
    }

    span.textContent = decoratedLabel(customLabel, span.textContent);
  }

  function applyResultFieldLabel(form, field, customLabel) {
    const header = form.querySelector(`thead th[data-result-field="${field}"]`);
    if (header) {
      header.textContent = customLabel;
    }

    form.querySelectorAll(`td[data-result-field="${field}"]`).forEach((cell) => {
      if (cell.hasAttribute("data-label")) {
        cell.setAttribute("data-label", customLabel);
      }
    });
  }

  function readCustomFieldControlValue(control, type) {
    if (!control) {
      return type === "checkbox" ? false : "";
    }

    if (type === "checkbox") {
      return Boolean(control.checked);
    }

    if (type === "number") {
      return normalizeValue("__customNumber", control.value);
    }

    return normalizeText(control.value);
  }

  function isCustomFieldValueFilled(type, value) {
    if (type === "checkbox") {
      return Boolean(value);
    }

    if (type === "number") {
      return typeof value === "number" && Number.isFinite(value);
    }

    return normalizeText(value) !== "";
  }

  function formatCustomFieldDisplayValue(def, value) {
    if (def.type === "checkbox") {
      return value ? "Yes" : "No";
    }

    if (value == null || value === "") {
      return "";
    }

    return String(value);
  }

  function customRequestFieldHtml(def) {
    const formLabel = getCustomFieldFormLabel(def);
    const requiredMark = def.required ? " *" : "";
    const inputName = customFieldInputName(def.id);
    const hidden = def.enabled === false ? " hidden" : "";
    const disabled = def.enabled === false ? " disabled" : "";
    const requiredAttr = def.required && def.enabled !== false ? " required" : "";
    const commonAttrs = ` name="${inputName}" data-custom-field-id="${def.id}" data-custom-field-type="${def.type}"${requiredAttr}${disabled}`;

    if (def.type === "checkbox") {
      return `
        <label class="field-row toggle-row custom-field-row" data-custom-field-row="${def.id}"${hidden}>
          <span>${formLabel}${requiredMark} :</span>
          <input type="checkbox"${commonAttrs}>
        </label>
      `;
    }

    if (def.type === "textarea") {
      return `
        <label class="field-row custom-field-row" data-custom-field-row="${def.id}"${hidden}>
          <span>${formLabel}${requiredMark} :</span>
          <textarea${commonAttrs}></textarea>
        </label>
      `;
    }

    const inputType = def.type === "number" || def.type === "date" ? def.type : "text";
    const extraAttrs = def.type === "number" ? ' min="0" step="1"' : "";

    return `
      <label class="field-row custom-field-row" data-custom-field-row="${def.id}"${hidden}>
        <span>${formLabel}${requiredMark} :</span>
        <input type="${inputType}"${commonAttrs}${extraAttrs}>
      </label>
    `;
  }

  function applyCustomRequestFields(form, config, values) {
    const container = form.querySelector("#customRequestFields, .custom-request-fields");
    if (!container) {
      return;
    }

    const normalized = normalizeFormFieldConfig(config);
    const valueMap = values && typeof values === "object" ? values : {};

    container.innerHTML = normalized.customRequestFields
      .map((def) => customRequestFieldHtml(def))
      .join("");

    normalized.customRequestFields.forEach((def) => {
      const control = form.querySelector(`[data-custom-field-id="${def.id}"]`);
      if (!control) {
        return;
      }

      const value = valueMap[def.id];
      if (def.type === "checkbox") {
        control.checked = Boolean(value);
      } else if (value != null && value !== "") {
        control.value = def.type === "date" ? String(value).slice(0, 10) : value;
      }

      if (def.enabled === false) {
        control.disabled = true;
        const row = control.closest(".custom-field-row");
        if (row) {
          row.hidden = true;
        }
        control.removeAttribute("required");
      }
    });
  }

  function collectExtraFields(form) {
    const extraFields = {};

    form.querySelectorAll("[data-custom-field-id]").forEach((control) => {
      const id = control.dataset.customFieldId;
      if (!id) {
        return;
      }

      extraFields[id] = readCustomFieldControlValue(control, control.dataset.customFieldType || "text");
    });

    return extraFields;
  }

  function normalizeStoredExtraFieldValue(def, value) {
    if (def.type === "checkbox") {
      return Boolean(value);
    }

    if (def.type === "number") {
      return normalizeValue("__customNumber", value);
    }

    return normalizeText(value);
  }

  function normalizeExtraFields(raw, config) {
    const defs = getCustomRequestFields(config);
    if (!defs.length) {
      return {};
    }

    const allowed = new Set(defs.map((def) => def.id));
    const source = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
    const extraFields = {};

    allowed.forEach((id) => {
      if (!(id in source)) {
        return;
      }

      const def = defs.find((item) => item.id === id);
      if (!def) {
        return;
      }

      extraFields[id] = normalizeStoredExtraFieldValue(def, source[id]);
    });

    return extraFields;
  }

  function validateExtraFields(extraFields, config) {
    const defs = getEnabledCustomRequestFields(config).filter((def) => def.required);
    const values = extraFields && typeof extraFields === "object" ? extraFields : {};
    const missingFieldKeys = defs
      .filter((def) => !isCustomFieldValueFilled(def.type, values[def.id]))
      .map((def) => def.id);
    const missingFields = missingFieldKeys.map((id) => {
      const def = defs.find((item) => item.id === id);
      return def ? def.label : id;
    });

    return {
      valid: missingFieldKeys.length === 0,
      missingFieldKeys,
      missingFields,
      message: missingFieldKeys.length
        ? `Please fill in all request details before submitting: ${missingFields.join(", ")}`
        : ""
    };
  }

  function getExtraFieldValue(data, id) {
    if (!data || !data.extraFields || typeof data.extraFields !== "object" || Array.isArray(data.extraFields)) {
      return "";
    }

    return data.extraFields[id];
  }

  function applyFieldLabels(form, config) {
    if (!form) {
      return normalizeFormFieldConfig(config);
    }

    const normalized = normalizeFormFieldConfig(config);

    FORM_FIELDS.forEach((field) => {
      const customLabel = normalized.requestLabels[field];
      if (customLabel) {
        applyRequestFieldLabel(form, field, customLabel);
      }
    });

    RESULT_FIELDS.forEach((field) => {
      const customLabel = normalized.resultLabels[field];
      if (customLabel) {
        applyResultFieldLabel(form, field, customLabel);
      }
    });

    return normalized;
  }

  function applyFormFieldConfig(form, config, options) {
    if (!form) {
      return normalizeFormFieldConfig(config);
    }

    const normalized = normalizeFormFieldConfig(config);

    FORM_FIELDS.forEach((field) => {
      applyRequestFieldState(form, field, normalized.requestFields[field] !== false);
    });

    const testItemControl = form.elements["testItem"];
    if (testItemControl) {
      testItemControl.value = FIXED_TEST_ITEM_VALUE;
      testItemControl.readOnly = true;
    }

    const showResults = normalized.showResultsSection !== false;
    const resultsStep = form.querySelector('.form-step[data-step="2"]');
    if (resultsStep) {
      resultsStep.hidden = !showResults;
    }
    const resultsStepIndicator = form.querySelector('.step-indicator[data-step="2"]');
    if (resultsStepIndicator) {
      resultsStepIndicator.hidden = !showResults;
    }
    form.querySelectorAll(".step-separator").forEach(function (sep) {
      sep.hidden = !showResults;
    });
    const resultsSection = form.querySelector(".results-section");
    if (resultsSection) {
      resultsSection.hidden = !showResults;
    }

    const table = form.querySelector(".results-table");
    if (table) {
      RESULT_FIELDS.forEach((field) => {
        applyResultFieldState(table, field, normalized.resultFields[field] !== false);
      });
    }

    applyFieldLabels(form, normalized);
    applyCustomRequestFields(form, normalized, options && options.extraFieldValues);

    syncNativeFormConstraints(form, {
      config: normalized,
      activeStep: options && options.activeStep
    });

    return normalized;
  }

  function syncFormFieldConfig(form, config, options) {
    return applyFormFieldConfig(form, config, options);
  }

  // Copy each REQUEST_FIELD_COPIES source into its target as the customer
  // types or picks a value: Grade → Grade Display (Concrete Grade → Report
  // Grade on the Digital and guided forms) and Supplier Of Concrete →
  // Supplier Of Concrete Display. A target that differs from the source is
  // the customer's own text: it is never overwritten, even when later source
  // edits pass through the same text. A target that is empty, or matches the
  // source, follows it.
  // Whether the target is the customer's own is decided when they type into
  // it and again whenever the source is focused, because loading a saved form
  // or remembered details sets values without events. Safe to call more than
  // once.
  function bindRequestFieldCopies(form) {
    if (!form || !form.elements) return;
    Object.keys(REQUEST_FIELD_COPIES).forEach(function (sourceName) {
      const source = form.elements[sourceName];
      const target = form.elements[REQUEST_FIELD_COPIES[sourceName]];
      if (!source || !target || !source.dataset ||
        source.dataset.cubesyncCopyBound === "true") {
        return;
      }
      source.dataset.cubesyncCopyBound = "true";

      let previous = source.value;
      let overridden = false;

      function readOverride() {
        overridden = target.value !== "" && target.value !== source.value;
      }

      function follow() {
        const value = source.value;
        if (!target.disabled && !target.readOnly &&
          (!target.value || (!overridden && target.value === previous))) {
          target.value = value;
        }
        previous = value;
      }

      readOverride();
      source.addEventListener("focus", function () {
        previous = source.value;
        readOverride();
      });
      source.addEventListener("input", follow);
      source.addEventListener("change", follow);
      // The copy is written without events, so input here is the customer's.
      target.addEventListener("input", readOverride);
      target.addEventListener("change", readOverride);
    });
  }

  function readLabelOverride(editorForm, inputName, defaultLabel) {
    const control = editorForm.elements[inputName];
    if (!control || typeof control.value !== "string") {
      return "";
    }

    const trimmed = control.value.trim();
    if (!trimmed || trimmed === defaultLabel) {
      return "";
    }

    return trimmed;
  }

  function readFormFieldConfigFromEditor(editorForm) {
    const config = defaultFormFieldConfig();

    const showResultsSectionControl = editorForm.elements["showResultsSection"];
    if (showResultsSectionControl) {
      config.showResultsSection = Boolean(showResultsSectionControl.checked);
    }

    FORM_FIELDS.forEach((field) => {
      const control = editorForm.elements[`request-${field}`];
      if (control) {
        config.requestFields[field] = Boolean(control.checked);
      }

      const customLabel = readLabelOverride(
        editorForm,
        `request-label-${field}`,
        REQUEST_FIELD_LABELS[field] || field
      );
      if (customLabel) {
        config.requestLabels[field] = customLabel;
      }
    });

    RESULT_FIELDS.forEach((field) => {
      const control = editorForm.elements[`result-${field}`];
      if (control) {
        config.resultFields[field] = Boolean(control.checked);
      }

      const customLabel = readLabelOverride(
        editorForm,
        `result-label-${field}`,
        RESULT_FIELD_LABELS[field] || field
      );
      if (customLabel) {
        config.resultLabels[field] = customLabel;
      }
    });

    const customRows = editorForm.querySelectorAll(".custom-field-editor");
    customRows.forEach((row) => {
      const idControl = row.querySelector('[name^="custom-field-id-"]');
      const labelControl = row.querySelector('[name^="custom-field-label-"]');
      const typeControl = row.querySelector('[name^="custom-field-type-"]');
      const requiredControl = row.querySelector('[name^="custom-field-required-"]');
      const enabledControl = row.querySelector('[name^="custom-field-enabled-"]');
      const formLabelControl = row.querySelector('[name^="custom-field-form-label-"]');

      const def = normalizeCustomFieldDefinition({
        id: idControl ? idControl.value : "",
        label: labelControl ? labelControl.value : "",
        type: typeControl ? typeControl.value : "text",
        required: requiredControl ? requiredControl.checked : false,
        enabled: enabledControl ? enabledControl.checked : true,
        formLabel: formLabelControl ? formLabelControl.value : ""
      });

      if (def) {
        config.customRequestFields.push(def);
      }
    });

    config.customRequestFields = normalizeCustomRequestFields(config.customRequestFields);

    return config;
  }

  function validateCubeRequestPayload(payload, config) {
    const requiredFields = config ? getActiveRequiredFormFields(config) : REQUIRED_FORM_FIELDS;
    const missingFieldKeys = requiredFields.filter((field) => !isRequestFieldFilled(field, payload[field]));
    const missingFields = missingFieldKeys.map((field) => REQUEST_FIELD_LABELS[field] || field);
    const extraValidation = config
      ? validateExtraFields(payload.extraFields || {}, config)
      : { valid: true, missingFieldKeys: [], missingFields: [], message: "" };

    const combinedMissingKeys = missingFieldKeys.concat(extraValidation.missingFieldKeys || []);
    const combinedMissingFields = missingFields.concat(extraValidation.missingFields || []);

    return {
      valid: combinedMissingKeys.length === 0,
      missingFieldKeys: combinedMissingKeys,
      missingFields: combinedMissingFields,
      message: combinedMissingKeys.length
        ? `Please fill in all request details before submitting: ${combinedMissingFields.join(", ")}`
        : ""
    };
  }

  function validateCubeRequestForm(form, config) {
    const payload = FORM_FIELDS.reduce((request, field) => {
      request[field] = readFormValue(form, field);
      return request;
    }, {});
    payload.extraFields = collectExtraFields(form);

    // Merge DOM-disabled state into config: if applyFormFieldConfig already
    // set data-config-disabled on an input (e.g. Firestore responded but the
    // async .then() hasn't updated activeFieldConfig yet), treat that field as
    // disabled for validation regardless of what config says.
    const normalized = normalizeFormFieldConfig(config);
    const requestFields = { ...normalized.requestFields };
    FORM_FIELDS.forEach(function (field) {
      const control = form.elements[field];
      if (control && control.dataset.configDisabled === "true") {
        requestFields[field] = false;
      }
    });
    const effectiveConfig = normalizeFormFieldConfig({ ...normalized, requestFields });

    return validateCubeRequestPayload(payload, effectiveConfig);
  }

  function buildCubeRequestFromForm(form) {
    const payload = FORM_FIELDS.reduce((request, field) => {
      request[field] = readFormValue(form, field);
      return request;
    }, {});

    applyLegacyRequestAliases(payload);
    payload.template = form.dataset.template || "Original";
    payload.status = payload.status || "Draft";
    payload.results = collectResultRows(form);
    payload.customFields = collectCustomFields(form);
    payload.extraFields = collectExtraFields(form);

    if (!Object.keys(payload.extraFields).length) {
      delete payload.extraFields;
    }

    return payload;
  }

  function firstTextValue(values) {
    for (const value of values) {
      const text = normalizeText(value);
      if (text) {
        return text;
      }
    }

    return "";
  }

  function applyLegacyRequestAliases(payload) {
    payload.internalDate = firstTextValue([payload.internalDate, payload.dateOfCast]);
    payload.projectCode = firstTextValue([payload.projectCode, payload.projectErp]);
    payload.reportNo = firstTextValue([payload.reportNo, payload.cubeJobNumber]);
    payload.client = firstTextValue([payload.client, payload.customerBilling, payload.clientNameOnReport]);
    payload.method = firstTextValue([payload.method, payload.testItem]);
    payload.project = firstTextValue([payload.project, payload.projectNameOnReport, payload.projectErp]);
    payload.dateTimeSampled = firstTextValue([payload.dateTimeSampled, payload.dateOfCast]);
    return payload;
  }

  const CUBE_REQUEST_UPDATE_FIELDS = [
    "internalDate",
    "projectCode",
    "reportNo",
    "client",
    "method",
    "project",
    "concreteGrade",
    "supplier",
    "locationRepresented",
    "additionalInformation",
    "dateTimeSampled",
    "slumpMeasured",
    "specimenSize",
    "slumpSpecified",
    "projectErp",
    "customerBilling",
    "projectNameOnReport",
    "clientNameOnReport",
    "contact",
    "enableManualCubeJobNumber",
    "cubeJobNumber",
    "quote",
    "testItem",
    "supplierDisplay",
    "dateOfCast",
    "reportGrade",
    "personInCharge",
    "managerInCharge",
    "customFields",
    "extraFields",
    "erpStatus",
    "rpaStatus",
    "template",
    "status",
    "results"
  ];

  function normalizeResultRowsForUpdate(results) {
    if (!Array.isArray(results)) {
      return [];
    }

    return results
      .map((row) => RESULT_FIELDS.reduce((normalized, field) => {
        normalized[field] = normalizeValue(field, row && row[field]);
        return normalized;
      }, {}))
      .filter(hasRowValue);
  }

  function sanitizeCubeRequestUpdatePayload(payload) {
    const clean = { ...payload };

    if ("customFields" in clean) {
      clean.customFields = normalizeCustomFields(clean.customFields);
    }

    if ("status" in clean) {
      clean.status = normalizeText(clean.status) || "Draft";
    }

    if ("template" in clean) {
      clean.template = normalizeText(clean.template) || "Original";
    }

    if ("enableManualCubeJobNumber" in clean) {
      clean.enableManualCubeJobNumber = Boolean(clean.enableManualCubeJobNumber);
    }

    if ("results" in clean) {
      clean.results = normalizeResultRowsForUpdate(clean.results);
    }

    if ("extraFields" in clean) {
      if (!clean.extraFields || typeof clean.extraFields !== "object" || Array.isArray(clean.extraFields)) {
        delete clean.extraFields;
      } else if (!Object.keys(clean.extraFields).length) {
        delete clean.extraFields;
      }
    }

    return clean;
  }

  function cubeRequestFieldValuesEqual(field, left, right) {
    if (field === "results") {
      return JSON.stringify(normalizeResultRowsForUpdate(left)) ===
        JSON.stringify(normalizeResultRowsForUpdate(right));
    }

    if (field === "customFields") {
      return JSON.stringify(normalizeCustomFields(left)) ===
        JSON.stringify(normalizeCustomFields(right));
    }

    if (field === "extraFields") {
      const leftMap = left && typeof left === "object" && !Array.isArray(left) ? left : {};
      const rightMap = right && typeof right === "object" && !Array.isArray(right) ? right : {};
      return JSON.stringify(leftMap) === JSON.stringify(rightMap);
    }

    if (NUMBER_FIELDS.has(field)) {
      const leftNumber = left == null || left === "" ? null : Number(left);
      const rightNumber = right == null || right === "" ? null : Number(right);

      if (leftNumber === null && rightNumber === null) {
        return true;
      }

      return leftNumber === rightNumber &&
        Number.isFinite(leftNumber) &&
        Number.isFinite(rightNumber);
    }

    if (CHECKBOX_FIELDS.has(field)) {
      return Boolean(left) === Boolean(right);
    }

    return normalizeText(left) === normalizeText(right);
  }

  function buildCubeRequestUpdatePatch(existing, payload) {
    const sanitized = sanitizeCubeRequestUpdatePayload(payload);
    const source = existing && typeof existing === "object" ? existing : {};
    const patch = {};

    CUBE_REQUEST_UPDATE_FIELDS.forEach((field) => {
      if (!(field in sanitized)) {
        return;
      }

      if (!cubeRequestFieldValuesEqual(field, source[field], sanitized[field])) {
        patch[field] = sanitized[field];
      }
    });

    return patch;
  }

  // --- Edit history changelog -------------------------------------------------
  // Legacy alias keys that mirror a canonical field. buildCubeRequestUpdatePatch
  // may include both (e.g. `customerBilling` and `client`); we log only the
  // canonical one so a single edit is not recorded twice.
  const EDIT_HISTORY_SKIP_FIELDS = new Set([
    "client",
    "project",
    "method",
    "reportNo",
    "projectCode",
    "internalDate",
    "dateTimeSampled",
    "grade"
  ]);

  // Business-critical fields that require a written reason before saving. Covers
  // both top-level request fields and per-row result fields.
  const EDIT_HISTORY_SENSITIVE_FIELDS = new Set([
    "customerBilling",
    "clientNameOnReport",
    "projectNameOnReport",
    "concreteGrade",
    "reportGrade",
    "cubeJobNumber",
    "barcode",
    "dateOfTest",
    "invoiceNumber"
  ]);

  // Previous-value resolution chains that mirror how dashboardEditToCubeRequest
  // derives each canonical field on save (e.g. clientNameOnReport falls through
  // to client and then customerBilling). Without matching the save derivation,
  // a record stored only under a legacy/related field would surface its
  // canonical sibling as a phantom change — and demand a reason for it.
  const EDIT_HISTORY_PREV_FALLBACKS = {
    customerBilling: ["customerBilling", "client"],
    clientNameOnReport: ["clientNameOnReport", "client", "customerBilling"],
    projectNameOnReport: ["projectNameOnReport", "project", "projectErp"],
    projectErp: ["projectErp", "projectCode"],
    cubeJobNumber: ["cubeJobNumber", "reportNo"],
    concreteGrade: ["concreteGrade", "grade"],
    reportGrade: ["reportGrade", "concreteGrade", "grade"],
    testItem: ["testItem", "method"],
    supplierDisplay: ["supplierDisplay", "supplier"],
    dateOfCast: ["dateOfCast", "internalDate", "dateTimeSampled"]
  };

  function editHistoryPreviousValue(existing, field) {
    if (CHECKBOX_FIELDS.has(field)) {
      return Boolean(existing[field]);
    }

    const chain = EDIT_HISTORY_PREV_FALLBACKS[field] || [field];
    for (const key of chain) {
      const candidate = existing[key];
      if (candidate !== undefined && candidate !== null && normalizeText(candidate) !== "") {
        return field === "dateOfCast" ? normalizeText(candidate).slice(0, 10) : candidate;
      }
    }
    return "";
  }

  function editHistoryDisplayName(field) {
    if (REQUEST_FIELD_LABELS[field]) {
      return REQUEST_FIELD_LABELS[field];
    }
    if (field === "status") {
      return "Status";
    }
    if (field === "template") {
      return "Template";
    }
    return field;
  }

  function editHistoryDataType(field) {
    if (NUMBER_FIELDS.has(field)) {
      return "number";
    }
    if (CHECKBOX_FIELDS.has(field)) {
      return "boolean";
    }
    if (field === "dateOfCast" || field === "resultDateOfCast" || field === "dateOfTest") {
      return "date";
    }
    return "text";
  }

  function formatEditHistoryValue(field, value) {
    if (CHECKBOX_FIELDS.has(field)) {
      return value ? "Yes" : "No";
    }
    if (editHistoryDataType(field) === "date") {
      return formatDate(value) || normalizeText(value);
    }
    return normalizeText(value);
  }

  function resultScalarsEqual(field, left, right) {
    if (NUMBER_FIELDS.has(field)) {
      const leftNumber = left == null || left === "" ? null : Number(left);
      const rightNumber = right == null || right === "" ? null : Number(right);
      if (leftNumber === null && rightNumber === null) {
        return true;
      }
      return leftNumber === rightNumber &&
        Number.isFinite(leftNumber) &&
        Number.isFinite(rightNumber);
    }
    return normalizeText(left) === normalizeText(right);
  }

  // Row-positional diff of the embedded results array. Each differing cell is a
  // separate change entry labelled "Set N · Field".
  function diffResultRows(previousResults, nextResults) {
    const prev = normalizeResultRowsForUpdate(previousResults);
    const next = normalizeResultRowsForUpdate(nextResults);
    const changes = [];
    const rowCount = Math.max(prev.length, next.length);

    for (let index = 0; index < rowCount; index += 1) {
      const before = prev[index] || {};
      const after = next[index] || {};

      RESULT_FIELDS.forEach((field) => {
        if (resultScalarsEqual(field, before[field], after[field])) {
          return;
        }
        changes.push({
          field,
          displayName: `Set ${index + 1} · ${RESULT_FIELD_LABELS[field] || field}`,
          previousValue: formatEditHistoryValue(field, before[field]),
          newValue: formatEditHistoryValue(field, after[field]),
          dataType: editHistoryDataType(field)
        });
      });
    }

    return changes;
  }

  // Turn the output of buildCubeRequestUpdatePatch into a human-readable list of
  // field changes for the edit-history changelog. Technical/complex fields
  // (custom/extra fields, ERP & RPA workflow flags, legacy aliases) are skipped.
  function buildEditHistoryChanges(existing, patch) {
    const source = existing && typeof existing === "object" ? existing : {};
    const changed = patch && typeof patch === "object" ? patch : {};
    const changes = [];

    Object.keys(changed).forEach((field) => {
      if (field === "results") {
        diffResultRows(source.results, changed.results).forEach((change) => {
          changes.push(change);
        });
        return;
      }

      if (EDIT_HISTORY_SKIP_FIELDS.has(field)) {
        return;
      }

      const isLoggableField = field in REQUEST_FIELD_LABELS ||
        field === "status" ||
        field === "template";
      if (!isLoggableField) {
        return;
      }

      // Resolve the previous value through the same legacy-alias fallbacks the
      // editor uses (e.g. customerBilling falls back to the stored `client`).
      // A record migrated from a legacy field surfaces the canonical field as
      // "changed" in the patch even when the user did not touch it; comparing
      // the effective previous value drops those phantom diffs so they neither
      // clutter the changelog nor trigger a spurious reason prompt.
      const effectiveOld = editHistoryPreviousValue(source, field);
      if (cubeRequestFieldValuesEqual(field, effectiveOld, changed[field])) {
        return;
      }

      changes.push({
        field,
        displayName: editHistoryDisplayName(field),
        previousValue: formatEditHistoryValue(field, effectiveOld),
        newValue: formatEditHistoryValue(field, changed[field]),
        dataType: editHistoryDataType(field)
      });
    });

    return changes;
  }

  function changesRequireReason(changes) {
    return Array.isArray(changes) &&
      changes.some((change) => EDIT_HISTORY_SENSITIVE_FIELDS.has(change && change.field));
  }

  function formatDate(value) {
    if (!value) {
      return "";
    }

    if (typeof value === "string") {
      return value.slice(0, 10);
    }

    if (typeof value.toDate === "function") {
      return value.toDate().toISOString().slice(0, 10);
    }

    if (value instanceof Date) {
      return value.toISOString().slice(0, 10);
    }

    return "";
  }

  function normalizeSetNo(value) {
    if (value == null || value === "") {
      return "";
    }
    const numeric = Number(value);
    if (Number.isInteger(numeric) && numeric >= 0) {
      return String(numeric);
    }
    const text = normalizeText(value);
    return text;
  }

  function resultRowSetNo(row) {
    return normalizeSetNo(row && row.setNo) || "1";
  }

  function groupResultRowsBySet(results) {
    if (!Array.isArray(results) || !results.length) {
      return [];
    }

    const bySet = new Map();
    results.forEach(function (row) {
      const setNo = resultRowSetNo(row);
      let group = bySet.get(setNo);
      if (!group) {
        group = { setNo: setNo, rows: [], sortKey: "", age: null };
        bySet.set(setNo, group);
      }
      group.rows.push(row);
      const testDate = row && row.dateOfTest ? normalizeText(row.dateOfTest).slice(0, 10) : "";
      if (testDate && (!group.sortKey || testDate < group.sortKey)) {
        group.sortKey = testDate;
      }
      const age = Number(row && row.age);
      if (Number.isInteger(age) && (group.age == null || age < group.age)) {
        group.age = age;
      }
    });

    return Array.from(bySet.values()).sort(function (a, b) {
      if (a.sortKey && b.sortKey && a.sortKey !== b.sortKey) {
        return a.sortKey < b.sortKey ? -1 : 1;
      }
      if (a.age != null && b.age != null && a.age !== b.age) {
        return a.age - b.age;
      }
      const aNum = Number(a.setNo);
      const bNum = Number(b.setNo);
      if (Number.isFinite(aNum) && Number.isFinite(bNum) && aNum !== bNum) {
        return aNum - bNum;
      }
      return String(a.setNo).localeCompare(String(b.setNo));
    });
  }

  function dashboardFormId(sourceRequestId, setNo) {
    return `${sourceRequestId}#set-${setNo}`;
  }

  function parseDashboardFormId(id) {
    const value = String(id == null ? "" : id);
    const match = /^(.*)#set-(.+)$/.exec(value);
    if (!match) {
      return { sourceRequestId: value, setNo: null };
    }
    return { sourceRequestId: match[1], setNo: match[2] };
  }

  function dashboardSourceRequestId(form) {
    if (!form) {
      return "";
    }
    if (form.sourceRequestId != null && form.sourceRequestId !== "") {
      return String(form.sourceRequestId);
    }
    if (form.id == null || form.id === "") {
      return "";
    }
    return parseDashboardFormId(form.id).sourceRequestId;
  }

  function uniqueDashboardFormsBySource(forms) {
    const seen = new Set();
    return (Array.isArray(forms) ? forms : []).filter(function (form) {
      const key = dashboardSourceRequestId(form);
      if (!key || seen.has(key)) {
        return false;
      }
      seen.add(key);
      return true;
    });
  }

  function filterResultsBySetNo(results, setNo) {
    if (!Array.isArray(results)) {
      return [];
    }
    const target = normalizeSetNo(setNo);
    if (!target) {
      return results.slice();
    }
    return results.filter(function (row) {
      return resultRowSetNo(row) === target;
    });
  }

  function reconstructCubeRequestFromDashboardForms(forms, sourceRequestId) {
    const sourceId = String(sourceRequestId == null ? "" : sourceRequestId);
    if (!sourceId) {
      return {};
    }
    const siblings = (Array.isArray(forms) ? forms : []).filter(function (form) {
      return dashboardSourceRequestId(form) === sourceId;
    });
    if (!siblings.length) {
      return {};
    }
    const base = Object.assign({}, siblings[0].raw || {});
    const results = [];
    siblings.forEach(function (form) {
      const rows = form && form.raw && Array.isArray(form.raw.results) ? form.raw.results : [];
      results.push.apply(results, rows);
    });
    base.results = results;
    return base;
  }

  function mergeResultSetIntoDocument(existingResults, setNo, editedRows) {
    const current = Array.isArray(existingResults) ? existingResults : [];
    const edited = Array.isArray(editedRows) ? editedRows : [];
    const target = normalizeSetNo(setNo) || "1";
    const nextEdited = edited.map(function (row) {
      const copy = Object.assign({}, row);
      const numeric = Number(target);
      copy.setNo = Number.isInteger(numeric) ? numeric : target;
      return copy;
    });

    const merged = [];
    let inserted = false;
    current.forEach(function (row) {
      if (resultRowSetNo(row) === target) {
        if (!inserted) {
          merged.push.apply(merged, nextEdited);
          inserted = true;
        }
      } else {
        merged.push(row);
      }
    });
    if (!inserted) {
      merged.push.apply(merged, nextEdited);
    }
    return merged;
  }

  function expandCubeRequestForDashboard(data, id) {
    const record = data && typeof data === "object" ? data : {};
    const groups = groupResultRowsBySet(record.results);
    if (groups.length <= 1) {
      const form = normalizeCubeRequestForDashboard(record, id);
      form.sourceRequestId = id;
      if (groups.length === 1) {
        form.setNo = groups[0].setNo;
      }
      return [form];
    }

    return groups.map(function (group) {
      const scoped = Object.assign({}, record, { results: group.rows });
      const form = normalizeCubeRequestForDashboard(scoped, dashboardFormId(id, group.setNo));
      form.sourceRequestId = id;
      form.setNo = group.setNo;
      const baseReport = form.reportNo || id;
      form.reportNo = `${baseReport} · Set ${group.setNo}`;
      return form;
    });
  }

  // --- Per-set RPA state ------------------------------------------------------
  // A multi-set request is one Firestore document, but every set is its own ERP
  // submission, so the RPA queue tracks each set's state in the `rpaSets` map:
  // { "<setNo>": { rpaStatus, erpStatus } }. The document-level rpaStatus /
  // erpStatus are rewritten as a roll-up of the sets (for metrics and
  // notifications) and stay the source of truth for documents that have no
  // `rpaSets` entries yet, such as requests queued before per-set tracking.
  const RPA_STATUS_DEFAULT = "Ready for Bot";
  const ERP_STATUS_DEFAULT = "Pending";
  const RPA_STATE_FIELDS = ["rpaStatus", "erpStatus"];

  // Keys are written as Firestore field-path segments (`rpaSets.<key>`), so keep
  // them to characters that never need escaping.
  function rpaSetKey(setNo) {
    return normalizeSetNo(setNo).replace(/[^A-Za-z0-9_-]/g, "_") || "1";
  }

  function rpaSetEntries(record) {
    const value = record && record.rpaSets;
    return value && typeof value === "object" && !Array.isArray(value) ? value : {};
  }

  function hasRpaSetEntry(entries, key) {
    const entry = entries[key];
    return Boolean(entry) && typeof entry === "object" && !Array.isArray(entry);
  }

  function rpaStateFromFields(source) {
    const fields = source && typeof source === "object" ? source : {};
    return {
      rpaStatus: normalizeText(fields.rpaStatus) || RPA_STATUS_DEFAULT,
      erpStatus: normalizeText(fields.erpStatus) || ERP_STATUS_DEFAULT
    };
  }

  // Effective RPA state of one set. Without per-set entries every set inherits
  // the document-level state; once any set has an entry, a set without one was
  // added later and starts fresh.
  function rpaStateForSet(record, setNo) {
    const entries = rpaSetEntries(record);
    if (setNo == null || setNo === "" || !Object.keys(entries).length) {
      return rpaStateFromFields(record);
    }
    return rpaStateFromFields(entries[rpaSetKey(setNo)]);
  }

  // Request-level summary of the set states. Disabled sets are ignored unless
  // every set is disabled; a request is only Submitted/Success once every
  // active set is, and In Progress/Processing while some are done or running.
  function rollUpRpaStates(states) {
    const list = (Array.isArray(states) ? states : []).map(rpaStateFromFields);
    if (!list.length) {
      return rpaStateFromFields(null);
    }

    const active = list.filter(function (state) {
      return state.rpaStatus !== "Disabled";
    });
    const pool = active.length ? active : list;
    const some = function (field, values) {
      return pool.some(function (state) { return values.includes(state[field]); });
    };
    const every = function (field, value) {
      return pool.every(function (state) { return state[field] === value; });
    };

    let rpaStatus = RPA_STATUS_DEFAULT;
    if (!active.length) {
      rpaStatus = "Disabled";
    } else if (some("rpaStatus", ["Failed"])) {
      rpaStatus = "Failed";
    } else if (every("rpaStatus", "Submitted to ERP")) {
      rpaStatus = "Submitted to ERP";
    } else if (some("rpaStatus", ["In Progress", "Submitted to ERP"])) {
      rpaStatus = "In Progress";
    }

    let erpStatus = ERP_STATUS_DEFAULT;
    if (some("erpStatus", ["Error"])) {
      erpStatus = "Error";
    } else if (every("erpStatus", "Success")) {
      erpStatus = "Success";
    } else if (some("erpStatus", ["Processing", "Success"])) {
      erpStatus = "Processing";
    }

    return { rpaStatus: rpaStatus, erpStatus: erpStatus };
  }

  // Firestore update applying `changesBySet` ({ "<setNo>": { rpaStatus?,
  // erpStatus? } }) to one request. Changed sets are written field by field;
  // other sets without an entry yet are written with their current state, so
  // the first per-set write on an older request keeps its siblings as they
  // were. The document-level fields are rewritten as the roll-up of every set.
  function buildRpaSetStatusUpdate(record, changesBySet) {
    const source = record && typeof record === "object" ? record : {};
    const entries = rpaSetEntries(source);
    const changes = {};
    Object.keys(changesBySet || {}).forEach(function (setNo) {
      const picked = {};
      RPA_STATE_FIELDS.forEach(function (field) {
        const value = normalizeText(changesBySet[setNo] && changesBySet[setNo][field]);
        if (value) {
          picked[field] = value;
        }
      });
      changes[rpaSetKey(setNo)] = picked;
    });

    const setNos = groupResultRowsBySet(source.results).map(function (group) {
      return group.setNo;
    });
    const update = {};
    const states = [];
    const seen = new Set();

    setNos.concat(Object.keys(changes)).forEach(function (setNo) {
      const key = rpaSetKey(setNo);
      if (seen.has(key)) {
        return;
      }
      seen.add(key);

      const current = rpaStateForSet(source, setNo);
      const change = changes[key];
      const next = change ? Object.assign({}, current, change) : current;
      states.push(next);

      if (!hasRpaSetEntry(entries, key)) {
        update[`rpaSets.${key}`] = next;
      } else if (change) {
        Object.keys(change).forEach(function (field) {
          update[`rpaSets.${key}.${field}`] = next[field];
        });
      }
    });

    return Object.assign(update, rollUpRpaStates(states));
  }

  // Apply a buildRpaSetStatusUpdate() result to an in-memory record, mirroring
  // how Firestore resolves the dotted `rpaSets.<key>[.<field>]` paths.
  function applyRpaSetStatusUpdate(record, update) {
    const next = Object.assign({}, record && typeof record === "object" ? record : {});
    const sets = Object.assign({}, rpaSetEntries(next));
    let touchedSets = false;
    Object.keys(update || {}).forEach(function (path) {
      const parts = path.split(".");
      if (parts[0] !== "rpaSets") {
        next[path] = update[path];
        return;
      }
      touchedSets = true;
      if (parts.length === 2) {
        sets[parts[1]] = Object.assign({}, update[path]);
      } else if (parts.length === 3) {
        sets[parts[1]] = Object.assign({}, sets[parts[1]], { [parts[2]]: update[path] });
      }
    });
    if (touchedSets) {
      next.rpaSets = sets;
    }
    return next;
  }

  // RPA queue rows: one per set (like the staff dashboard), with each set row's
  // raw rpaStatus / erpStatus replaced by that set's own state so the queue,
  // the view, and the CSV export all read the per-set value.
  function expandCubeRequestForRpa(data, id) {
    const record = data && typeof data === "object" ? data : {};
    return expandCubeRequestForDashboard(record, id).map(function (form) {
      if (parseDashboardFormId(form.id).setNo != null) {
        Object.assign(form.raw, rpaStateForSet(record, form.setNo));
      }
      return form;
    });
  }

  function normalizeCubeRequestForDashboard(data, id) {
    const customFields = normalizeCustomFields(data.customFields);

    return {
      id,
      reportNo: normalizeText(data.reportNo || data.cubeJobNumber || data.reportNumber),
      client: normalizeText(data.client || data.customerBilling || data.clientNameOnReport),
      project: normalizeText(data.project || data.projectNameOnReport || data.projectErp),
      template: normalizeText(data.template) || "Original",
      status: normalizeText(data.status) || "Draft",
      updatedAt: formatDate(data.updatedAt) || formatDate(data.internalDate) || formatDate(data.dateOfCast),
      grade: normalizeText(data.concreteGrade || data.reportGrade || data.grade),
      location: normalizeText(data.locationRepresented || data.location),
      notes: normalizeText(data.additionalInformation || data.notes),
      internalDate: formatDate(data.internalDate) || formatDate(data.dateOfCast),
      projectCode: normalizeText(data.projectCode || data.projectErp),
      method: normalizeText(data.method || data.testItem),
      supplier: normalizeText(data.supplier),
      dateTimeSampled: normalizeText(data.dateTimeSampled || data.dateOfCast),
      slumpMeasured: data.slumpMeasured,
      specimenSize: normalizeText(data.specimenSize),
      slumpSpecified: data.slumpSpecified,
      projectErp: normalizeText(data.projectErp || data.projectCode),
      customerBilling: normalizeText(data.customerBilling || data.client),
      projectNameReport: normalizeText(data.projectNameOnReport || data.projectNameReport || data.project),
      clientReport: normalizeText(data.clientNameOnReport || data.clientReport || data.client),
      contactPerson: normalizeText(data.contact || data.contactPerson),
      enableManualCubeJob: Boolean(data.enableManualCubeJobNumber || data.enableManualCubeJob),
      cubeJob: normalizeText(data.cubeJobNumber || data.cubeJob || data.reportNo),
      quote: normalizeText(data.quote),
      testItem: normalizeText(data.testItem || data.method),
      supplierDisplay: normalizeText(data.supplierDisplay || data.supplier),
      dateOfCast: formatDate(data.dateOfCast) || formatDate(data.internalDate),
      gradeFreeText: normalizeText(data.reportGrade || data.gradeFreeText),
      personInCharge: normalizeText(data.personInCharge),
      managerInCharge: normalizeText(data.managerInCharge),
      customFields,
      customFieldCount: customFields.length,
      extraFields: data.extraFields && typeof data.extraFields === "object" && !Array.isArray(data.extraFields) ? data.extraFields : {},
      raw: data
    };
  }

  function dashboardEditToCubeRequest(formData) {
    const value = (...names) => {
      for (const name of names) {
        const candidate = formData.get(name);
        if (candidate !== null && candidate !== undefined && normalizeText(candidate) !== "") {
          return candidate;
        }
      }

      return "";
    };

    const request = {
      reportNo: normalizeText(value("cubeJobNumber", "reportNo")),
      status: normalizeText(value("status")) || "Draft",
      client: normalizeText(value("customerBilling", "client", "clientNameOnReport")),
      project: normalizeText(value("projectNameOnReport", "project", "projectErp")),
      concreteGrade: normalizeText(value("concreteGrade", "grade")),
      template: normalizeText(value("template")) || "Original",
      locationRepresented: normalizeText(value("locationRepresented", "location")),
      additionalInformation: normalizeText(value("additionalInformation", "notes")),
      internalDate: normalizeText(value("dateOfCast", "internalDate")),
      projectCode: normalizeText(value("projectErp", "projectCode")),
      method: normalizeText(value("testItem", "method")),
      supplier: normalizeText(value("supplier")),
      dateTimeSampled: normalizeText(value("dateOfCast", "dateTimeSampled")),
      slumpMeasured: normalizeValue("slumpMeasured", formData.get("slumpMeasured")),
      specimenSize: normalizeText(formData.get("specimenSize")),
      slumpSpecified: normalizeValue("slumpSpecified", formData.get("slumpSpecified")),
      projectErp: normalizeText(value("projectErp", "projectCode")),
      customerBilling: normalizeText(value("customerBilling", "client")),
      projectNameOnReport: normalizeText(value("projectNameOnReport", "project")),
      clientNameOnReport: normalizeText(value("clientNameOnReport", "client")),
      contact: normalizeText(value("contact")),
      enableManualCubeJobNumber: formData.get("enableManualCubeJobNumber") != null,
      cubeJobNumber: normalizeText(value("cubeJobNumber", "reportNo")),
      quote: normalizeText(value("quote")),
      testItem: normalizeText(value("testItem", "method")),
      supplierDisplay: normalizeText(value("supplierDisplay", "supplier")),
      dateOfCast: normalizeText(value("dateOfCast", "internalDate", "dateTimeSampled")),
      reportGrade: normalizeText(value("reportGrade", "grade", "concreteGrade")),
      personInCharge: normalizeText(value("personInCharge")),
      managerInCharge: normalizeText(value("managerInCharge"))
    };

    request.reportNo = request.reportNo || request.cubeJobNumber;
    request.client = request.client || request.customerBilling || request.clientNameOnReport;
    request.project = request.project || request.projectNameOnReport || request.projectErp;
    request.concreteGrade = request.concreteGrade || request.reportGrade;
    request.internalDate = request.internalDate || request.dateOfCast;
    request.projectCode = request.projectCode || request.projectErp;
    request.method = request.method || request.testItem;
    request.dateTimeSampled = request.dateTimeSampled || request.dateOfCast;
    return request;
  }

  function getCubeRequestFormValue(data, field) {
    if (!data) return "";
    if (CHECKBOX_FIELDS.has(field)) {
      return Boolean(data[field]);
    }

    const fallbackFields = FORM_FIELD_FALLBACKS[field] || [field];
    for (const fallbackField of fallbackFields) {
      const value = data[fallbackField];
      if (value !== undefined && value !== null && normalizeText(value) !== "") {
        return field === "dateOfCast" ? normalizeText(value).slice(0, 10) : value;
      }
    }

    return "";
  }

  const SENSITIVE_CLIENT_KEYS = new Set([
    "password", "token", "apikey", "secret", "privatekey", "authorization", "auth",
    "recaptchatoken", "idtoken", "bearer", "creditcard", "payment", "email", "phone",
    "contact", "address", "customerbilling", "clientnameonreport", "projectnameonreport",
    "barcode", "payload", "body"
  ]);

  function sanitizeClientData(data) {
    const seen = new WeakSet();

    function sanitizeString(value) {
      const redacted = value
        .replace(/(bearer\s+)[^\s,;]+/gi, "$1[REDACTED]")
        .replace(/([?&](?:token|secret|api[_-]?key|authorization)=)[^&\s]+/gi, "$1[REDACTED]")
        .replace(/\beyJ[a-zA-Z0-9_-]+\.[a-zA-Z0-9_-]+\.[a-zA-Z0-9_-]+\b/g, "[REDACTED_JWT]")
        .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, "[REDACTED_EMAIL]");
      return redacted.length > 1000 ? `${redacted.slice(0, 1000)}…[truncated]` : redacted;
    }

    function walk(value, depth) {
      if (value === null || value === undefined) return value;
      if (typeof value === "string") {
        return sanitizeString(value);
      }
      if (typeof value === "number" || typeof value === "boolean") return value;
      if (typeof value === "bigint") return String(value);
      if (typeof value !== "object") return String(value);
      if (depth >= 6) return "[MAX_DEPTH]";
      if (seen.has(value)) return "[CIRCULAR]";
      seen.add(value);

      if (value instanceof Error) {
        return walk({ name: value.name, code: value.code, message: value.message }, depth + 1);
      }
      if (value instanceof Date) return value.toISOString();
      if (Array.isArray(value)) {
        const clean = value.slice(0, 50).map((entry) => walk(entry, depth + 1));
        if (value.length > 50) clean.push(`[${value.length - 50} more items]`);
        return clean;
      }

      const clean = {};
      for (const [key, val] of Object.entries(value).slice(0, 100)) {
        const normalizedKey = key.toLowerCase().replace(/[^a-z0-9]/g, "");
        const isSensitive =
          SENSITIVE_CLIENT_KEYS.has(normalizedKey) ||
          normalizedKey.includes("password") ||
          normalizedKey.includes("token") ||
          normalizedKey.includes("secret") ||
          normalizedKey.includes("privatekey") ||
          normalizedKey.includes("apikey");
        clean[key] = isSensitive ? "[REDACTED]" : walk(val, depth + 1);
      }
      return clean;
    }

    return walk(data, 0);
  }

  function createClientCorrelationId(prefix = "client") {
    let identifier = "";
    try {
      const cryptoApi = typeof globalThis !== "undefined" && globalThis.crypto;
      if (cryptoApi && typeof cryptoApi.randomUUID === "function") {
        identifier = cryptoApi.randomUUID();
      }
    } catch {
      // Fall through to the non-cryptographic observability identifier.
    }
    if (!identifier) {
      identifier = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
    }
    return `${String(prefix || "client").replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 24) || "client"}-${identifier}`;
  }

  const clientSessionId = createClientCorrelationId("session");

  function normalizeClientError(error) {
    if (!error) return undefined;
    if (typeof error === "string") {
      return { name: "Error", message: sanitizeClientData(error) };
    }
    return sanitizeClientData({
      name: error.name || "Error",
      code: error.code,
      message: error.message || String(error)
    });
  }

  function normalizeClientLogNumber(value) {
    const number = Number(value);
    return Number.isFinite(number) && number >= 0 ? Math.round(number) : undefined;
  }

  function logClientEvent(context) {
    if (typeof console === "undefined") return;
    const status = context.status || "info";
    const level = context.level || (status === "failed" ? "error" : status === "warning" ? "warn" : "info");
    const feature = context.feature || "ClientGeneral";
    const operation = context.operation || "unknown";
    const errorCorrelationId = context.error && context.error.correlationId;
    const payload = {
      schemaVersion: 1,
      timestamp: new Date().toISOString(),
      level,
      source: "client",
      event: context.event || `${feature}.${operation}`,
      message: context.message || `${feature} ${operation} ${status}`,
      feature,
      functionName: context.functionName || "unknown",
      operation,
      status,
      category: context.category || "General",
      route: context.route || (typeof location !== "undefined" ? location.pathname : undefined),
      sessionId: clientSessionId,
      correlationId: context.correlationId || errorCorrelationId || undefined,
      httpStatus: normalizeClientLogNumber(context.httpStatus !== undefined ? context.httpStatus : context.error && context.error.httpStatus),
      durationMs: normalizeClientLogNumber(context.durationMs),
      online: typeof navigator !== "undefined" && typeof navigator.onLine === "boolean" ? navigator.onLine : undefined,
      safeId: context.safeId || context.recordId || undefined,
      userAction: context.userAction || undefined,
      validationRule: context.validationRule || undefined,
      systemStep: context.systemStep || undefined,
      expected: context.expected !== undefined ? sanitizeClientData(context.expected) : undefined,
      actual: context.actual !== undefined ? sanitizeClientData(context.actual) : undefined,
      metadata: context.metadata !== undefined ? sanitizeClientData(context.metadata) : undefined,
      error: normalizeClientError(context.error)
    };
    Object.keys(payload).forEach((k) => payload[k] === undefined && delete payload[k]);
    const line = JSON.stringify(payload);
    if (level === "error") {
      if (typeof console.error === "function") console.error(line);
    } else if (level === "warn") {
      if (typeof console.warn === "function") console.warn(line);
    } else {
      if (typeof console.log === "function") console.log(line);
    }
    return payload;
  }

  const observedErrorTargets = new WeakSet();

  function resourcePathForLog(target, root) {
    const raw = target && (target.src || target.href) || "";
    if (!raw) return undefined;
    try {
      return new URL(raw, root && root.location && root.location.href || undefined).pathname;
    } catch {
      return String(raw).split(/[?#]/)[0].slice(0, 500);
    }
  }

  function installGlobalErrorHandlers(target) {
    if (!target || typeof target.addEventListener !== "function" || observedErrorTargets.has(target)) {
      return false;
    }
    observedErrorTargets.add(target);

    target.addEventListener("error", function (event) {
      const resourceTarget = event && event.target && event.target !== target ? event.target : null;
      logClientEvent({
        feature: "ClientRuntime",
        functionName: "globalErrorHandler",
        operation: resourceTarget ? "resourceLoad" : "uncaughtError",
        status: "failed",
        category: resourceTarget ? "ResourceLoad" : "UnhandledError",
        metadata: resourceTarget ? {
          resourceTag: resourceTarget.tagName || undefined,
          resourcePath: resourcePathForLog(resourceTarget, target)
        } : {
          line: event && event.lineno,
          column: event && event.colno,
          sourcePath: event && event.filename ? resourcePathForLog({ src: event.filename }, target) : undefined
        },
        error: event && (event.error || event.message) || "Unknown client error"
      });
    }, true);

    target.addEventListener("unhandledrejection", function (event) {
      logClientEvent({
        feature: "ClientRuntime",
        functionName: "globalErrorHandler",
        operation: "unhandledPromiseRejection",
        status: "failed",
        category: "UnhandledPromiseRejection",
        error: event && event.reason || "Unhandled promise rejection"
      });
    });
    return true;
  }

  // Firestore enforces a set of hard limits that all surface as ordinary write
  // failures. The most treacherous is the security-rules budget: Firestore
  // evaluates at most 1,000 rule expressions per request and rejects anything
  // over the cap with the SAME `permission-denied` error as a genuine rule
  // failure (see documentation/firestore-rules-expression-limit-postmortem.md).
  // A save that fails only when several fields change at once — while the same
  // fields saved one at a time succeed — is the classic signature. Without the
  // classification below, that cap hit is indistinguishable from an auth
  // problem and sends every future debugger down the wrong path.
  const FIRESTORE_LIMIT_HINTS = {
    FirestoreRulesExpressionCap:
      "Firestore evaluates at most 1,000 security-rule expressions per request " +
      "and denies anything over the cap with the same permission error as a " +
      "real rule failure. See documentation/firestore-rules-expression-limit-postmortem.md.",
    FirestoreRulesExpressionCapSuspected:
      "A multi-field write was denied while the account is allowed to write. " +
      "This is the classic signature of exceeding Firestore's 1,000-expression " +
      "security-rule cap rather than a genuine access denial. Try saving fewer " +
      "fields at once and see documentation/firestore-rules-expression-limit-postmortem.md.",
    FirestoreDocumentTooLarge:
      "A Firestore document cannot exceed 1 MiB (1,048,576 bytes). Reduce the " +
      "number or size of result rows / extra fields on this record.",
    FirestoreValueTooLarge:
      "A single field value exceeds a Firestore size limit (e.g. 1,500 bytes " +
      "for an indexed string). Shorten the value.",
    FirestoreQuotaExhausted:
      "Firestore write quota or rate was exhausted. Retry after a short backoff.",
    FirestoreUnavailable:
      "Firestore was temporarily unavailable or the request timed out. Retry."
  };

  // Substrings the emulator (and, when present, the backend) attach to a
  // cap-exceeded denial. Detecting them is definitive; production often strips
  // the detail, in which case we fall back to the multi-field heuristic below.
  function messageSignalsExpressionCap(lowerMessage) {
    return (
      lowerMessage.includes("maximum of 1000 expressions") ||
      lowerMessage.includes("maximum of 1,000 expressions") ||
      (lowerMessage.includes("expressions to evaluate") &&
        lowerMessage.includes("maximum"))
    );
  }

  // Classify a Firestore write failure against the platform's hard limits.
  // `meta` carries what the caller knows that the error object does not:
  //   - changedFieldCount: number of fields in the write (multi-field = cap risk)
  //   - allowlistedUser:   true when the signed-in account is permitted to write
  //   - operation:         e.g. "updateCubeRequest" (for observability only)
  // Returns null when the error is not a recognizable Firestore-limit failure,
  // so callers can fall through to their generic handling.
  function classifyFirestoreError(err, meta = {}) {
    if (!err) return null;
    const code = String((err && err.code) || "").trim().toLowerCase();
    const message = String(
      (typeof err === "string" ? err : err && err.message) || ""
    ).trim();
    const lowerMessage = message.toLowerCase();

    const build = (category, tone) => ({
      category,
      tone,
      likelyExpressionCap:
        category === "FirestoreRulesExpressionCap" ||
        category === "FirestoreRulesExpressionCapSuspected",
      hint: FIRESTORE_LIMIT_HINTS[category] || "",
      code: code || undefined,
      message
    });

    // 1. Definitive expression-cap signal from the rules engine.
    if (messageSignalsExpressionCap(lowerMessage)) {
      return build("FirestoreRulesExpressionCap", "error");
    }

    // 2. Document / value size limits (reported as invalid-argument).
    if (
      code === "invalid-argument" ||
      lowerMessage.includes("invalid-argument") ||
      lowerMessage.includes("bytes") ||
      lowerMessage.includes("maximum size")
    ) {
      if (
        lowerMessage.includes("1048576") ||
        lowerMessage.includes("1048487") ||
        lowerMessage.includes("longer than") ||
        lowerMessage.includes("document") ||
        lowerMessage.includes("maximum size")
      ) {
        return build("FirestoreDocumentTooLarge", "error");
      }
      if (lowerMessage.includes("1500") || lowerMessage.includes("index")) {
        return build("FirestoreValueTooLarge", "error");
      }
    }

    // 3. Permission denied — the ambiguous case. A genuine auth failure and a
    //    silent expression-cap hit are the same code/message on the client, so
    //    use the caller's context to tell them apart: a multi-field write from
    //    an allowed account that still gets denied is almost certainly the cap.
    if (code === "permission-denied" || code === "unauthenticated") {
      const changedFieldCount = Number(meta.changedFieldCount) || 0;
      const suspectCap =
        code === "permission-denied" &&
        meta.allowlistedUser === true &&
        changedFieldCount >= 2;
      if (suspectCap) {
        return build("FirestoreRulesExpressionCapSuspected", "error");
      }
      return build("FirestorePermissionDenied", "warning");
    }

    // 4. Quota / rate limits.
    if (code === "resource-exhausted" || lowerMessage.includes("quota")) {
      return build("FirestoreQuotaExhausted", "error");
    }

    // 5. Transient backend / deadline issues.
    if (
      code === "unavailable" ||
      code === "deadline-exceeded" ||
      code === "internal" ||
      lowerMessage.includes("service unavailable")
    ) {
      return build("FirestoreUnavailable", "error");
    }

    return null;
  }

  function formatClientError(err, fallbackMessage = "Something went wrong. Please try again.") {
    if (!err) return fallbackMessage;
    const msg = typeof err === "string" ? err : err.message || "";
    if (msg.includes("Failed to fetch") || msg.includes("NetworkError") || msg.includes("ERR_INTERNET_DISCONNECTED") || msg.includes("Load failed")) {
      return "Unable to connect to server. Please check your network connection and try again.";
    }
    const limit = classifyFirestoreError(err);
    if (limit) {
      if (limit.likelyExpressionCap) {
        return "This save was blocked. The edit may exceed Firestore's security-rule " +
          "size limit — try saving fewer fields at once, then retry.";
      }
      if (limit.category === "FirestoreDocumentTooLarge") {
        return "This record is too large to save. Remove some result rows or extra " +
          "fields and try again.";
      }
      if (limit.category === "FirestoreQuotaExhausted" || limit.category === "FirestoreUnavailable") {
        return "The request did not complete. Please retry in a moment.";
      }
    }
    if (!msg) return fallbackMessage;
    return msg;
  }

  const Observability = {
    sanitizeClientData,
    createClientCorrelationId,
    logClientEvent,
    installGlobalErrorHandlers,
    formatClientError,
    classifyFirestoreError,
    FIRESTORE_LIMIT_HINTS
  };

  return {
    COLLECTION_NAME,
    SETTINGS_COLLECTION,
    FORM_FIELD_CONFIG_DOC_ID,
    FORM_FIELD_CONFIG_STORAGE_KEY,
    FORM_FIELDS,
    REQUIRED_FORM_FIELDS,
    RESULT_FIELDS,
    DROPDOWN_OPTION_FIELDS,
    REQUEST_FIELD_LABELS,
    RESULT_FIELD_LABELS,
    CUSTOM_FIELD_TYPES,
    MAX_CUSTOM_REQUEST_FIELDS,
    defaultFormFieldConfig,
    normalizeFormFieldConfig,
    normalizeCustomFieldDefinition,
    normalizeCustomRequestFields,
    isValidCustomFieldId,
    customFieldInputName,
    getCustomFieldFormLabel,
    getCustomRequestFields,
    getEnabledCustomRequestFields,
    customRequestFieldHtml,
    applyCustomRequestFields,
    collectExtraFields,
    normalizeExtraFields,
    validateExtraFields,
    formatCustomFieldDisplayValue,
    getExtraFieldValue,
    getActiveRequiredFormFields,
    isRequestFieldEnabled,
    isResultFieldEnabled,
    getRequestFieldLabel,
    getResultFieldLabel,
    applyFieldLabels,
    applyFormFieldConfig,
    syncNativeFormConstraints,
    syncFormFieldConfig,
    REQUEST_FIELD_COPIES,
    bindRequestFieldCopies,
    getRequestFieldStep,
    readFormFieldConfigFromEditor,
    applyFreeTextFlags,
    isDropdownFreeTextField,
    deriveFreeTextDropdownFields,
    mergeFreeTextDropdownFields,
    resolveFreeTextDropdownFields,
    collectFlaggedDropdownValues,
    normalizeDropdownOptionList,
    readSharedDropdownOptions,
    buildSharedDropdownAddValues,
    buildSharedDropdownSaveValues,
    collectCustomFields,
    isRequestFieldFilled,
    FIXED_TEST_ITEM_VALUE,
    getDefaultCastDate,
    validateCubeRequestForm,
    validateCubeRequestPayload,
    buildCubeRequestFromForm,
    dashboardEditToCubeRequest,
    getCubeRequestFormValue,
    normalizeCubeRequestForDashboard,
    normalizeSetNo,
    resultRowSetNo,
    groupResultRowsBySet,
    parseDashboardFormId,
    dashboardSourceRequestId,
    uniqueDashboardFormsBySource,
    filterResultsBySetNo,
    reconstructCubeRequestFromDashboardForms,
    mergeResultSetIntoDocument,
    expandCubeRequestForDashboard,
    rpaSetKey,
    rpaStateForSet,
    rollUpRpaStates,
    buildRpaSetStatusUpdate,
    applyRpaSetStatusUpdate,
    expandCubeRequestForRpa,
    CUBE_REQUEST_UPDATE_FIELDS,
    sanitizeCubeRequestUpdatePayload,
    buildCubeRequestUpdatePatch,
    EDIT_HISTORY_SENSITIVE_FIELDS,
    buildEditHistoryChanges,
    changesRequireReason,
    Observability
  };
});
