const test = require('node:test');
const assert = require('node:assert');
const Epg = require('../public/epg.js');

const XML = `<tv>
<programme start="20261124040000 +0100" stop="20261124050000 +0100" channel="ZDF.de">
 <title lang="de">Eins &amp; Zwei</title>
 <desc lang="de">Text\\nmit Umbruch</desc>
 <icon src="http://x/y.jpg"/>
</programme>
<programme start="20261124050000 +0100" stop="20261124060000 +0100" channel="ZDF.de"><title>Drei</title></programme>
<programme start="20261124050000 +0100" stop="20261124060000 +0100" channel="other"><title>Nein</title></programme>
</tv>`;

test('XMLTV: wanted channels, unescaping, now and next', () => {
  const all = Epg.xmltvEntries(XML, { 'ZDF.de': 'zdf' }, 0);
  assert.deepStrictEqual(Object.keys(all), ['zdf']);
  const o = Epg.nowAndNext(all, Date.parse('2026-11-24T03:30:00Z')).zdf;
  assert.strictEqual(o.t, 'Eins & Zwei');
  assert.strictEqual(o.d, 'Text mit Umbruch');
  assert.strictEqual(o.i, 'https://x/y.jpg');
  assert.strictEqual(o.nt, 'Drei');
  assert.strictEqual(o.l.length, 2);
});

test('gap: the next show stands in; nothing left: null', () => {
  const list = [{ t: 'A', s: '', d: '', i: '', b: 100, e: 200 }];
  assert.strictEqual(Epg.pick(list, 50).t, 'A');
  assert.strictEqual(Epg.pick(list, 300), null);
});

test('ARD JSON', () => {
  const all = Epg.ardEntries({ channels: [{ id: 'br', timeSlots: [[{ title: 'T', broadcastedOn: '2026-11-24T04:00:00+01:00',
    broadcastEnd: '2026-11-24T05:00:00+01:00', images: { aspect16x9: { src: 'https://i?w={width}' } } }]] }] });
  assert.strictEqual(all.br[0].b, Date.parse('2026-11-24T03:00:00Z'));
  assert.strictEqual(all.br[0].i, 'https://i?w=480');
});
