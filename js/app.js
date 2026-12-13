/**
 * WebBotNexus — логіка порталу: журнал, редактор, ізольований iframe,
 * формування архіву і керування режимами.
 */
/* global CodeMirror */
import { robotAPI, setLogger } from "./scene.js";
import { LESSONS } from "./lessons.js";

const LOCALE = "uk-UA";
const SCENE_URL = "./js/scene.js"; // шлях відносно index.html
const REVOKE_DELAY_MS = 1000;

const ROBOT_METHODS = [
  { name: "setJoints", sig: "setJoints(q1, q2, q3)", doc: "задати цільові значення узагальнених координат (рад, рад, м)" },
  { name: "moveTo", sig: "moveTo(q1, q2, q3)", doc: "виконати переміщення до цілі; Promise після досягнення" },
  { name: "getJoints", sig: "getJoints()", doc: "поточні узагальнені координати [q1, q2, q3]" },
  { name: "getTipPosition", sig: "getTipPosition()", doc: "позиція кінчика захоплювача [x, y, z], м" },
  { name: "touchesBox", sig: "touchesBox()", doc: "true, якщо захоплювач має контакт з об'єктом" },
  { name: "getGripperDistance", sig: "getGripperDistance()", doc: "відстань від захоплювача до об'єкта, м" },
  { name: "catch", sig: "catch()", doc: "захопити об'єкт; true/false" },
  { name: "release", sig: "release()", doc: "відпустити об'єкт; true/false" },
  { name: "wait", sig: "wait(ms)", doc: "пауза, мс" },
];
const ALLOWED_METHODS = new Set(ROBOT_METHODS.map((m) => m.name));

const $ = (id) => document.getElementById(id);

// Стан порталу. Чернетки зберігаються лише в межах поточного сеансу.
const state = { modeKey: "editor", lessonKey: "workspace" };
const drafts = {};
const isEditable = () => !LESSONS[state.lessonKey].readOnly;

/* ==========================================================
   Журнал повідомлень
   ========================================================== */

const consoleEl = $("console");
const consoleToggle = $("console-toggle");
let errorCount = 0;
let journalOpen = false;

function renderJournalTitle() {
  consoleToggle.innerHTML = (journalOpen ? "▾ ≡ Журнал повідомлень" : "▸ ≡ Журнал повідомлень") +
    (errorCount ? ` <span class="err-badge">${errorCount}</span>` : "");
  consoleToggle.setAttribute("aria-expanded", String(journalOpen));
}

function setJournalOpen(open) {
  journalOpen = open;
  consoleEl.classList.toggle("collapsed", !open);
  renderJournalTitle();
}

function clearJournal() {
  consoleEl.innerHTML = "";
  errorCount = 0;
  renderJournalTitle();
}

function log(message, type = "log") {
  const row = document.createElement("div");

  const ts = document.createElement("span");
  ts.className = "ts";
  ts.textContent = `[${new Date().toLocaleTimeString(LOCALE, { hour12: false })}] `;

  const text = document.createElement("span");
  text.textContent = message;

  if (type === "error") {
    text.className = "error";
    errorCount++;
    setJournalOpen(true); // помилку не можна пропустити
  }

  row.append(ts, text);
  consoleEl.appendChild(row);
  consoleEl.scrollTop = consoleEl.scrollHeight;
  renderJournalTitle();
}

consoleToggle.addEventListener("click", () => setJournalOpen(!journalOpen));
consoleToggle.addEventListener("keydown", (event) => {
  if (event.key === "Enter" || event.key === " ") {
    event.preventDefault();
    setJournalOpen(!journalOpen);
  }
});

setJournalOpen(false);
setLogger(log);

/* ==========================================================
   Редактор коду (CodeMirror)
   ========================================================== */

const editorRoot = $("editorBox");
const cms = {};
let muted = false; // вимикає збереження під час програмного заповнення

