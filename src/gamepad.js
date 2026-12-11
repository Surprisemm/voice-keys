'use strict';

// A virtual Xbox 360 controller. Windows has no SendInput for gamepads, so the buttons go through the ViGEmBus driver
// (the one DS4Windows uses). The driver is spoken to directly: plug a pad in, then send its whole state on every change.
const DRIVER_URL = 'https://github.com/nefarius/ViGEmBus/releases/latest';
// XUSB_REPORT.wButtons
const BUTTONS = {
  PAD_UP: 0x1, PAD_DOWN: 0x2, PAD_LEFT: 0x4, PAD_RIGHT: 0x8, PAD_START: 0x10, PAD_BACK: 0x20, PAD_L3: 0x40, PAD_R3: 0x80,
  PAD_LB: 0x100, PAD_RB: 0x200, PAD_GUIDE: 0x400, PAD_A: 0x1000, PAD_B: 0x2000, PAD_X: 0x4000, PAD_Y: 0x8000
};
// the state of the whole pad for the set of pressed keys: buttons, triggers fully pressed, sticks fully tilted
function padReport(pressed) {
  const has = key => pressed.has(key), axis = (plus, minus) => (has(plus) ? 32767 : 0) - (has(minus) ? 32767 : 0);
  return {
    buttons: Object.entries(BUTTONS).reduce((sum, [key, bit]) => has(key) ? sum | bit : sum, 0),
    leftTrigger: has('PAD_LT') ? 255 : 0, rightTrigger: has('PAD_RT') ? 255 : 0,
    leftX: axis('PAD_LS_RIGHT', 'PAD_LS_LEFT'), leftY: axis('PAD_LS_UP', 'PAD_LS_DOWN'),
    rightX: axis('PAD_RS_RIGHT', 'PAD_RS_LEFT'), rightY: axis('PAD_RS_UP', 'PAD_RS_DOWN')
  };
}

const noSlots = () => [];
// The real pad and the voice as one: buttons of both, the stronger trigger, and a stick direction said by voice wins over the hand on its axis only
// (walking forward by voice, steering by hand).
function mergeReports(real, voice) {
  if (!real) return voice;
  return { buttons: real.buttons | voice.buttons, leftTrigger: Math.max(real.leftTrigger, voice.leftTrigger), rightTrigger: Math.max(real.rightTrigger, voice.rightTrigger),
    leftX: voice.leftX || real.leftX, leftY: voice.leftY || real.leftY, rightX: voice.rightX || real.rightX, rightY: voice.rightY || real.rightY };
}

// The pad stays plugged in between commands: plugging and unplugging would make games pause with "controller disconnected".
// slots: the places taken by gamepads in XInput, to learn which one the virtual pad got. onRumble: the game asks the pad to vibrate.
function createGamepad({ bus = createVigemBus(), slots = noSlots, onRumble = () => {} } = {}) {
  const pressed = new Set();
  let state = 'off', connecting = null, opening = null, failure = '', attempt = 0, base = null, slot = -1;
  function connect() {
    if (state === 'ready') return Promise.resolve({ ok: true });
    if (connecting) return connecting;
    const own = ++attempt; state = 'connecting';
    const previous = opening; // a cancelled connection first finishes and unplugs its pad: the bus holds one pad at a time
    opening = connecting = (async () => {
      await previous;
      try {
        const before = slots(); slot = -1;
        if (own === attempt) await bus.open(onRumble);
        for (let wait = 0; own === attempt && slot < 0 && wait < 20; wait++) {
          slot = slots().find(index => !before.includes(index)) ?? -1;
          if (slot < 0) { if (before.length === 4 || slots === noSlots) break; await new Promise(resolve => setTimeout(resolve, 50)); }
        }
        if (own !== attempt) { bus.close(); return { ok: false, reason: 'Подключение геймпада отменено.' }; }
        state = 'ready'; failure = ''; return { ok: true };
      } catch (error) { bus.close(); if (own === attempt) { state = 'off'; failure = error.message; } return { ok: false, reason: error.message }; }
      finally { if (own === attempt) connecting = null; }
    })();
    return connecting;
  }
  function disconnect() { attempt++; connecting = null; pressed.clear(); base = null; slot = -1; if (state === 'ready') bus.close(); state = 'off'; }
  const submit = () => bus.submit(mergeReports(base, padReport(pressed)));
  // the state of the real pad under the voice commands, null without it; false when there is no virtual pad to show it on
  function setBase(value) {
    base = value; if (state !== 'ready') return false;
    if (submit()) return true;
    disconnect(); return false;
  }
  function edge(key, up) {
    if (state !== 'ready') {
      if (up) { pressed.delete(key); return true; }
      if (state === 'off') connect();
      return false;
    }
    if (up) pressed.delete(key); else pressed.add(key);
    if (submit()) return true;
    // the driver dropped the pad (removed or restarted): the next command plugs in a new one
    failure = 'Виртуальный геймпад отключился. Повторите команду.'; disconnect(); return up;
  }
  return {
    connect, disconnect, setBase, down: key => edge(key, false), up: key => edge(key, true), isDown: key => pressed.has(key),
    reason: () => failure || 'Виртуальный геймпад ещё подключается. Повторите команду.',
    slot: () => slot,
    status: (full = true) => ({ installed: full ? bus.installed() : undefined, connected: state === 'ready' })
  };
}

