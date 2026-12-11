'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { DEFAULTS, KEYS, GAMEPAD_KEYS, KEY_LABELS, KEY_DESCRIPTIONS, validateConfig, actionLabel } = require('../src/core');
const { createGamepad, padReport, BUTTONS } = require('../src/gamepad');
const { createKeyController } = require('../src/key-controller');
const { DEVICES, WIDTH, HEIGHT, deviceOf, pressedOnGamepads } = require('../ui/key-picker');

const config = mappings => validateConfig({ ...DEFAULTS, mappings: mappings.map((item, index) => ({ id: `m${index}`, language: 'ru', ...item })) });
function fakeBus({ fail = '' } = {}) {
  const bus = { reports: [], opened: 0, closed: 0, alive: true, installed: () => !fail,
    open: async () => { bus.opened++; if (fail) throw new Error(fail); }, close: () => { bus.closed++; }, submit: report => { if (bus.alive) bus.reports.push(report); return bus.alive; } };
  return bus;
}
const controllerFor = pad => createKeyController({ down: pad.down, up: pad.up, isDown: pad.isDown, reason: pad.reason });

test('gamepad buttons are assignable with any action, without Ctrl/Shift/Alt, and are named', () => {
  for (const key of GAMEPAD_KEYS) {
    const mapping = config([{ phrase: 'удар', key, actionType: 'toggle', modifiers: ['CTRL'] }]).mappings[0];
    assert.deepEqual([mapping.key, mapping.actionType, mapping.modifiers], [key, 'toggle', []]);
    assert.ok(KEY_LABELS[key] && KEY_DESCRIPTIONS[key], key);
  }
  assert.equal(new Set(GAMEPAD_KEYS.map(key => actionLabel(key))).size, GAMEPAD_KEYS.length);
  assert.throws(() => validateConfig({ ...DEFAULTS, holdKey: 'PAD_A' }), /клавишу клавиатуры/);
});
test('every gamepad button changes the state of the pad, each in its own way', () => {
  const neutral = JSON.stringify(padReport(new Set())), states = GAMEPAD_KEYS.map(key => JSON.stringify(padReport(new Set([key]))));
  assert.equal(new Set([...states, neutral]).size, GAMEPAD_KEYS.length + 1);
  assert.equal(new Set(Object.values(BUTTONS)).size, 15);
  const both = padReport(new Set(['PAD_A', 'PAD_LT', 'PAD_LS_UP', 'PAD_RS_LEFT']));
  assert.deepEqual([both.buttons, both.leftTrigger, both.leftY, both.rightX], [0x1000, 255, 32767, -32767]);
});
test('pressing and releasing go through one shared pad state; stop returns it to neutral', async () => {
  const bus = fakeBus(), pad = createGamepad({ bus }); assert.deepEqual(await pad.connect(), { ok: true });
  const keys = controllerFor(pad);
  keys.perform({ key: 'PAD_LS_UP', actionType: 'toggle' }); keys.perform({ key: 'PAD_A', durationMs: 5000 });
  const held = bus.reports.at(-1); assert.deepEqual([held.buttons, held.leftY], [0x1000, 32767]);
  keys.cancelAll(); assert.deepEqual(bus.reports.at(-1), padReport(new Set()));
});
test('without the driver a command fails with the reason, and the pad is plugged in only once', async () => {
  const bus = fakeBus({ fail: 'нет драйвера' }), pad = createGamepad({ bus });
  assert.deepEqual(await pad.connect(), { ok: false, reason: 'нет драйвера' });
  const outcome = await controllerFor(pad).perform({ key: 'PAD_A' }); assert.equal(outcome.ok, false); assert.equal(outcome.reason, 'нет драйвера');
  const good = fakeBus(), second = createGamepad({ bus: good }); await Promise.all([second.connect(), second.connect()]); await second.connect(); assert.equal(good.opened, 1);
});
test('a pad that the driver dropped is plugged in again', async () => {
  const bus = fakeBus(), pad = createGamepad({ bus }); await pad.connect(); bus.alive = false;
  assert.equal(pad.down('PAD_A'), false); assert.equal(pad.status().connected, false); assert.equal(pad.isDown('PAD_A'), false);
  bus.alive = true; await pad.connect(); assert.equal(pad.down('PAD_A'), true); assert.equal(bus.opened, 2);
});
test('disconnecting while the pad is being plugged in leaves it unplugged', async () => {
  const pad = createGamepad({ bus: fakeBus() }), pending = pad.connect(); pad.disconnect();
  assert.equal((await pending).ok, false); assert.equal(pad.status().connected, false);
});
test('the drawings contain every assignable key exactly once, inside the picture and on its own device', () => {
  const drawn = Object.entries(DEVICES).flatMap(([device, { items }]) => items.filter(item => item.key).map(item => ({ device, ...item })));
  assert.deepEqual(drawn.map(item => item.key).sort(), [...KEYS].sort());
  for (const item of drawn) {
    assert.equal(deviceOf(item.key), item.device, item.key);
    for (const box of [item, item.label].filter(box => box?.w)) assert.ok(box.x >= 0 && box.y >= 0 && box.x + box.w <= WIDTH && box.y + box.h <= HEIGHT, item.key);
  }
});
test('a press on a real gamepad is recognised: buttons, triggers and sticks; small stick drift is not', () => {
  const pad = (buttons = {}, axes = [0, 0, 0, 0], mapping = 'standard') => ({ mapping, axes, buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: false, value: buttons[i] || 0 })) });
  assert.deepEqual([...pressedOnGamepads([null, pad({ 0: 1 })])], ['PAD_A']);
  assert.deepEqual([...pressedOnGamepads([pad({ 7: .9 }, [0, -1, 0, 0])])], ['PAD_RT', 'PAD_LS_UP']);
  assert.deepEqual([...pressedOnGamepads([pad({}, [.2, -.3, 0, 0]), pad({ 0: 1 }, [], '')])], []);
});