function robotHint(cm) {
  const cur = cm.getCursor();
  const before = cm.getLine(cur.line).slice(0, cur.ch);
  const match = before.match(/robot\.(\w*)$/);
  if (!match) return null;

  const typed = match[1].toLowerCase();
  const list = ROBOT_METHODS
    .filter((m) => m.name.toLowerCase().startsWith(typed))
    .map((m) => ({ text: m.name, displayText: `${m.sig} — ${m.doc}` }));

  return { list, from: CodeMirror.Pos(cur.line, cur.ch - match[1].length), to: cur };
}

["html", "css", "js"].forEach((key) => {
  cms[key] = CodeMirror.fromTextArea($(`ed-${key}`), {
    mode: key === "html" ? "htmlmixed" : key === "css" ? "css" : "javascript",
    theme: "material-darker",
    lineNumbers: true,
    lineWrapping: true,
    tabSize: 2,
    indentUnit: 2,
    extraKeys: {
      "Ctrl-Enter": () => { if (isEditable()) runCode(); },
    },
  });
  cms[key].setSize("100%", "100%");
  cms[key].on("change", () => { if (!muted) saveDraft(); });
});

cms.js.on("inputRead", (cm) => {
  const cur = cm.getCursor();
  if (/robot\.\w*$/.test(cm.getLine(cur.line).slice(0, cur.ch))) {
    CodeMirror.showHint(cm, robotHint, { completeSingle: false });
  }
});

// Захист прикладів: копіювання, вирізання, перетягування і меню заблоковано
["copy", "cut", "dragstart", "contextmenu"].forEach((type) => {
  document.addEventListener(type, (event) => {
    if (isEditable() || !editorRoot.contains(event.target)) return;
    event.preventDefault();
    event.stopPropagation();
  }, true);
});

function getFiles() {
  return { html: cms.html.getValue(), css: cms.css.getValue(), js: cms.js.getValue() };
}

function setFiles(files) {
  muted = true;
  try {
    cms.html.setValue(files.html || "");
    cms.css.setValue(files.css || "");
    cms.js.setValue(files.js || "");
  } finally {
    muted = false;
  }
}

function setEditable(editable) {
  Object.values(cms).forEach((cm) => {
    cm.setOption("readOnly", !editable);
    cm.setOption("dragDrop", editable);
  });
  $("readonly-badge").hidden = editable;
  $("download").hidden = !editable;
  $("run").hidden = !editable;
}

function showTab(key) {
  document.querySelectorAll(".tab").forEach((tab) =>
    tab.classList.toggle("active", tab.dataset.tab === key));
  document.querySelectorAll(".ed-wrap").forEach((wrap) =>
    wrap.classList.toggle("active", wrap.dataset.tab === key));
  cms[key].refresh();
}

document.querySelectorAll(".tab").forEach((tab) =>
  tab.addEventListener("click", () => showTab(tab.dataset.tab)));

/* ==========================================================
   Ізольований iframe і канал зв'язку
   ========================================================== */

const preview = $("preview");

// Код, що виконується всередині iframe. Функція серіалізується через toString(),
// тому НЕ має зовнішніх залежностей.
function runtimeHelper() {
  var nextId = 1;
  var pending = {};

  function call(method, args) {
    return new Promise(function (resolve, reject) {
      var id = nextId++;
      pending[id] = { resolve: resolve, reject: reject };
      parent.postMessage({ type: "call", id: id, method: method, args: args }, "*");
    });
  }

  window.addEventListener("message", function (event) {
    if (event.source !== parent || !event.data || event.data.type !== "result") return;
    var p = pending[event.data.id];
    if (!p) return;
    delete pending[event.data.id];
    if (event.data.ok) p.resolve(event.data.value);
    else p.reject(new Error(event.data.error));
  });

  window.robot = {
    setJoints: function (q1, q2, q3) { return call("setJoints", [q1, q2, q3]); },
    moveTo: function (q1, q2, q3) { return call("moveTo", [q1, q2, q3]); },
    getJoints: function () { return call("getJoints", []); },
    getTipPosition: function () { return call("getTipPosition", []); },
    touchesBox: function () { return call("touchesBox", []); },
    getGripperDistance: function () { return call("getGripperDistance", []); },
    catch: function () { return call("catch", []); },
    release: function () { return call("release", []); },
    wait: function (ms) { return call("wait", [ms]); }
  };

  function format(args) {
    return Array.prototype.map.call(args, function (a) {
      if (typeof a === "object") {
        try { return JSON.stringify(a); } catch (err) { return String(a); }
      }
      return String(a);
    }).join(" ");
  }

  function send(level, text) {
    parent.postMessage({ type: "log", level: level, text: text }, "*");
  }

  console.log = function () { send("log", format(arguments)); };
  console.error = function () { send("error", format(arguments)); };

  window.addEventListener("error", function (event) {
    send("error", "Помилка виконання: " + event.message);
  });

  window.addEventListener("unhandledrejection", function (event) {
    var reason = event.reason && event.reason.message ? event.reason.message : String(event.reason);
    send("error", "Необроблена помилка: " + reason);
  });
}

