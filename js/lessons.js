/**
 * Вміст порталу: довідка API, порожній шаблон, демонстраційні приклади.
 * Щоб додати приклад, створіть новий запис у LESSONS з полями
 * mode: "examples" і readOnly: true.
 */

export const API_DOC = `
  <h4>Довідка щодо програмного інтерфейсу об'єкта <code>robot</code></h4>
  <p>Усі методи повертають <code>Promise</code>. Результат отримується за допомогою оператора
     <code>await</code> у функції, оголошеній з ключовим словом <code>async</code>.</p>
  <ul>
    <li><code>robot.setJoints(q1, q2, q3)</code> — задати цільові значення узагальнених координат
        (q1, q2 — радіани; q3 — метри)</li>
    <li><code>await robot.moveTo(q1, q2, q3)</code> — виконати переміщення до цілі до його завершення</li>
    <li><code>await robot.getJoints()</code> — поточні узагальнені координати <code>[q1, q2, q3]</code></li>
    <li><code>await robot.getTipPosition()</code> — позиція кінчика захоплювача <code>[x, y, z]</code>, м</li>
    <li><code>await robot.touchesBox()</code> — <code>true</code>, якщо захоплювач має контакт з об'єктом</li>
    <li><code>await robot.getGripperDistance()</code> — відстань від захоплювача до об'єкта, м (0 — контакт є)</li>
    <li><code>await robot.catch()</code> — захопити об'єкт; <code>true</code>, лише за наявності контакту</li>
    <li><code>await robot.release()</code> — відпустити об'єкт; <code>true</code>, лише якщо об'єкт захоплено і контакт зберігається</li>
    <li><code>await robot.wait(ms)</code> — пауза, мс</li>
  </ul>
  <p>Допустимі діапазони: q1, q2 ∈ [-1.5; 1.5]; q3 ∈ [-0.1; 0].
     Початкова (домашня) конфігурація: <code>(0, 0, -0.05)</code>.
     Захоплення виконується лише після повного досягнення маніпулятором положення поблизу об'єкта.</p>`;

export const EMPTY_FILES = {
  html: "<!-- Розмітка інтерфейсу оператора -->\n",
  css: "/* Стилі інтерфейсу оператора */\n",
  js: "// Логіка керування маніпулятором\n",
};

