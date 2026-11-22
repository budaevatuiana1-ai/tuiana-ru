"use strict";

const form = document.querySelector("#brief-form");
const steps = [...form.querySelectorAll(".step")];
const back = document.querySelector("#back");
const next = document.querySelector("#next");
const saveStatus = document.querySelector("#save-status");
const saveWarning = document.querySelector("#save-warning");
const storageKey = "website-brief-builder:draft";
const fields = [...form.querySelectorAll("input[name], textarea[name]")];
let currentStep = 0;
let storageBlocked = false;
let resultVisible = false;
let restoredResult = false;
let briefText = "";

const saveHelpButton = document.querySelector("#save-help-button");
const saveHelp = document.querySelector("#save-help");

function closeSaveHelp(restoreFocus = false) {
  saveHelp.hidden = true;
  saveHelpButton.setAttribute("aria-expanded", "false");
  if (restoreFocus) saveHelpButton.focus();
}

function positionSaveHelp() {
  if (saveHelp.hidden) return;
  const anchor = saveHelpButton.getBoundingClientRect();
  const margin = 8;
  if (anchor.bottom <= 0 || anchor.top >= window.innerHeight) {
    closeSaveHelp();
    return;
  }
  const below = Math.max(0, window.innerHeight - anchor.bottom - margin * 2);
  const above = Math.max(0, anchor.top - margin * 2);
  saveHelp.style.maxHeight = `${Math.max(below, above)}px`;
  const box = saveHelp.getBoundingClientRect();
  const placeAbove = box.height > below && above > below;
  const top = placeAbove ? anchor.top - margin - box.height : anchor.bottom + margin;
  const left = Math.max(margin, Math.min(anchor.right - box.width, window.innerWidth - box.width - margin));
  saveHelp.style.left = `${left}px`;
  saveHelp.style.top = `${top}px`;
}

saveHelpButton.addEventListener("click", () => {
  if (!saveHelp.hidden) {
    closeSaveHelp();
  } else {
    saveHelp.hidden = false;
    saveHelpButton.setAttribute("aria-expanded", "true");
    positionSaveHelp();
  }
});
document.querySelector("#save-help-close").addEventListener("click", () => closeSaveHelp(true));
document.addEventListener("click", event => {
  if (!saveHelp.hidden && !saveHelp.contains(event.target) && !saveHelpButton.contains(event.target)) closeSaveHelp();
});
document.addEventListener("keydown", event => {
  if (event.key === "Escape" && !saveHelp.hidden) {
    event.preventDefault();
    closeSaveHelp(true);
  }
});
window.addEventListener("resize", positionSaveHelp);
window.addEventListener("scroll", positionSaveHelp, { passive: true });

function updateSaveStatus(message, warning = false) {
  saveStatus.textContent = warning ? "" : message;
  saveWarning.textContent = warning ? message : "";
  saveWarning.hidden = !warning;
}

function collectAnswers() {
  const answers = {};
  fields.forEach(field => {
    if (field.type === "checkbox") {
      if (!answers[field.name]) answers[field.name] = [];
      if (field.checked) answers[field.name].push(field.value);
    } else if (field.type === "radio") {
      if (!(field.name in answers)) answers[field.name] = null;
      if (field.checked) answers[field.name] = field.value;
    } else {
      answers[field.name] = field.value;
    }
  });
  return answers;
}

function validDraft(draft) {
  if (!draft || typeof draft !== "object" || draft.version !== 5 ||
      (draft.view !== undefined && draft.view !== "form" && draft.view !== "result") ||
      !Number.isInteger(draft.step) || draft.step < 0 || draft.step >= steps.length ||
      !draft.answers || typeof draft.answers !== "object" || Array.isArray(draft.answers)) return false;
  const expected = collectAnswers();
  const keys = Object.keys(expected);
  if (Object.keys(draft.answers).length !== keys.length) return false;
  return keys.every(name => {
    if (!Object.hasOwn(draft.answers, name)) return false;
    const options = fields.filter(field => field.name === name);
    const value = draft.answers[name];
    if (options[0].type === "checkbox") {
      if (!Array.isArray(value) || new Set(value).size !== value.length ||
          !value.every(item => typeof item === "string" && options.some(option => option.value === item))) return false;
      return !value.some(item => item === "unknown" || item === "none") || value.length === 1;
    }
    if (options[0].type === "radio") {
      return value === null || (typeof value === "string" && options.some(option => option.value === value));
    }
    if (typeof value !== "string") return false;
    if (options[0].type === "date" && value) {
      const probe = document.createElement("input");
      probe.type = "date";
      probe.value = value;
      return probe.value === value;
    }
    return true;
  });
}