function buildDocument({ html, css, js }) {
  return "<!DOCTYPE html><html><head><meta charset='UTF-8'>" +
    "<meta name='viewport' content='width=device-width, initial-scale=1'>" +
    `<style>${css}</style></head><body>` +
    html +
    `\n<script>(${runtimeHelper.toString()})();</script>` +
    `\n<script>\n${js}\n</script></body></html>`;
}

// Обробка повідомлень від iframe: журнал і виклики API робота
window.addEventListener("message", async (event) => {
  if (event.source !== preview.contentWindow) return;

  const data = event.data || {};

  if (data.type === "log") {
    log(data.text, data.level);
    return;
  }
  if (data.type !== "call") return;

  let reply;
  try {
    if (!ALLOWED_METHODS.has(data.method)) {
      throw new Error(`Невідомий метод robot.${data.method}`);
    }
    const args = Array.isArray(data.args) ? data.args : [];
    const value = await robotAPI[data.method](...args);
    reply = { type: "result", id: data.id, ok: true, value };
  } catch (err) {
    reply = { type: "result", id: data.id, ok: false, error: err.message };
  }
  event.source.postMessage(reply, "*");
});

/* ==========================================================
   Формування ZIP-архіву
   ========================================================== */

// Макет сторінки архіву. Серіалізується через toString() і вставляється в scene.js.
function layoutSetup() {
  var style = document.createElement("style");
  style.textContent = "body { margin: 0; font-family: system-ui, sans-serif; }" +
    " .layout { display: flex; gap: 16px; height: calc(100vh - 170px); padding: 8px; box-sizing: border-box; }" +
    " .scene { flex: 1; position: relative; min-width: 0; background: #DCDCDC; }" +
    " #scene { position: absolute; inset: 0; width: 100%; height: 100%; }" +
    " .ui { flex: 1; min-width: 0; overflow: auto; }" +
    " .console { height: 170px; margin: 0 8px 8px; overflow: auto; background: #11111b; color: #cdd6f4;" +
    " font: 13px monospace; padding: 6px 8px; border-radius: 6px; }" +
    " .console div { margin-bottom: 2px; }" +
    " .console .ts { color: #a6adc8; }" +
    " .console .error { color: #f38ba8; }" +
    " @media (max-width: 900px) {" +
    "   .layout { flex-direction: column; height: auto; }" +
    "   .scene { flex: none; height: 60vh; min-height: 300px; }" +
    "   .ui { overflow: visible; }" +
    "   .console { height: 140px; }" +
    " }";
  document.head.appendChild(style);

  var studentNodes = Array.prototype.filter.call(document.body.childNodes, function (node) {
    return node.nodeName !== "SCRIPT";
  });

  var layout = document.createElement("div");
  layout.className = "layout";

  var scene = document.createElement("div");
  scene.className = "scene";
  var canvas = document.createElement("canvas");
  canvas.id = "scene";
  scene.appendChild(canvas);

  var ui = document.createElement("div");
  ui.className = "ui";
  studentNodes.forEach(function (node) { ui.appendChild(node); });

  layout.appendChild(scene);
  layout.appendChild(ui);

  var consoleBox = document.createElement("div");
  consoleBox.className = "console";

  document.body.insertBefore(layout, document.body.firstChild);
  document.body.insertBefore(consoleBox, layout.nextSibling);

  function write(text, level) {
    var row = document.createElement("div");
    var ts = document.createElement("span");
    ts.className = "ts";
    ts.textContent = "[" + new Date().toLocaleTimeString("uk-UA", { hour12: false }) + "] ";
    var msg = document.createElement("span");
    msg.textContent = text;
    if (level === "error") msg.className = "error";
    row.appendChild(ts);
    row.appendChild(msg);
    consoleBox.appendChild(row);
    consoleBox.scrollTop = consoleBox.scrollHeight;
  }

  function format(args) {
    return Array.prototype.map.call(args, function (arg) {
      return typeof arg === "object" ? JSON.stringify(arg) : String(arg);
    }).join(" ");
  }

  window.logToConsole = write;

  var nativeLog = console.log;
  var nativeError = console.error;
  console.log = function () {
    nativeLog.apply(console, arguments);
    write(format(arguments), "log");
  };
  console.error = function () {
    nativeError.apply(console, arguments);
    write(format(arguments), "error");
  };

  window.addEventListener("error", function (event) {
    write("Помилка виконання: " + event.message, "error");
  });
  window.addEventListener("unhandledrejection", function (event) {
    var reason = event.reason && event.reason.message ? event.reason.message : String(event.reason);
    write("Необроблена помилка: " + reason, "error");
  });

  write("Сторінку завантажено. Ініціалізація сцени.", "log");
}