// ---------- one gamepad for the game: the real pad and the voice ----------
const { mergeReports } = require('../src/gamepad');
const { createGamepadMerge } = require('../src/gamepad-merge');
const settle = () => new Promise(resolve => setImmediate(resolve));
// XInput with places 0..3; a pad plugged into the bus takes the first free place, like in Windows
function fakeWorld(realPlaces = [0]) {
  const places = new Map(realPlaces.map(index => [index, { packet: 1, state: padReport(new Set()) }])), rumbles = [];
  const bus = { ...fakeBus(), open: async () => { bus.opened++; let index = 0; while (places.has(index)) index++; places.set(index, { virtual: true }); bus.place = index; },
    close: () => { bus.closed++; places.delete(bus.place); }, submit: report => { if (!places.has(bus.place)) return false; bus.reports.push(report); return true; } };
  const xinput = { slots: () => [...places.keys()].sort(), read: index => places.get(index)?.state ? places.get(index) : places.has(index) ? { packet: 0, state: {} } : null,
    rumble: (index, large, small) => rumbles.push([index, large, small]), tick: settle };
  return { places, bus, xinput, rumbles, press: (index, keys) => places.set(index, { packet: places.get(index).packet + 1, state: padReport(new Set(keys)) }) };
}
test('merged pad: hands and voice add up; a stick direction said by voice wins on its axis only', () => {
  const hand = padReport(new Set(['PAD_B', 'PAD_LS_LEFT'])); hand.leftTrigger = 100;
  const merged = mergeReports(hand, padReport(new Set(['PAD_A', 'PAD_LS_UP', 'PAD_LT'])));
  assert.deepEqual(merged, { buttons: 0x3000, leftTrigger: 255, rightTrigger: 0, leftX: -32767, leftY: 32767, rightX: 0, rightY: 0 });
  assert.deepEqual(mergeReports(null, padReport(new Set(['PAD_A']))), padReport(new Set(['PAD_A'])));
});
test('merging repeats the real pad on the virtual one, adds voice presses, passes vibration back and stops cleanly', async () => {
  const world = fakeWorld([0]), pad = createGamepad({ bus: world.bus, slots: world.xinput.slots });
  const merge = createGamepadMerge({ gamepad: pad, xinput: world.xinput, pause: settle });
  merge.set(true); for (let i = 0; i < 5; i++) await settle();
  assert.deepEqual(merge.status(), { enabled: true, realPlace: 1, virtualPlace: 2, failure: '' });
  world.press(0, ['PAD_X', 'PAD_RS_DOWN']); await settle(); await settle();
  pad.down('PAD_A'); assert.deepEqual([world.bus.reports.at(-1).buttons, world.bus.reports.at(-1).rightY], [0x5000, -32767]);
  merge.rumble(200, 10); assert.deepEqual(world.rumbles, [[0, 200, 10]]);
  merge.set(false); await settle(); await settle(); pad.up('PAD_A');
  assert.deepEqual(world.bus.reports.at(-1), padReport(new Set()));
});
test('with the real pad switched off the virtual one moves to the first place; the real pad then comes back as the second', async () => {
  const world = fakeWorld([0]), pad = createGamepad({ bus: world.bus, slots: world.xinput.slots });
  const merge = createGamepadMerge({ gamepad: pad, xinput: world.xinput, pause: settle });
  merge.set(true); for (let i = 0; i < 5; i++) await settle();
  assert.equal(merge.status().virtualPlace, 2);
  world.places.delete(0); for (let i = 0; i < 10; i++) await settle();
  assert.deepEqual([merge.status().virtualPlace, merge.status().realPlace], [1, 0]);
  world.places.set(1, { packet: 1, state: padReport(new Set()) }); for (let i = 0; i < 10; i++) await settle();
  assert.deepEqual([merge.status().virtualPlace, merge.status().realPlace], [1, 2]);
  merge.set(false);
});
test('without the driver merging reports why and does not press anything', async () => {
  const world = fakeWorld([0]), bus = fakeBus({ fail: 'нет драйвера' }), pad = createGamepad({ bus, slots: world.xinput.slots });
  const merge = createGamepadMerge({ gamepad: pad, xinput: world.xinput, pause: settle });
  merge.set(true); for (let i = 0; i < 5; i++) await settle();
  assert.equal(merge.status().failure, 'нет драйвера'); assert.equal(bus.reports.length, 0); merge.set(false);
});
test('the gamepad merge setting is off unless turned on', () => {
  assert.equal(validateConfig({ ...DEFAULTS }).gamepadMerge, false);
  assert.equal(validateConfig({ ...DEFAULTS, gamepadMerge: true }).gamepadMerge, true);
});