function saveDraft() {
  if (storageBlocked) return;
  try {
    localStorage.setItem(storageKey, JSON.stringify({ version: 5, step: currentStep, view: resultVisible ? "result" : "form", answers: collectAnswers() }));
    updateSaveStatus("✓ Сохранено");
  } catch {
    updateSaveStatus("Не удалось сохранить черновик. Вы можете продолжить заполнение, но\u00A0после закрытия страницы ответы могут потеряться.", true);
  }
}

function restoreDraft() {
  let raw;
  try {
    raw = localStorage.getItem(storageKey);
  } catch {
    storageBlocked = true;
    updateSaveStatus("Не удалось прочитать локальный черновик. Вы можете продолжить заполнение, но\u00A0сохранение не гарантируется.", true);
    return 0;
  }
  if (raw === null) {
    updateSaveStatus("Ещё не сохранено");
    return 0;
  }
  try {
    const draft = JSON.parse(raw);
    if (draft && draft.version === 1 && draft.answers && typeof draft.answers === "object" &&
        !Array.isArray(draft.answers) && !Object.hasOwn(draft.answers, "bookingMode")) {
      draft.answers.bookingMode = null;
      draft.version = 2;
    }
    if (draft && draft.version === 2 && draft.answers && typeof draft.answers === "object" &&
        !Array.isArray(draft.answers) && !Object.hasOwn(draft.answers, "budgetMode") &&
        typeof draft.answers.budget === "string") {
      draft.answers.budgetMode = null;
      draft.version = 3;
    }
    if (draft && draft.version === 3 && draft.answers && typeof draft.answers === "object" &&
        !Array.isArray(draft.answers) && !Object.hasOwn(draft.answers, "legacyBudget") &&
        typeof draft.answers.budget === "string") {
      const needsReview = draft.answers.budget.trim() &&
        (draft.answers.budgetMode === null || draft.answers.budgetMode === "known");
      draft.answers.legacyBudget = needsReview ? draft.answers.budget : "";
      if (needsReview) draft.answers.budgetMode = null;
      draft.version = 4;
    }
    if (draft && draft.version === 4 && draft.answers && typeof draft.answers === "object" &&
        !Array.isArray(draft.answers) && !Object.hasOwn(draft.answers, "sitePlan")) {
      draft.answers.sitePlan = null;
      draft.version = 5;
    }
    if (!validDraft(draft)) throw new Error("Invalid draft");
    restoredResult = draft.view === "result";
    fields.forEach(field => {
      const value = draft.answers[field.name];
      if (field.type === "checkbox") field.checked = value.includes(field.value);
      else if (field.type === "radio") field.checked = value === field.value;
      else field.value = value;
    });
    updateSaveStatus("Черновик восстановлен");
    return draft.step;
  } catch {
    storageBlocked = true;
    updateSaveStatus("Черновик повреждён или создан другой версией приложения. Чтобы начать заново, воспользуйтесь кнопкой «Начать заново». До\u00A0этого новый черновик не сохраняется.", true);
    return 0;
  }
}

function showStep(index, focusHeading = true) {
  currentStep = index;
  steps.forEach((step, position) => { step.hidden = position !== index; });
  back.hidden = index === 0;
  next.hidden = false;
  next.textContent = index === steps.length - 1 ? "Получить бриф" : "Далее";
  document.querySelector("#progress-text").textContent = `Шаг ${index + 1} из\u00A0${steps.length}`;
  document.querySelector("#progress-bar").style.width = `${(index + 1) / steps.length * 100}%`;
  if (focusHeading) steps[index].querySelector("h2").focus();
}

function setError(input, error, message) {
  error.textContent = message;
  if (message) input.setAttribute("aria-invalid", "true");
  else input.removeAttribute("aria-invalid");
}

