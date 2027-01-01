const test = require('node:test');
const assert = require('node:assert');
const createTimer = require('../public/timer.js');

function setup() {
  const store = new Map(), clock = { t: 1000000 };
  const timer = createTimer({ get: (k) => store.get(k) || '', put: (k, v) => store.set(k, v) }, () => clock.t);
  return { store, clock, timer };
}

test('no PIN: neither timer nor lock', () => {
  const { timer } = setup();
  assert.strictEqual(timer.start(1000, true), false);
  assert.strictEqual(timer.lockNow(), false);
});

test('budget runs out, locks, PIN releases', async () => {
  const { timer, store } = setup();
  assert.strictEqual(await timer.setPin('1234'), true);
  assert.strictEqual(await timer.setPin('9999'), false);
  assert.ok(!store.get('pinHash').includes('1234'));
  assert.strictEqual(timer.start(10000, false), true);
  assert.strictEqual(timer.consume(4000), false);
  assert.strictEqual(timer.status().remainingMs, 6000);
  assert.strictEqual(timer.consume(6000), true);
  assert.strictEqual(timer.status().locked, true);
  assert.strictEqual(timer.start(10000, false), false);
  assert.strictEqual((await timer.unlock('0000')).ok, false);
  assert.strictEqual((await timer.unlock('1234')).ok, true);
  assert.strictEqual(timer.status().locked, false);
});

test('three wrong tries cost 30 s, lock releases after 12 h', async () => {
  const { timer, clock } = setup();
  await timer.setPin('1234');
  timer.lockNow();
  await timer.unlock('0000');
  await timer.unlock('0000');
  assert.strictEqual((await timer.unlock('0000')).waitSec, 30);
  assert.strictEqual((await timer.unlock('1234')).ok, false);
  clock.t += 12 * 3600000;
  assert.strictEqual(timer.status().locked, false);
});