// Перетворює модуль сцени на звичайний скрипт, який працює з file://
function transformScene(source) {
  const anchor = "const sim = new UAIbot.Simulation();";
  const imports = [];

  let body = source.replace(/^import \* as (\w+) from ['"]([^'"]+)['"];?\s*$/gm, (_, name, url) => {
    imports.push(`const ${name} = await import("${url}");`);
    return "";
  });
  body = body.replace(/^export\s*\{[^}]*\};?\s*$/m, "");
  body = body.replace(anchor, () => `(${layoutSetup.toString()})();\n\n${anchor}`);

  return [
    "// Віртуальна сцена симуляції: маніпулятор, об'єкт та програмний інтерфейс.",
    "(async () => {",
    ...imports,
    body.trim(),
    "window.__sceneRobot = robotAPI;",
    'window.dispatchEvent(new CustomEvent("scene-ready"));',
    "})();",
    "",
  ].join("\n");
}

const ROBOT_JS = `// Об'єкт robot для коду студента. Усі методи асинхронні:
// виклики, виконані до готовності сцени, обробляються після її ініціалізації.
(function () {
  const ready = new Promise((resolve) => {
    if (window.__sceneRobot) {
      resolve(window.__sceneRobot);
    } else {
      window.addEventListener("scene-ready", () => resolve(window.__sceneRobot), { once: true });
    }
  });

  const robot = {};
  [
    "setJoints", "moveTo", "getJoints", "getTipPosition", "touchesBox",
    "getGripperDistance", "catch", "release", "wait"
  ].forEach((name) => {
    robot[name] = async (...args) => (await ready)[name](...args);
  });

  window.robot = robot;
})();
`;

const escapeHtml = (text) =>
  text.replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  }[char]));

function buildIndexHtml(files, title) {
  return [
    "<!DOCTYPE html>",
    '<html lang="uk">',
    "<head>",
    '<meta charset="UTF-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    `<title>${escapeHtml(title)}</title>`,
    '<link rel="stylesheet" href="style.css">',
    "</head>",
    "<body>",
    files.html,
    '<script src="scene.js"></script>',
    '<script src="robot.js"></script>',
    '<script src="script.js"></script>',
    "</body>",
    "</html>",
    "",
  ].join("\n");
}

