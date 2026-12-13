/**
 * Віртуальна сцена симуляції: маніпулятор Epson T6, об'єкт і програмний інтерфейс robot.
 *
 * Правила для цього файлу (потрібні для формування архіву):
 *  - рядок "const sim = new UAIbot.Simulation();" є маркером; не змінюйте його;
 *  - експорт лише одним блоком export { ... } у кінці файлу.
 */
import * as UAIbot from "https://cdn.jsdelivr.net/gh/UAIbot/UAIbotJS@v1.0.1/UAIbotJS/UAIbot.js";
import * as Utils from "https://cdn.jsdelivr.net/gh/UAIbot/UAIbotJS@main/UAIbotJS/Utils.js";
import * as math from "https://cdn.jsdelivr.net/npm/mathjs@11.6.0/+esm";

const sim = new UAIbot.Simulation();
const bot = new UAIbot.Robot().create_epson_t6();

/* ---------- Константи ---------- */

const BOX_SIZE = 0.1;
const BOX_HALF = BOX_SIZE / 2;
const HOME = [0, 0, -0.05];
const BOX_START = math.matrix([[0.05], [-0.525], [0.05]]);
const MAX_STEP = [0.02, 0.02, 0.002]; // максимальна зміна координати за кадр
const CONTACT_TOL = 0.02;             // допуск контакту, м
const TIP_LINK = "link" + (bot.linkInfo[4].length - 1); // кінцева ланка маніпулятора

const box = new UAIbot.Box(BOX_SIZE, BOX_SIZE, BOX_SIZE, "red");
sim.add(box);
sim.add(bot);

/* ---------- Стан ---------- */

let current = [...HOME];
let target = [...HOME];
let held = false;
let pending = null;

/* ---------- Журнал ---------- */

let logger = (message, type) => window.logToConsole?.(message, type);
const note = (message, type = "log") => logger(message, type);

function setLogger(fn) {
  logger = fn;
}

/* ---------- Допоміжні функції ---------- */

const clamp = (value, min, max) => {
  const n = Number(value);
  if (!Number.isFinite(n)) throw new Error("Некоректне значення параметра: " + value);
  return Math.min(max, Math.max(min, n));
};

const clampTarget = (q1, q2, q3) =>
  [clamp(q1, -1.5, 1.5), clamp(q2, -1.5, 1.5), clamp(q3, -0.1, 0)];

const configMatrix = (q) => math.matrix([[q[0]], [q[1]], [q[2]]]);

// Застосовує конфігурацію і одразу оновлює світові матриці сцени.
// Методи захоплення читають matrixWorld, який без цього відстає на кадр.
function applyConfig(q) {
  bot.config(configMatrix(q));
  sim.scene.updateMatrixWorld(true);
}

// Повертає об'єкт у початкове положення
function resetBox() {
  sim.scene.add(box.shape);
  box.setHTM(Utils.trn(BOX_START));
  sim.scene.updateMatrixWorld(true);
}

const cancelPending = () => {
  if (pending) {
    const p = pending;
    pending = null;
    p.resolve(false);
  }
};

/* ---------- Геометрія ---------- */

// Позиція кінчика захоплювача у світових координатах [x, y, z]
function tipPosition() {
  const m = bot.shape.getObjectByName(TIP_LINK).matrixWorld.elements;
  return [m[12], m[13], m[14]];
}

// Позиція центру об'єкта у світових координатах [x, y, z]
function objectPosition() {
  const m = box.shape.matrixWorld.elements;
  return [m[12], m[13], m[14]];
}

const fmtPoint = (p) => "(" + p.map((v) => v.toFixed(3)).join("; ") + ")";

// Відстань від кінчика захоплювача до поверхні об'єкта (0 — є контакт)
function gripperDistance() {
  const m = box.shape.matrixWorld.elements; // column-major
  const t = tipPosition();
  const d = [t[0] - m[12], t[1] - m[13], t[2] - m[14]];
  // Координати точки в системі координат об'єкта: R^T * d
  const local = [0, 1, 2].map((i) => m[4 * i] * d[0] + m[4 * i + 1] * d[1] + m[4 * i + 2] * d[2]);
  const outside = local.map((v) => Math.max(0, Math.abs(v) - BOX_HALF));
  return Math.hypot(...outside);
}

/* ---------- Ініціалізація і цикл анімації ---------- */

applyConfig(current);
resetBox();

sim.setAnimationLoop(() => {
  for (let k = 0; k < 3; k++) {
    const d = target[k] - current[k];
    current[k] += Math.max(-MAX_STEP[k], Math.min(MAX_STEP[k], d));
  }
  applyConfig(current);

  const reached = current.every((v, k) => Math.abs(target[k] - v) < 1e-4);
  if (reached && pending) {
    const p = pending;
    pending = null;
    note("Переміщення завершено. Координати захоплювача: " + fmtPoint(tipPosition()) + " м.");
    p.resolve(true);
  }

  sim.render();
});

/* ---------- Програмний інтерфейс robot ---------- */

const robotAPI = {
  setJoints(q1, q2, q3) {
    cancelPending();
    target = clampTarget(q1, q2, q3);
  },

  moveTo(q1, q2, q3) {
    cancelPending();
    target = clampTarget(q1, q2, q3);
    return new Promise((resolve) => {
      pending = { resolve };
    });
  },

  getJoints() {
    return current.map((v) => +v.toFixed(3));
  },

  getTipPosition() {
    return tipPosition().map((v) => +v.toFixed(3));
  },

  touchesBox() {
    return gripperDistance() <= CONTACT_TOL;
  },

  getGripperDistance() {
    return +gripperDistance().toFixed(4);
  },

  catch() {
    if (held) {
      note("Захоплення не виконано: об'єкт уже захоплено.", "error");
      return false;
    }
    const d = gripperDistance();
    if (d > CONTACT_TOL) {
      note(`Захоплення не виконано: відсутній контакт з об'єктом (відстань ${(d * 100).toFixed(1)} см).`, "error");
      return false;
    }
    bot.catch(box); // об'єкт стає дочірнім для останньої ланки
    sim.scene.updateMatrixWorld(true);
    held = true;
    note("Об'єкт захоплено. Координати захоплювача: " + fmtPoint(tipPosition()) +
         " м; координати об'єкта: " + fmtPoint(objectPosition()) + " м.");
    return true;
  },

  release() {
    if (!held) {
      note("Відпускання не виконано: об'єкт не захоплено.", "error");
      return false;
    }
    const d = gripperDistance();
    if (d > CONTACT_TOL) {
      note(`Відпускання не виконано: втрачено контакт з об'єктом (відстань ${(d * 100).toFixed(1)} см).`, "error");
      return false;
    }
    bot.release(box); // об'єкт повертається до кореня маніпулятора
    sim.scene.updateMatrixWorld(true);
    held = false;
    note("Об'єкт відпущено. Координати об'єкта: " + fmtPoint(objectPosition()) +
         " м; координати захоплювача: " + fmtPoint(tipPosition()) + " м.");
    return true;
  },

  wait(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  },

  reset() {
    cancelPending();
    if (held) {
      bot.release(box);
      held = false;
    }
    current = [...HOME];
    target = [...HOME];
    applyConfig(current);
    resetBox();
    sim.render();
  },
};

export { sim, robotAPI, setLogger };