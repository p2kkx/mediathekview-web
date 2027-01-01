// Programme data for the live tab ("now" and "next" per channel). Port of Epg.java of the phone app.
(function (root) {
  function cleanDesc(s) { return String(s || '').replace(/\\r\\n|\\n|\\r/g, ' ').replace(/\s+/g, ' ').trim(); }
  function unescape(s) {
    return s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')
      .replace(/&apos;|&#39;/g, "'").replace(/&amp;/g, '&').trim();
  }
  // XMLTV time like "20261124043000 +0000"
  function parseXmltvTime(s) {
    var m = /(\d{4})(\d\d)(\d\d)(\d\d)(\d\d)(\d\d) ?([+-]\d{4})?/.exec(s || '');
    if (!m) return NaN;
    var z = m[7] || '+0000';
    return Date.parse(m[1] + '-' + m[2] + '-' + m[3] + 'T' + m[4] + ':' + m[5] + ':' + m[6] + z.slice(0, 3) + ':' + z.slice(3));
  }
  // XMLTV text -> {ourId: [entry]}; wanted maps XMLTV channel ids to ours
  function xmltvEntries(xml, wanted, fromMs, toMs) {
    var out = {}, re = /<programme\s([^>]*)>([\s\S]*?)<\/programme>/g, m;
    while ((m = re.exec(xml))) {
      var attrs = {};
      m[1].replace(/(\w+)="([^"]*)"/g, function (_, k, v) { attrs[k] = v; });
      var id = wanted[attrs.channel];
      if (!id) continue;
      var body = m[2];
      var tag = function (t) {
        var x = new RegExp('<' + t + '(?:\\s[^>]*)?>([\\s\\S]*?)</' + t + '>').exec(body);
        return x ? unescape(x[1]) : '';
      };
      var icon = /<icon[^>]*src="([^"]+)"/.exec(body);
      var e = { t: tag('title'), s: tag('sub-title'), d: cleanDesc(tag('desc')).slice(0, 300),
                i: icon ? unescape(icon[1]).replace(/^http:/, 'https:') : '',
                b: parseXmltvTime(attrs.start), e: parseXmltvTime(attrs.stop) };
      if (e.b >= 0 && e.e > fromMs && !(e.b > toMs)) (out[id] = out[id] || []).push(e);
    }
    return out;
  }
  function ardEntries(json) {
    var out = {};
    json.channels.forEach(function (ch) {
      var list = [];
      (ch.timeSlots || []).forEach(function (slot) {
        (slot || []).forEach(function (j) {
          var b = Date.parse(j.broadcastedOn), e = Date.parse(j.broadcastEnd);
          if (isNaN(b) || isNaN(e)) return;
          var img = j.images && j.images.aspect16x9;
          list.push({ t: j.title || '', s: j.subline || '', d: cleanDesc(j.synopsis),
                      i: img && img.src ? img.src.replace('{width}', '480') : '', b: b, e: e });
        });
      });
      out[ch.id] = list;
    });
    return out;
  }
  // What is on now and what follows. In a gap the next show takes the place of the current one.
  function pick(list, now) {
    var sorted = (list || []).slice().sort(function (x, y) { return x.b - y.b; });
    var cur = null, next = [];
    sorted.forEach(function (e) {
      if (e.b <= now && now < e.e) cur = e;
      else if (e.b > now) next.push(e);
    });
    var ni = 0, main = cur;
    if (!main) {
      if (!next.length) return null;
      main = next[0]; ni = 1;
    }
    var o = { t: main.t, s: main.s, d: main.d, i: main.i, b: main.b, e: main.e };
    if (next[ni]) { o.nt = next[ni].t; o.nb = next[ni].b; }
    var before = sorted.filter(function (e) { return e.b <= now && e.e > now - 6 * 3600000; });
    o.l = before.slice(-10).concat(next.slice(0, 2)).map(function (e) {
      return { t: e.t, s: e.s, d: e.d.slice(0, 300), b: e.b, e: e.e };
    });
    return o;
  }
  function nowAndNext(all, now) {
    var out = {};
    Object.keys(all).forEach(function (k) { var o = pick(all[k], now); if (o) out[k] = o; });
    return out;
  }

  var api = { cleanDesc: cleanDesc, parseXmltvTime: parseXmltvTime, xmltvEntries: xmltvEntries,
              ardEntries: ardEntries, pick: pick, nowAndNext: nowAndNext };
  if (typeof module !== 'undefined') module.exports = api;
  else root.Epg = api;
})(this);