// ViGEmBus protocol (BusShared.h of ViGEmClient): the numbers are CTL_CODE(0x2a, 0x801 + n, METHOD_BUFFERED, FILE_WRITE_DATA).
const IOCTL = { plugin: 0x2aa004, unplug: 0x2aa008, version: 0x2aa00c, waitReady: 0x2aa010, submit: 0x2aa808, notify: 0x2ae804 }; // the last one also reads
const INTERFACE_GUID = Buffer.from('222be496e9f5f842b043ed0f932f014f', 'hex'); // {96E42B22-F5E9-42F8-B043-ED0F932F014F}
const MAX_SERIAL = 64;
function createVigemBus() {
  let api = null, handle = null, serial = 0;
  function load() {
    if (api) return api;
    const koffi = require('koffi'), cfgmgr = koffi.load('cfgmgr32.dll'), kernel = koffi.load('kernel32.dll');
    return api = {
      listSize: cfgmgr.func('uint32 __stdcall CM_Get_Device_Interface_List_SizeW(_Out_ uint32 *length, _In_ uint8 *guid, void *device, uint32 flags)'),
      list: cfgmgr.func('uint32 __stdcall CM_Get_Device_Interface_ListW(_In_ uint8 *guid, void *device, _Out_ uint8 *buffer, uint32 length, uint32 flags)'),
      createFile: kernel.func('intptr_t __stdcall CreateFileW(str16 name, uint32 access, uint32 share, void *security, uint32 disposition, uint32 flags, void *template)'),
      closeHandle: kernel.func('int __stdcall CloseHandle(intptr_t handle)'),
      ioctl: kernel.func('int __stdcall DeviceIoControl(intptr_t device, uint32 code, _In_ uint8 *input, uint32 inputSize, _Inout_ uint8 *output, uint32 outputSize, _Out_ uint32 *returned, void *overlapped)')
    };
  }
  function devicePath() {
    const { listSize, list } = load(), length = [0];
    if (listSize(length, INTERFACE_GUID, null, 0) !== 0 || length[0] < 2) return '';
    const buffer = Buffer.alloc(length[0] * 2);
    return list(INTERFACE_GUID, null, buffer, length[0], 0) === 0 ? buffer.toString('utf16le').split('\0')[0] : '';
  }
  function openDevice(path) { const opened = load().createFile(path, 0xc0000000, 3, null, 3, 0x80, null); return Number(opened) === -1 ? null : opened; }
  // every request starts with its own size and the number of the pad (or the protocol version)
  function request(size, second) { const buffer = Buffer.alloc(size); buffer.writeUInt32LE(size, 0); buffer.writeUInt32LE(second, 4); return buffer; }
  const send = (code, buffer) => load().ioctl(handle, code, buffer, buffer.length, null, 0, [0], null) !== 0;
  const sendAsync = (code, buffer) => new Promise(resolve => load().ioctl.async(handle, code, buffer, buffer.length, null, 0, [0], null, (error, result) => resolve(!error && result !== 0)));
  function submit(report) {
    if (handle === null) return false;
    const buffer = request(20, serial);
    buffer.writeUInt16LE(report.buttons, 8); buffer.writeUInt8(report.leftTrigger, 10); buffer.writeUInt8(report.rightTrigger, 11);
    buffer.writeInt16LE(report.leftX, 12); buffer.writeInt16LE(report.leftY, 14); buffer.writeInt16LE(report.rightX, 16); buffer.writeInt16LE(report.rightY, 18);
    return send(IOCTL.submit, buffer);
  }
  // Vibration: a request that the driver completes when the game changes it. It waits on a handle of its own, otherwise it would hold up the reports;
  // unplugging the pad ends it.
  async function listenRumble(path, own, onRumble) {
    const second = openDevice(path); if (second === null) return;
    for (;;) {
      const data = request(12, own);
      const ok = await new Promise(resolve => load().ioctl.async(second, IOCTL.notify, data, 12, data, 12, [0], null, (error, result) => resolve(!error && result !== 0)));
      if (!ok || serial !== own) break;
      onRumble(data[8], data[9]);
    }
    load().closeHandle(second);
  }
  async function open(onRumble) {
    const path = devicePath();
    if (!path) throw new Error('Для кнопок геймпада нужен драйвер ViGEmBus, он не найден. Ссылка — в окне выбора кнопки, вкладка «Геймпад».');
    const opened = openDevice(path);
    if (opened === null) throw new Error('Не удалось открыть драйвер ViGEmBus. Перезагрузите компьютер или переустановите драйвер.');
    handle = opened;
    if (!send(IOCTL.version, request(8, 1))) throw new Error('Версия драйвера ViGEmBus не подходит. Установите последнюю.');
    serial = 0;
    for (let number = 1; number <= MAX_SERIAL && !serial; number++) {
      const plugin = request(16, number); plugin.writeUInt16LE(0x045e, 12); plugin.writeUInt16LE(0x028e, 14); // type 0: wired Xbox 360 pad
      if (send(IOCTL.plugin, plugin)) serial = number;
    }
    if (!serial) throw new Error('ViGEmBus не создал виртуальный геймпад.');
    // Windows needs a moment to start the new device. Old drivers do not know this request, so the pad is also probed below.
    await sendAsync(IOCTL.waitReady, request(8, serial));
    // A new pad reports slightly tilted sticks until its state changes, and an unchanged report is ignored: hence a tiny move and back.
    const neutral = padReport(new Set());
    for (let wait = 0; wait < 40; wait++) { if (submit({ ...neutral, leftX: 1 }) && submit(neutral)) { if (onRumble) listenRumble(path, serial, onRumble); return; } await new Promise(resolve => setTimeout(resolve, 50)); }
    throw new Error('Виртуальный геймпад не ответил за 2 секунды.');
  }
  function close() {
    if (handle === null) return;
    if (serial) send(IOCTL.unplug, request(8, serial));
    load().closeHandle(handle); handle = null; serial = 0;
  }
  return { open, close, submit, installed: () => { try { return Boolean(devicePath()); } catch { return false; } } };
}
module.exports = { createGamepad, padReport, mergeReports, BUTTONS, DRIVER_URL };
