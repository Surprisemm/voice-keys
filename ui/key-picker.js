'use strict';

// The window where a key is chosen by a click on a drawn keyboard, mouse or gamepad.
// The drawings are data (checked by the tests: every assignable key is drawn exactly once); the dialog only renders them.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('../src/core'));
  else root.VoiceKeysPicker = factory(root.VoiceKeysCore);
})(typeof globalThis !== 'undefined' ? globalThis : this, function ({ MODIFIERS, MODIFIER_LABELS, KEY_DESCRIPTIONS, isGamepad, canonicalModifiers, actionLabel }) {
  const WIDTH = 900, HEIGHT = 360;

  // ---------- keyboard ----------
  const UNIT = 39.5, GAP = 4;
  const RUSSIAN = { Q: 'Й', W: 'Ц', E: 'У', R: 'К', T: 'Е', Y: 'Н', U: 'Г', I: 'Ш', O: 'Щ', P: 'З', '[': 'Х', ']': 'Ъ', A: 'Ф', S: 'Ы', D: 'В', F: 'А', G: 'П', H: 'Р', J: 'О', K: 'Л', L: 'Д',
    ';': 'Ж', "'": 'Э', Z: 'Я', X: 'Ч', C: 'С', V: 'М', B: 'И', N: 'Т', M: 'Ь', ',': 'Б', '.': 'Ю', '`': 'Ё' };
  const NAMES = { ESCAPE: 'Esc', TAB: 'Tab', ENTER: 'Enter', BACKSPACE: '← Back', SPACE: 'Пробел', INSERT: 'Ins', DELETE: 'Del', HOME: 'Home', END: 'End', PAGEUP: 'PgUp', PAGEDOWN: 'PgDn', UP: '↑', DOWN: '↓', LEFT: '←', RIGHT: '→',
    NUMADD: '+', NUMSUBTRACT: '−', NUMMULTIPLY: '×', NUMDIVIDE: '÷', NUMDECIMAL: '.' };
  function keyboardItems() {
    const items = [];
    // a row is a list of: 'KEY', ['KEY', width, height], a number (space), { text, w } (drawn, cannot be assigned), { mod, w }
    const row = (x, y, list) => {
      for (const entry of list) {
        if (typeof entry === 'number') { x += entry; continue; }
        const [key, w = 1, h = 1] = Array.isArray(entry) ? entry : typeof entry === 'string' ? [entry] : [null, entry.w];
        items.push({ key, mod: entry.mod, dead: key === null && !entry.mod, x: x * UNIT + 5, y: y * UNIT + 5, w: w * UNIT - GAP, h: h * UNIT - GAP, r: 7,
          text: key === null ? entry.text || MODIFIER_LABELS[entry.mod] : NAMES[key] || key.replace(/^NUM(?=\d)/, ''), second: RUSSIAN[key] });
        x += w;
      }
    };
    const f = from => Array.from({ length: 4 }, (_, i) => `F${from + i}`);
    row(2, 0, [...f(13), .5, ...f(17), .5, ...f(21)]);
    row(0, 1, ['ESCAPE', 1, ...f(1), .5, ...f(5), .5, ...f(9)]);
    row(0, 2.3, ['`', ...'1234567890', '-', '=', ['BACKSPACE', 2], .25, 'INSERT', 'HOME', 'PAGEUP', .25, { text: 'Num', w: 1 }, 'NUMDIVIDE', 'NUMMULTIPLY', 'NUMSUBTRACT']);
    row(0, 3.3, [['TAB', 1.5], ...'QWERTYUIOP', '[', ']', ['\\', 1.5], .25, 'DELETE', 'END', 'PAGEDOWN', .25, 'NUM7', 'NUM8', 'NUM9', ['NUMADD', 1, 2]]);
    row(0, 4.3, [{ text: 'Caps', w: 1.75 }, ...'ASDFGHJKL', ';', "'", ['ENTER', 2.25], 3.5, 'NUM4', 'NUM5', 'NUM6']);
    row(0, 5.3, [{ mod: 'SHIFT', w: 2.25 }, ...'ZXCVBNM', ',', '.', '/', { mod: 'SHIFT', w: 2.75 }, 1.25, 'UP', 1.25, 'NUM1', 'NUM2', 'NUM3']);
    row(0, 6.3, [{ mod: 'CTRL', w: 1.25 }, { text: 'Win', w: 1.25 }, { mod: 'ALT', w: 1.25 }, ['SPACE', 6.25], { mod: 'ALT', w: 1.25 }, { text: 'Win', w: 1.25 }, { text: 'Menu', w: 1.25 }, { mod: 'CTRL', w: 1.25 }, .25, 'LEFT', 'DOWN', 'RIGHT', .25, ['NUM0', 2], 'NUMDECIMAL']);
    return items;
  }

  // ---------- mouse ----------
  // path or rectangle on the mouse, a line and a big label beside it: both are one button
  const callout = (key, shape, text, side, y, from) => ({ key, ...shape, text: '', label: { text, x: side === 'left' ? 60 : 640, y: y - 17, w: 200, h: 34 }, line: [side === 'left' ? 260 : 640, y, ...from] });
  const mouseItems = () => [
    callout('MOUSE_LEFT', { d: 'M 424 16 C 370 18 344 50 342 152 L 424 152 Z' }, 'Левая кнопка', 'left', 60, [356, 80]),
    callout('MOUSE_RIGHT', { d: 'M 476 16 C 530 18 556 50 558 152 L 476 152 Z' }, 'Правая кнопка', 'right', 30, [535, 45]),
    callout('MOUSE_X2', { x: 331, y: 168, w: 22, h: 46, r: 9 }, 'Боковая · вперёд', 'left', 180, [331, 190]),
    callout('MOUSE_X1', { x: 331, y: 220, w: 22, h: 46, r: 9 }, 'Боковая · назад', 'left', 240, [331, 243]),
    callout('WHEEL_UP', { x: 432, y: 26, w: 36, h: 32, r: 9, sign: '▲' }, 'Колесо вверх', 'right', 80, [468, 42]),
    callout('MOUSE_MIDDLE', { x: 432, y: 62, w: 36, h: 42, r: 9, sign: '●' }, 'Нажать колесо', 'right', 130, [468, 72]),
    callout('WHEEL_DOWN', { x: 432, y: 108, w: 36, h: 32, r: 9, sign: '▼' }, 'Колесо вниз', 'right', 230, [468, 126]),
    callout('WHEEL_LEFT', { x: 400, y: 88, w: 26, h: 24, r: 8, sign: '◀' }, 'Колесо влево', 'left', 120, [400, 100]),
    callout('WHEEL_RIGHT', { x: 474, y: 88, w: 26, h: 24, r: 8, sign: '▶' }, 'Колесо вправо', 'right', 180, [500, 100])
  ];

  // ---------- gamepad ----------
  function gamepadItems() {
    const round = (key, x, y, r, text, second) => ({ key, x: x - r, y: y - r, w: 2 * r, h: 2 * r, r, text, second });
    const cross = (prefix, x, y, offset, w, h) => [['UP', 0, -1, '↑'], ['DOWN', 0, 1, '↓'], ['LEFT', -1, 0, '←'], ['RIGHT', 1, 0, '→']]
      .map(([name, dx, dy, text]) => { const bw = dx ? h : w, bh = dx ? w : h; return { key: `${prefix}_${name}`, x: x + dx * offset - bw / 2, y: y + dy * offset - bh / 2, w: bw, h: bh, r: 7, text }; });
    const bar = (key, x, y, w, h, text, second) => ({ key, x, y, w, h, r: 11, text, second });
    return [
      bar('PAD_LT', 262, 8, 118, 34, 'LT', 'L2'), bar('PAD_RT', 520, 8, 118, 34, 'RT', 'R2'),
      bar('PAD_LB', 246, 47, 150, 28, 'LB', 'L1'), bar('PAD_RB', 504, 47, 150, 28, 'RB', 'R1'),
      ...cross('PAD_LS', 308, 152, 41, 34, 24), round('PAD_L3', 308, 152, 25, 'L3'),
      ...cross('PAD', 388, 258, 31, 28, 32),
      ...cross('PAD_RS', 512, 258, 41, 34, 24), round('PAD_R3', 512, 258, 25, 'R3'),
      round('PAD_Y', 592, 112, 21, 'Y', '△'), round('PAD_X', 552, 152, 21, 'X', '□'), round('PAD_B', 632, 152, 21, 'B', '○'), round('PAD_A', 592, 192, 21, 'A', '✕'),
      bar('PAD_BACK', 376, 138, 50, 28, 'Back'), round('PAD_GUIDE', 450, 112, 20, 'Guide'), bar('PAD_START', 474, 138, 50, 28, 'Start')
    ];
  }
  const DEVICES = {
    keyboard: { title: 'Клавиатура', items: keyboardItems(), body: [] },
    mouse: { title: 'Мышь', items: mouseItems(), body: ['M 450 8 C 372 8 336 48 336 150 L 336 220 C 336 304 380 350 450 350 C 520 350 564 304 564 220 L 564 150 C 564 48 528 8 450 8 Z'] },
    gamepad: { title: 'Геймпад', items: gamepadItems(), body: ['M 300 82 Q 450 98 600 82 C 682 82 704 150 728 240 C 748 322 716 356 682 352 C 640 348 628 320 580 318 L 320 318 C 272 320 260 348 218 352 C 184 356 152 322 172 240 C 196 150 218 82 300 82 Z'] }
  };
  const deviceOf = key => isGamepad(key) ? 'gamepad' : /^(MOUSE|WHEEL)_/.test(key) ? 'mouse' : 'keyboard';

  // Buttons of a real gamepad, as the browser numbers them ("standard" layout), for assigning by a press.
  const STANDARD_BUTTONS = ['PAD_A', 'PAD_B', 'PAD_X', 'PAD_Y', 'PAD_LB', 'PAD_RB', 'PAD_LT', 'PAD_RT', 'PAD_BACK', 'PAD_START', 'PAD_L3', 'PAD_R3', 'PAD_UP', 'PAD_DOWN', 'PAD_LEFT', 'PAD_RIGHT', 'PAD_GUIDE'];
  const STANDARD_AXES = [['PAD_LS_LEFT', 'PAD_LS_RIGHT'], ['PAD_LS_UP', 'PAD_LS_DOWN'], ['PAD_RS_LEFT', 'PAD_RS_RIGHT'], ['PAD_RS_UP', 'PAD_RS_DOWN']];
  function pressedOnGamepads(pads) {
    const pressed = new Set();
    for (const pad of pads) {
      if (!pad || pad.mapping !== 'standard') continue;
      pad.buttons.forEach((button, index) => { if (STANDARD_BUTTONS[index] && (button.pressed || button.value > .6)) pressed.add(STANDARD_BUTTONS[index]); });
      pad.axes.forEach((value, index) => { if (STANDARD_AXES[index] && Math.abs(value) > .6) pressed.add(STANDARD_AXES[index][value > 0 ? 1 : 0]); });
    }
    return pressed;
  }

  // ---------- dialog ----------
  function svg(name, attributes = {}, ...children) {
    const element = document.createElementNS('http://www.w3.org/2000/svg', name);
    for (const [key, value] of Object.entries(attributes)) if (value !== undefined) element.setAttribute(key, value);
    element.append(...children); return element;
  }
  const textAt = (x, y, text, className) => { const element = svg('text', { x, y, class: className }); element.textContent = text; return element; };
  function drawItem(item) {
    const box = item.d ? svg('path', { d: item.d, class: 'kp-shape' }) : svg('rect', { x: item.x, y: item.y, width: item.w, height: item.h, rx: item.r, class: 'kp-shape' });
    const group = svg('g', { class: `kp-key${item.dead ? ' dead' : ''}` });
    if (item.line) group.append(svg('line', { x1: item.line[0], y1: item.line[1], x2: item.line[2], y2: item.line[3], class: 'kp-line' }));
    group.append(box);
    if (item.sign) group.append(textAt(item.x + item.w / 2, item.y + item.h / 2, item.sign, 'kp-second'));
    if (item.text) {
      const cx = item.x + item.w / 2, cy = item.y + item.h / 2, size = item.text.length > 3 ? ' small' : '';
      if (!item.second) group.append(textAt(cx, cy, item.text, `kp-text${size}`));
      else if (item.w > 60) group.append(textAt(cx - 12, cy, item.text, 'kp-text'), textAt(cx + 16, cy, item.second, 'kp-second'));
      else group.append(textAt(cx - 5, cy - 5, item.text, 'kp-text'), textAt(cx + 8, cy + 9, item.second, 'kp-second'));
    }
    if (item.label) { const { x, y, w, h, text } = item.label; group.append(svg('rect', { x, y, width: w, height: h, rx: 11, class: 'kp-shape' }), textAt(x + w / 2, y + h / 2, text, 'kp-text label')); }
    return group;
  }
  // elements: dialog, title, tabs, stage, mods, hint, pad, padLink, close. onDriverPage opens the page of the driver.
  function createPicker({ elements, driverStatus, onDriverPage }) {
    const { dialog, title, tabs, stage, mods, hint, pad, padLink, close } = elements;
    let current = null, device = 'keyboard';
    const describe = key => { const used = current.used.get(key); return `${KEY_DESCRIPTIONS[key] || `Клавиша ${NAMES[key] || key}`}${used ? ` · уже назначена: ${used}` : ''}`; };
    const idleHint = () => `Сейчас: ${actionLabel(current.key, current.modifiers)}. ${device === 'keyboard' ? 'Ctrl, Shift и Alt включаются отдельно, щелчок по клавише назначает её.' : 'Щёлкните по кнопке, чтобы назначить её.'}`;
    function toggleModifier(name) {
      current.modifiers = canonicalModifiers(current.modifiers.includes(name) ? current.modifiers.filter(item => item !== name) : [...current.modifiers, name]);
      // for a command that is a gamepad button they only wait for the key to be chosen
      if (!isGamepad(current.key)) current.onModifiers([...current.modifiers]);
      refresh();
    }
    function choose(item) {
      if (item.mod) { toggleModifier(item.mod); return; }
      const { onPick, modifiers } = current; dialog.close(); onPick(item.key, isGamepad(item.key) ? [] : modifiers);
    }
    // state of the drawn buttons without redrawing them: keeps the keyboard focus
    function refresh() {
      for (const group of stage.querySelectorAll('[data-key]')) { group.classList.toggle('current', group.dataset.key === current.key); group.classList.toggle('used', current.used.has(group.dataset.key)); }
      for (const button of [...stage.querySelectorAll('[data-mod]'), ...mods.querySelectorAll('.mod')]) { const on = current.modifiers.includes(button.dataset.mod); button.classList.toggle('current', on); button.setAttribute('aria-pressed', String(on)); }
      hint.textContent = idleHint();
    }
    function render() {
      for (const tab of tabs.children) { const on = tab.dataset.device === device; tab.classList.toggle('selected', on); tab.setAttribute('aria-selected', String(on)); }
      const { items, body, title: name } = DEVICES[device], picture = svg('svg', { viewBox: `0 0 ${WIDTH} ${device === 'keyboard' ? 300 : HEIGHT}`, role: 'group', 'aria-label': name, class: `kp-svg ${device}` });
      for (const d of body) picture.append(svg('path', { d, class: 'kp-body' }));
      for (const item of items) {
        const group = drawItem(item); picture.append(group); if (item.dead) continue;
        if (item.key) group.dataset.key = item.key; else group.dataset.mod = item.mod;
        const label = item.mod ? `${MODIFIER_LABELS[item.mod]}: держать вместе с клавишей` : describe(item.key);
        group.setAttribute('role', 'button'); group.setAttribute('tabindex', '0'); group.setAttribute('aria-label', label);
        group.onclick = () => choose(item);
        group.onkeydown = event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); choose(item); } };
        group.onmouseenter = group.onfocus = () => { hint.textContent = label; };
        group.onmouseleave = group.onblur = () => { if (current) hint.textContent = idleHint(); };
      }
      stage.replaceChildren(picture);
      mods.classList.toggle('off', device === 'gamepad'); pad.hidden = device !== 'gamepad';
      if (device === 'gamepad') showDriver();
      refresh();
    }
    async function showDriver() {
      const status = await driverStatus().catch(() => null), missing = !status?.installed;
      pad.classList.toggle('bad', missing); padLink.hidden = !missing;
      pad.firstElementChild.textContent = missing ? 'Для кнопок геймпада нужен бесплатный драйвер ViGEmBus (его же ставит DS4Windows). Он не найден: установите его и перезапустите Voice Keys.'
        : status.merge?.enabled ? 'Голосовые кнопки добавляются к вашему геймпаду в общем виртуальном геймпаде Xbox 360 (настройка «Объединять мой геймпад с голосом»).'
        : 'Игра увидит отдельный виртуальный геймпад Xbox 360. Он подключается, когда вы включаете микрофон в режиме «Нажимать клавиши». Играете своим геймпадом? Включите «Объединять мой геймпад с голосом» в настройках.';
    }
    for (const [id, { title: name }] of Object.entries(DEVICES)) {
      const tab = document.createElement('button'); tab.type = 'button'; tab.dataset.device = id; tab.textContent = name; tab.setAttribute('role', 'tab');
      tab.onclick = () => { device = id; render(); }; tabs.append(tab);
    }
    for (const name of MODIFIERS) { const chip = document.createElement('button'); chip.type = 'button'; chip.className = 'mod'; chip.dataset.mod = name; chip.textContent = MODIFIER_LABELS[name]; chip.onclick = () => toggleModifier(name); mods.append(chip); }
    padLink.onclick = onDriverPage; close.onclick = () => dialog.close();
    dialog.addEventListener('click', event => { if (event.target === dialog) dialog.close(); });
    // used: Map key -> text with the commands that press it already
    return { open({ phrase, key, modifiers, used, onPick, onModifiers }) {
      current = { key, modifiers: canonicalModifiers(modifiers), used, onPick, onModifiers }; device = deviceOf(key);
      title.textContent = phrase ? `Что нажать по слову «${phrase}»` : 'Что нажать'; render(); dialog.showModal(); tabs.querySelector('.selected').focus();
    } };
  }
  return { DEVICES, WIDTH, HEIGHT, deviceOf, pressedOnGamepads, createPicker };
});