function syncConditionals() {
  const hasSite = form.querySelector('[name="hasSite"][value="yes"]').checked;
  document.querySelector("#site-address-wrap").hidden = !hasSite;
  document.querySelector("#site-address").disabled = !hasSite;
  document.querySelector("#site-plan-wrap").hidden = !hasSite;
  document.querySelector("#site-plan-wrap").disabled = !hasSite;
  const isLocal = form.querySelector('[name="region"][value="local"]').checked;
  document.querySelector("#region-local-wrap").hidden = !isLocal;
  document.querySelector("#region-local").disabled = !isLocal;
  document.querySelector("#region-other").disabled = !form.querySelector('[name="region"][value="other"]').checked;
  const hasDate = form.querySelector('[name="deadline"][value="date"]').checked;
  document.querySelector("#date-wrap").hidden = !hasDate;
  document.querySelector("#launch-date").disabled = !hasDate;
  const bookingActive = form.querySelector('[name="features"][value="booking"]').checked;
  document.querySelector("#booking-wrap").hidden = !bookingActive;
  document.querySelector("#booking-wrap").disabled = !bookingActive;
  const budgetKnown = form.querySelector('[name="budgetMode"][value="known"]').checked;
  document.querySelector("#budget-wrap").hidden = !budgetKnown;
  document.querySelector("#budget").disabled = !budgetKnown;
  const legacyBudget = form.elements.legacyBudget.value;
  const legacyNote = document.querySelector("#legacy-budget-note");
  legacyNote.hidden = !legacyBudget.trim();
  legacyNote.textContent = legacyBudget.trim() ? `Ваш прежний ответ о\u00A0бюджете: ${legacyBudget}. Пожалуйста, выберите подходящий вариант.` : "";
  document.querySelectorAll(".group").forEach(group => {
    const otherActive = group.querySelector('[value="other"]').checked;
    group.querySelector("[data-other-wrap]").hidden = !otherActive;
    group.querySelector("[data-other-wrap] input").disabled = !otherActive;
  });
}

function validateStep(step, focusError = true) {
  let firstInvalid = null;
  function check(input, error, message) {
    setError(input, error, message);
    if (message && !firstInvalid) firstInvalid = input;
  }
  if (step === 0) {
    const input = form.elements.businessDescription;
    check(input, document.querySelector("#business-error"), input.value.trim() ? "" : "Расскажите, чем вы занимаетесь и\u00A0что предлагаете клиентам.");
  }
  if (step === 1) {
    const options = [...form.querySelectorAll('[name="goals"]')];
    const message = options.some(option => option.checked) ? "" : "Выберите хотя бы одну цель сайта.";
    check(options[0], document.querySelector("#goals-error"), message);
  }
  steps[step].querySelectorAll(".group").forEach(group => {
    const other = group.querySelector('[value="other"]');
    const input = group.querySelector("[data-other-wrap] input");
    const error = group.querySelector("[data-other-wrap] .error");
    check(input, error, other.checked && !input.value.trim() ? "Пожалуйста, уточните ответ или снимите выбор «Другое»." : "");
  });
  if (step === 3) {
    const budgetMode = form.querySelector('[name="budgetMode"][value="known"]');
    const needsBudgetReview = form.elements.legacyBudget.value.trim() && !form.querySelector('[name="budgetMode"]:checked');
    check(budgetMode, document.querySelector("#budget-mode-error"), needsBudgetReview
      ? "Пожалуйста, уточните ваш прежний ответ о\u00A0бюджете, выбрав подходящий вариант." : "");
    form.querySelectorAll('[name="budgetMode"]').forEach(option => {
      if (needsBudgetReview) option.setAttribute("aria-invalid", "true");
      else option.removeAttribute("aria-invalid");
    });
    const budget = form.elements.budget;
    const budgetSelected = form.querySelector('[name="budgetMode"][value="known"]').checked;
    check(budget, document.querySelector("#budget-error"), budgetSelected && !budget.value.trim()
      ? "Укажите сумму или диапазон бюджета." : "");
    const date = form.elements.launchDate;
    const selected = form.querySelector('[name="deadline"][value="date"]').checked;
    const today = new Date();
    const localToday = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
    const message = selected && (!date.value || date.validity.badInput || date.value < localToday)
      ? "Укажите корректную дату не раньше сегодняшнего дня." : "";
    check(date, document.querySelector("#date-error"), message);
  }
  if (firstInvalid && focusError) firstInvalid.focus();
  return !firstInvalid;
}

function validateAllSteps() {
  for (let step = 0; step < steps.length; step++) {
    if (!validateStep(step, false)) {
      showStep(step, false);
      const invalid = steps[step].querySelector('[aria-invalid="true"]');
      if (invalid) invalid.focus();
      saveDraft();
      return false;
    }
  }
  return true;
}

