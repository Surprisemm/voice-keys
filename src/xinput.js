'use strict';
// Real gamepads as games see them: XInput has four places, a pad takes the first free one and keeps it until it is switched off.
// Covers Xbox pads and compatible ones (8BitDo and others in Xbox mode), by cable or through a receiver.
function createXInput() {
  const koffi = require('koffi'), xinput = koffi.load('xinput1_4.dll'), kernel = koffi.load('kernel32.dll');
  // entry 100 is XInputGetState that also reports the Guide button
  const getState = xinput.func('__stdcall', 100, 'uint32', ['uint32', koffi.out('uint8 *')]);
  const setState = xinput.func('uint32 __stdcall XInputSetState(uint32 index, _In_ uint8 *vibration)');
  const createTimer = kernel.func('intptr_t __stdcall CreateWaitableTimerExW(void *security, void *name, uint32 flags, uint32 access)');
  const setTimer = kernel.func('int __stdcall SetWaitableTimer(intptr_t timer, _In_ int64 *due, int32 period, void *routine, void *argument, int resume)');
  const wait = kernel.func('uint32 __stdcall WaitForSingleObject(intptr_t handle, uint32 milliseconds)');
  const timer = createTimer(null, null, 2, 0x1f0003); // high resolution: ordinary timers of a background program tick every 15 ms
  const buffer = Buffer.alloc(16);
  function read(index) {
    if (getState(index, buffer) !== 0) return null;
    return { packet: buffer.readUInt32LE(0), state: { buttons: buffer.readUInt16LE(4), leftTrigger: buffer[6], rightTrigger: buffer[7],
      leftX: buffer.readInt16LE(8), leftY: buffer.readInt16LE(10), rightX: buffer.readInt16LE(12), rightY: buffer.readInt16LE(14) } };
  }
  return {
    read, slots: () => [0, 1, 2, 3].filter(index => read(index)),
    rumble(index, large, small) { const data = Buffer.alloc(4); data.writeUInt16LE(large * 257, 0); data.writeUInt16LE(small * 257, 2); setState(index, data); },
    // about two milliseconds, waited for outside the main thread
    tick: () => new Promise(resolve => { if (!timer || !setTimer(timer, [-20000], 0, null, null, 0)) setTimeout(resolve, 4); else wait.async(timer, 100, () => resolve()); })
  };
}
module.exports = { createXInput };
