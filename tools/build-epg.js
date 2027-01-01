// Writes public/epg.json (ZDF family, KiKA, ORF, Sport1). The XMLTV source sends no CORS header,
// so the Pages workflow fetches it ahead of time.
const fs = require('fs');
const zlib = require('zlib');
const Epg = require('../public/epg.js');

const SOURCE = 'https://epgshare01.online/epgshare01/epg_ripper_DE1.xml.gz';
const WANTED = { 'ZDF.de': 'zdf', 'ZDFneo.de': 'zdfneo', 'ZDFinfo.de': 'zdfinfo', 'KIKA.de': 'kika2',
  'ORF.1.de': 'orf1', 'ORF.III.de': 'orf3', 'ORF.SPORT.+.de': 'orfsport', 'SPORT1.de': 'sport1' };

(async () => {
  const res = await fetch(SOURCE, { signal: AbortSignal.timeout(60000) });
  if (!res.ok) throw new Error('HTTP ' + res.status);
  const xml = zlib.gunzipSync(Buffer.from(await res.arrayBuffer())).toString('utf8');
  const now = Date.now();
  const entries = Epg.xmltvEntries(xml, WANTED, now - 6 * 3600000, now + 48 * 3600000);
  if (!Object.keys(entries).length) throw new Error('no programmes found');
  fs.writeFileSync(__dirname + '/../public/epg.json', JSON.stringify(entries));
  console.log(Object.entries(entries).map(([k, v]) => k + ':' + v.length).join(' '));
})();