function buildBrief() {
  const a = collectAnswers();
  const sections = [[], [], [], []];
  const clarify = [];
  function add(section, label, value, uncertain = false) {
    const text = typeof value === "string" ? value.trim() : value;
    if (!text) return;
    if (uncertain) clarify.push({ label, value: text });
    else sections[section].push({ label, value: text });
  }
  function optionLabel(name, value) {
    const input = fields.find(field => field.name === name && field.value === value);
    const label = input.closest("label");
    return (label.querySelector("strong")?.textContent.trim() || label.textContent.trim()).replace(/\u00a0/g, " ");
  }
  function multi(section, label, name, otherName) {
    const values = a[name];
    if (!values.length) return add(section, label, "");
    if (values.includes("unknown")) return add(section, label, "Пока не знаю", true);
    const names = values.map(value => value === "other"
      ? `Другое: ${a[otherName].trim()}` : optionLabel(name, value));
    add(section, label, names.join("; "));
  }
  add(0, "Название проекта", a.businessName);
  add(0, "Чем занимается проект", a.businessDescription);
  if (a.region.length) {
    const region = a.region.map(value => value === "local" && a.regionLocal.trim()
      ? `${optionLabel("region", value)}: ${a.regionLocal.trim()}`
      : value === "other" ? `Другое: ${a.regionOther.trim()}` : optionLabel("region", value));
    add(0, "Где работает проект", region.join("; "));
    if (a.region.includes("local") && !a.regionLocal.trim()) clarify.push({ label: "Город или регион", value: "Не указано" });
  } else add(0, "Где работает проект", "");
  add(0, "Уже есть сайт", a.hasSite === null ? "" : optionLabel("hasSite", a.hasSite));
  if (a.hasSite === "yes") {
    add(0, "Адрес сайта", a.siteAddress);
    if (!a.siteAddress.trim()) clarify.push({ label: "Адрес существующего сайта", value: "Не указан" });
    if (a.sitePlan) add(0, "Планы относительно сайта", optionLabel("sitePlan", a.sitePlan), a.sitePlan === "undecided");
    else clarify.push({ label: "Планы относительно существующего сайта", value: "Не указаны" });
  }
  add(0, "Дополнительно о проекте", a.businessExtra);
  multi(1, "Цели сайта — пожелания", "goals", "goalsOther");
  add(1, "Клиенты и посетители", a.audience);
  multi(1, "Желаемые действия посетителя", "actions", "actionsOther");
  add(1, "Дополнительно о клиентах", a.audienceExtra);
  multi(2, "Содержание сайта — пожелания", "content", "contentOther");
  multi(2, "Возможности сайта — пожелания", "features", "featuresOther");
  if (a.features.includes("booking")) {
    const mode = a.bookingMode ? optionLabel("bookingMode", a.bookingMode) : "";
    if (!mode) clarify.push({ label: "Как должна работать запись", value: "Не указано" });
    else add(2, "Как должна работать запись", mode, a.bookingMode === "unknown");
  }
  add(2, "Примеры сайтов", a.examples);
  add(2, "Что нравится в примерах", a.examplesLike);
  multi(3, "Имеющиеся материалы", "materials", "materialsOther");
  if (a.deadline === "date") add(3, "Желаемый срок запуска", a.launchDate);
  else add(3, "Желаемый срок запуска", a.deadline ? optionLabel("deadline", a.deadline) : "", a.deadline === "unknown" || a.deadline === "undecided");
  if (a.budgetMode === "known") add(3, "Примерный бюджет", a.budget);
  else add(3, "Бюджет", a.budgetMode ? optionLabel("budgetMode", a.budgetMode) : "", a.budgetMode === "undecided" || a.budgetMode === "ask");
  add(3, "Пожелания к внешнему виду", a.appearance);
  add(3, "Дополнительно для разработчика", a.extra);
  const titles = ["1. Информация о бизнесе", "2. Цель сайта и аудитория", "3. Что будет на сайте", "4. Материалы, сроки и пожелания"];
  return {
    title: "Бриф на разработку сайта",
    sections: [...sections.map((entries, index) => ({ title: titles[index], entries })),
      ...(clarify.length ? [{ title: "5. Что предстоит уточнить", entries: clarify }] : [])]
  };
}

function formatBrief(brief) {
  return [brief.title, ...brief.sections.map(section =>
    `${section.title}\n${section.entries.map(entry => `${entry.label}: ${entry.value}`).join("\n")}`
  )].join("\n\n");
}