export const LESSONS = {
  workspace: {
    title: "Новий інтерфейс керування роботом",
    mode: "editor",
    readOnly: false,
    task: API_DOC,
    files: EMPTY_FILES,
  },

  lesson1: {
    title: "Демонстраційний приклад 1. Ручне керування суглобами",
    mode: "examples",
    readOnly: true,
    task: `<h3>Демонстраційний приклад 1. Ручне керування суглобами</h3>
      <p>Приклад демонструє керування маніпулятором за допомогою повзункових елементів
         та кнопок захоплення.</p>
      <div class="req">
        <b>Характеристика прикладу:</b>
        <ul>
          <li>Повзункові елементи (<code>input type="range"</code>) для координат q1, q2, q3
              з відображенням поточних значень.</li>
          <li>Кожна зміна значення повзунка викликає <code>robot.setJoints(q1, q2, q3)</code>.</li>
          <li>Кнопки «Захопити» та «Відпустити» викликають <code>robot.catch()</code> і
              <code>robot.release()</code>. Захоплення можливе лише за наявності контакту з об'єктом.</li>
        </ul>
      </div>` + API_DOC,
    files: {
      html: `<h2>Керування суглобами</h2>

<div class="control">
  <label for="q1">q1 (рад)</label>
  <input type="range" id="q1" min="-1.5" max="1.5" step="0.01" value="0">
  <span id="v1">0</span>
</div>

<div class="control">
  <label for="q2">q2 (рад)</label>
  <input type="range" id="q2" min="-1.5" max="1.5" step="0.01" value="0">
  <span id="v2">0</span>
</div>

<div class="control">
  <label for="q3">q3 (м)</label>
  <input type="range" id="q3" min="-0.1" max="0" step="0.001" value="-0.05">
  <span id="v3">-0.05</span>
</div>

<div class="buttons">
  <button id="catch">Захопити</button>
  <button id="release">Відпустити</button>
</div>
`,
      css: `body {
  font-family: sans-serif;
  padding: 16px;
}

.control {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 8px;
}

.control label {
  width: 80px;
}

.buttons button {
  padding: 8px 14px;
  margin-right: 8px;
}
`,
      js: `const sliderIds = ['q1', 'q2', 'q3'];

// Оновлення відображуваних значень і цільової конфігурації маніпулятора
function updateRobot() {
  const values = sliderIds.map((id) => document.getElementById(id).value);

  sliderIds.forEach((id, i) => {
    document.getElementById('v' + (i + 1)).textContent = values[i];
  });

  robot.setJoints(...values.map(Number));
}

sliderIds.forEach((id) => {
  document.getElementById(id).addEventListener('input', updateRobot);
});

document.getElementById('catch').addEventListener('click', async () => {
  await robot.catch();
});

document.getElementById('release').addEventListener('click', async () => {
  await robot.release();
});
`,
    },
  },

  lesson2: {
    title: "Демонстраційний приклад 2. Автоматизоване переміщення об'єкта",
    mode: "examples",
    readOnly: true,
    task: `<h3>Демонстраційний приклад 2. Автоматизоване переміщення об'єкта</h3>
      <p>Приклад демонструє виконання повного циклу переміщення об'єкта за програмною послідовністю.</p>
      <div class="req">
        <b>Характеристика прикладу:</b>
        <ul>
          <li>Кнопка «Почати» запускає асинхронну послідовність дій.</li>
          <li>Рядок статусу відображає поточний етап виконання.</li>
          <li>Послідовність: переміщення до об'єкта → захоплення → піднесення → переміщення
              в протилежне положення → опускання → відпускання → повернення у вихідне положення.</li>
          <li>Кожне переміщення виконується через <code>await robot.moveTo(...)</code>.
              У разі невдалого захоплення послідовність припиняється.</li>
        </ul>
      </div>
      <p><b>Довідкові параметри:</b> положення біля об'єкта — <code>(-1, -1, -0.09)</code>;
         протилежне положення — <code>(1, 1, -0.09)</code>;
         безпечна висота переміщення — <code>q3 = -0.05</code>.</p>` + API_DOC,
    files: {
      html: `<h2>Переміщення об'єкта</h2>

<button id="start">Почати</button>
<p id="status">Очікування запуску.</p>
`,
      css: `body {
  font-family: sans-serif;
  padding: 16px;
}

button {
  padding: 8px 14px;
}
`,
      js: `const statusEl = document.getElementById('status');

document.getElementById('start').addEventListener('click', pickAndPlace);

// Послідовність переміщення об'єкта з перевіркою результатів кожної операції
async function pickAndPlace() {
  statusEl.textContent = 'Переміщення до об\\'єкта...';

  await robot.moveTo(-1, -1, -0.05);
  await robot.moveTo(-1, -1, -0.09);

  if (!(await robot.catch())) {
    statusEl.textContent = 'Помилка: відсутній контакт з об\\'єктом.';
    return;
  }

  await robot.wait(300);
  await robot.moveTo(-1, -1, -0.05);

  statusEl.textContent = 'Переміщення об\\'єкта...';

  await robot.moveTo(1, 1, -0.05);
  await robot.moveTo(1, 1, -0.09);

  if (!(await robot.release())) {
    statusEl.textContent = 'Помилка: відпускання не виконано.';
    return;
  }

  await robot.wait(300);
  await robot.moveTo(1, 1, -0.05);

  statusEl.textContent = 'Повернення у вихідне положення...';
  await robot.moveTo(0, 0, -0.05);

  statusEl.textContent = 'Виконання завершено.';
}
`,
    },
  },
};