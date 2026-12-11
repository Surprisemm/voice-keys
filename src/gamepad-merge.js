'use strict';

// "One gamepad for the game": while it is on, everything the real pad does is repeated by the virtual one, to which the voice commands are added.
// It does not depend on listening: the game needs the pad also when the microphone is off.
const sleep = ms => new Promise(resolve => { setTimeout(resolve, ms).unref?.(); });
function createGamepadMerge({ gamepad, xinput, onChange = () => {}, pause = sleep, searchMs = 1000 }) {
  let running = 0, starts = 0, slot = -1, failure = '';
  async function plugIn() { const result = await gamepad.connect(); failure = result.ok ? '' : result.reason; onChange(); return result.ok; }
  async function loop(own) {
    const alive = () => own === running;
    while (alive()) {
      if (!gamepad.status().connected && !await plugIn()) { await pause(searchMs * 3); continue; }
      if (!alive()) return;
      const mine = gamepad.slot(), found = xinput.slots().find(index => index !== mine);
      if (found === undefined) {
        // Many games listen to the first pad only. With the real pad switched off its place is free: the virtual one is plugged in again and takes it.
        if (mine > 0) { gamepad.disconnect(); await plugIn(); }
        await pause(searchMs); continue;
      }
      slot = found; onChange();
      for (let last = -1; alive(); await xinput.tick()) {
        const now = xinput.read(slot); if (!now) break;
        if (now.packet === last) { if (gamepad.status(false).connected) continue; break; }
        last = now.packet; if (!gamepad.setBase(now.state)) break;
      }
      if (!alive()) return;
      slot = -1; gamepad.setBase(null); onChange();
    }
  }
  return {
    set(value) {
      if (value === Boolean(running)) return;
      slot = -1; failure = '';
      if (value) { running = ++starts; loop(running).catch(error => { failure = error.message; onChange(); }); } else { running = 0; gamepad.setBase(null); }
      onChange();
    },
    rumble(large, small) { if (slot >= 0) xinput.rumble(slot, large, small); },
    enabled: () => Boolean(running),
    // places are counted from 1 for people, 0: none
    status: () => ({ enabled: Boolean(running), realPlace: slot + 1, virtualPlace: gamepad.slot() + 1, failure })
  };
}
module.exports = { createGamepadMerge };