function renderBrief(brief) {
  const article = document.querySelector("#brief-document");
  article.replaceChildren();
  const title = document.createElement("h3");
  title.textContent = brief.title;
  article.append(title);
  brief.sections.forEach(section => {
    const block = document.createElement("section");
    block.className = "brief-section";
    const heading = document.createElement("h4");
    const match = section.title.match(/^(\d+)\.\s+(.*)$/);
    if (match) {
      const number = document.createElement("span");
      number.className = "brief-section-number";
      number.setAttribute("aria-hidden", "true");
      number.textContent = match[1].padStart(2, "0");
      heading.setAttribute("aria-label", section.title);
      heading.append(number, document.createTextNode(match[2]));
    } else {
      heading.textContent = section.title;
    }
    block.append(heading);
    const list = document.createElement("dl");
    section.entries.forEach(entry => {
      const row = document.createElement("div");
      row.className = "brief-entry";
      const label = document.createElement("dt");
      const value = document.createElement("dd");
      label.textContent = entry.label;
      value.textContent = entry.value;
      row.append(label, value);
      list.append(row);
    });
    block.append(list);
    article.append(block);
  });
}

function showResult(focus = true) {
  const brief = buildBrief();
  briefText = formatBrief(brief);
  renderBrief(brief);
  document.querySelector("#copy-status").textContent = "";
  form.hidden = true;
  document.querySelector("#result").hidden = false;
  resultVisible = true;
  document.querySelector(".container").classList.add("result-view");
  document.querySelector("#progress-text").textContent = "Анкета завершена";
  if (focus) document.querySelector("#result-title").focus();
}

function editStep(index) {
  resultVisible = false;
  document.querySelector(".container").classList.remove("result-view");
  document.querySelector("#result").hidden = true;
  form.hidden = false;
  showStep(index);
  saveDraft();
}

form.addEventListener("change", event => {
  const input = event.target;
  const group = input.closest(".group");
  if (group && input.type === "checkbox" && input.checked) {
    const exclusive = ["unknown", "none"];
    group.querySelectorAll('input[type="checkbox"]').forEach(option => {
      if (option !== input && (exclusive.includes(input.value) || exclusive.includes(option.value))) option.checked = false;
    });
  }
  syncConditionals();
  if (currentStep === 3) validateStep(3, false);
  saveDraft();
});

form.addEventListener("input", event => {
  if (currentStep === 3) validateStep(3, false);
  if (event.target.type !== "checkbox" && event.target.type !== "radio") saveDraft();
});

form.addEventListener("submit", event => {
  event.preventDefault();
  if (currentStep === steps.length - 1) {
    if (validateAllSteps()) {
      showResult();
      saveDraft();
    }
  } else if (validateStep(currentStep)) {
    showStep(currentStep + 1);
    saveDraft();
  }
});
document.querySelector("#edit-answers").addEventListener("click", () => {
  editStep(0);
  steps[0].querySelector("h2").scrollIntoView({ behavior: "auto", block: "start" });
});
document.querySelector("#result-top").addEventListener("click", () => {
  const title = document.querySelector("#result-title");
  title.focus({ preventScroll: true });
  title.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
});
document.querySelector("#copy-brief").addEventListener("click", async () => {
  const status = document.querySelector("#copy-status");
  try {
    await navigator.clipboard.writeText(briefText);
    status.textContent = "Бриф скопирован.";
  } catch {
    status.textContent = "Не удалось скопировать бриф. Выделите текст выше и\u00A0скопируйте его вручную.";
  }
});
document.querySelector("#download-brief").addEventListener("click", () => {
  const url = URL.createObjectURL(new Blob([briefText], { type: "text/plain;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = "brief-na-sait.txt";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});
back.addEventListener("click", () => {
  if (currentStep > 0) {
    showStep(currentStep - 1);
    saveDraft();
  }
});
document.querySelector("#restart").addEventListener("click", () => {
  if (!window.confirm("Удалить черновик и\u00A0начать заполнение заново?")) return;
  try {
    localStorage.removeItem(storageKey);
  } catch {
    updateSaveStatus("Не удалось удалить сохранённый черновик. Ответы на\u00A0странице не очищены.", true);
    return;
  }
  storageBlocked = false;
  form.reset();
  form.querySelectorAll(".error").forEach(error => { error.textContent = ""; });
  form.querySelectorAll("[aria-invalid]").forEach(field => field.removeAttribute("aria-invalid"));
  syncConditionals();
  showStep(0);
  updateSaveStatus("Черновик удалён");
});
const initialStep = restoreDraft();
syncConditionals();
document.querySelector("#app").hidden = false;
showStep(initialStep, false);
if (restoredResult && validateAllSteps()) showResult(false);