function buildReadme(title) {
  return [
    title,
    "=".repeat(title.length),
    "",
    "Запуск: двічі клацніть index.html у веб-браузері.",
    "Потрібен доступ до Інтернету: бібліотеки UAIbotJS, mathjs і three.js",
    "завантажуються з CDN.",
    "",
    "Склад проєкту:",
    "  index.html — розмітка інтерфейсу та підключення скриптів",
    "  style.css  — стилі інтерфейсу (можна редагувати)",
    "  script.js  — логіка інтерфейсу (можна редагувати)",
    "  scene.js   — віртуальна сцена симуляції (не редагувати)",
    "  robot.js   — об'єкт robot (не редагувати)",
    "",
    "Журнал повідомлень розміщено внизу сторінки.",
    "",
    "Особливості: script.js виконується як звичайний скрипт, тому import і await",
    "верхнього рівня не застосовуються. Для асинхронних операцій використовуйте функції async.",
    "",
  ].join("\n");
}

async function buildArchive(files, title) {
  const response = await fetch(SCENE_URL, { cache: "no-cache" });
  if (!response.ok) throw new Error(`Не вдалося прочитати ${SCENE_URL} (${response.status})`);
  const sceneSource = await response.text();

  // Імпорт JSZip з CDN: без глобальних скриптів
  const { default: JSZip } = await import("https://cdn.jsdelivr.net/npm/jszip@3.10.1/+esm");

  const zip = new JSZip();
  zip.file("index.html", buildIndexHtml(files, title));
  zip.file("style.css", `${files.css}\n`);
  zip.file("script.js", `${files.js}\n`);
  zip.file("scene.js", transformScene(sceneSource));
  zip.file("robot.js", ROBOT_JS);
  zip.file("README.txt", buildReadme(title));

  return zip.generateAsync({ type: "blob" });
}

async function downloadProject() {
  const lesson = LESSONS[state.lessonKey];
  const fileName = `robot-${state.lessonKey}.zip`;

  try {
    const blob = await buildArchive(getFiles(), lesson.title);
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), REVOKE_DELAY_MS);
    log(`Архів ${fileName} сформовано.`);
  } catch (err) {
    log(`Не вдалося сформувати архів: ${err.message}`, "error");
  }
}

/* ==========================================================
   Керування: режими, уроки, запуск
   ========================================================== */

function saveDraft() {
  if (isEditable()) drafts[state.lessonKey] = getFiles();
}

function runCode() {
  saveDraft();
  clearJournal();
  robotAPI.reset();
  preview.srcdoc = buildDocument(getFiles());
  log("Інтерфейс запущено");
}

function loadLesson(key) {
  state.lessonKey = key;
  const lesson = LESSONS[key];

  $("task").innerHTML = lesson.task;
  setEditable(!lesson.readOnly);
  setFiles(!lesson.readOnly && drafts[key] ? drafts[key] : lesson.files);
  showTab("html");
  runCode();
}

function populateLessons() {
  const select = $("lesson");
  select.innerHTML = "";

  Object.entries(LESSONS)
    .filter(([, lesson]) => lesson.mode === state.modeKey)
    .forEach(([key, lesson]) => select.appendChild(new Option(lesson.title, key)));

  select.hidden = state.modeKey === "editor";
}

function switchMode(mode) {
  state.modeKey = mode;

  document.querySelectorAll(".mode-btn").forEach((button) => {
    const active = button.dataset.mode === mode;
    button.classList.toggle("active", active);
    button.setAttribute("aria-pressed", String(active));
  });

  populateLessons();
  loadLesson($("lesson").value);
}

document.querySelectorAll(".mode-btn").forEach((button) =>
  button.addEventListener("click", () => switchMode(button.dataset.mode)));

$("lesson").addEventListener("change", (event) => loadLesson(event.target.value));
$("run").addEventListener("click", runCode);
$("download").addEventListener("click", downloadProject);

$("reset-scene").addEventListener("click", () => {
  robotAPI.reset();
  log("Стан сцени скинуто до початкового.");
});

switchMode(state.modeKey);