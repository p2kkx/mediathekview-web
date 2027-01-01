// The page is the one of the phone app; this provides in the browser what its Java bridge "Android" does there.
(function () {
  var API = 'https://mediathekviewweb.de/api/query';
  var ARD_EPG = 'https://programm-api.ard.de/program/api/program?day=';
  var THUMB_CACHE_MAX = 1500;
  // programme of the channels the ARD API lacks: our id -> channel id at epg.pw
  var PW_EPG = 'https://epg.pw/api/epg.xml?lang=de&channel_id=';
  var PW_IDS = { zdf: 76627, zdfneo: 76739, zdfinfo: 76718, kika2: 76680,
                 orf1: 438442, orf3: 76734, orfsport: 76756, sport1: 76659 };

  function get(key) { return localStorage.getItem('mv.' + key) || ''; }
  function set(key, value) {
    try { localStorage.setItem('mv.' + key, value); } catch (e) { console.warn('storage full, not saved: ' + key, e); }
  }
  function answer(id, obj) { window.onNative(id, JSON.stringify(obj)); }
  function fail(id) { return function (e) { answer(id, { err: String(e && e.message || e) }); }; }

  var timer = window.createTimer({
    get: function (k) { return get('timer.' + k); },
    put: function (k, v) { set('timer.' + k, v); }
  }, Date.now);

  var thumbs;
  try { thumbs = JSON.parse(get('thumbs') || '{}'); } catch (e) { thumbs = {}; }

  function json(url) {
    return fetch(url).then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); });
  }
  function ogImage(u) {
    return fetch(u.href).then(function (r) { return r.text(); }).then(function (html) {
      var tag = /<meta[^>]+(?:property|name)=["']og:image["'][^>]*>/i.exec(html);
      var c = tag && /content=["']([^"']+)["']/i.exec(tag[0]);
      return c ? new URL(c[1].replace(/&amp;/g, '&'), u).href : '';
    });
  }
  // The smallest 16:9 teaser that is still sharp enough.
  function zdfImage(d) {
    var best = '', width = Infinity;
    Object.values(d.document.teaserBild).forEach(function (t) {
      var m = /~(\d+)x(\d+)/.exec(t.url);
      if (m && m[1] >= 384 && +m[1] < width && Math.abs(m[1] / m[2] - 16 / 9) < 0.05) { width = +m[1]; best = t.url; }
    });
    return best;
  }
  // Each broadcaster needs its own way: most pages cannot be read by a browser, their data interfaces can.
  // '' (3sat, ORF, ARTE): the list shows a frame of the video instead.
  function preview(pageUrl) {
    var u;
    try { u = new URL(pageUrl); } catch (e) { return Promise.resolve(''); }
    var host = u.hostname.replace(/^www\./, '');
    if (host === 'ardmediathek.de') {
      return json('https://api.ardmediathek.de/page-gateway/pages/ard/item/' +
        encodeURIComponent(u.pathname.split('/').filter(Boolean).pop())).then(function (d) {
        return d.widgets[0].image.src.replace('{width}', '480');
      });
    }
    if (host === 'zdf.de' || host === 'zdfheute.de') {
      return json('https://zdf-prod-futura.zdf.de/mediathekV2/document/' +
        u.pathname.split('/').filter(Boolean).pop().replace(/\.html$/, '')).then(zdfImage);
    }
    if (host === 'srf.ch' && u.searchParams.get('urn')) {
      return json('https://il.srgssr.ch/integrationlayer/2.0/mediaComposition/byUrn/' +
        encodeURIComponent(u.searchParams.get('urn')) + '.json').then(function (d) { return d.chapterList[0].imageUrl; });
    }
    if (host === 'kika.de' || host === 'phoenix.de' || host === 'p.dw.com' || host === 'dw.com') {
      u.protocol = 'https:';
      return ogImage(u);
    }
    return Promise.resolve('');
  }

  var pwCache = null, pwAt = 0;
  // one small XMLTV file per channel, kept for an hour
  function pwEntries(now) {
    if (pwCache && now - pwAt < 3600000) return Promise.resolve(pwCache);
    var from = now - 6 * 3600000;
    var date = new Date(from).toISOString().slice(0, 10).replace(/-/g, '');   // the file covers about two days from here
    var all = {};
    return Promise.all(Object.keys(PW_IDS).map(function (ours) {
      var wanted = {};
      wanted[PW_IDS[ours]] = ours;
      return fetch(PW_EPG + PW_IDS[ours] + '&date=' + date)
        .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.text(); })
        .then(function (xml) { Object.assign(all, window.Epg.xmltvEntries(xml, wanted, from)); })
        .catch(function (e) { console.warn('no programme for ' + ours, e); });
    })).then(function () {
      if (!Object.keys(all).length) throw new Error('no programme data');
      pwCache = all; pwAt = now;
      return all;
    });
  }

  var downloads = 0;
  window.addEventListener('beforeunload', function (e) { if (downloads) e.preventDefault(); });
  // Where the browser can write files (Chromium) the video is streamed to disk; elsewhere it opens
  // in a new tab to be saved from there (a download attribute is ignored for other servers).
  function download(url, name) {
    url = url.replace(/^http:/, 'https:');
    if (!window.showSaveFilePicker) {
      window.open(url, '_blank', 'noopener');
      note('Video im neuen Tab: dort über das Menü speichern.', 6000);
      return;
    }
    window.showSaveFilePicker({ suggestedName: name }).then(function (file) {
      var box = note('Download läuft …');
      var done = 0;
      downloads++;
      return fetch(url).then(function (r) {
        if (!r.ok) throw new Error('HTTP ' + r.status);
        var total = +r.headers.get('Content-Length');
        var count = new TransformStream({ transform: function (chunk, out) {
          done += chunk.byteLength;
          box.textContent = 'Download: ' + (total ? Math.floor(100 * done / total) + ' %' : Math.round(done / 1e6) + ' MB') + ' · ' + name;
          out.enqueue(chunk);
        } });
        return file.createWritable().then(function (w) { return r.body.pipeThrough(count).pipeTo(w); });
      }).then(function () { note('Download fertig: ' + name, 5000); }, function (e) {
        console.warn('download failed', e);
        note('Download fehlgeschlagen.', 5000);
      }).then(function () { downloads--; box.remove(); });
    }, function () {});   // dialog cancelled
  }
  function note(text, ms) {
    var t = document.createElement('div');
    t.className = 'toast';
    t.setAttribute('role', 'status');
    t.textContent = text;
    document.body.appendChild(t);
    if (ms) setTimeout(function () { t.remove(); }, ms);
    return t;
  }

  window.MV = { get: get, set: set, timer: timer };
  window.Android = {
    getStore: get,
    setStore: set,
    // text/plain avoids a CORS preflight, which the server does not answer
    search: function (body, id) {
      fetch(API, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: body })
        .then(function (r) { return r.json(); }).then(function (d) { answer(id, d); }, fail(id));
    },
    playList: function (itemsJson, start, single) {
      if (timer.status().locked) return false;
      window.Player.open(JSON.parse(itemsJson), start, single);
      return true;
    },
    timerStatus: function () { return JSON.stringify(timer.status()); },
    thumbCached: function (id) { return thumbs[id] || ''; },
    thumb: function (id, pageUrl, callbackId) {
      preview(pageUrl).catch(function () { return ''; }).then(function (url) {
        if (url) {
          if (Object.keys(thumbs).length >= THUMB_CACHE_MAX) thumbs = {};
          thumbs[id] = url;
          set('thumbs', JSON.stringify(thumbs));
        }
        answer(callbackId, { u: url });
      });
    },
    epg: function (callbackId, source) {
      var now = Date.now();
      // the ARD program day starts at 05:30
      var day = new Date(now - 6 * 3600000).toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' });
      (source === 'ard' ? json(ARD_EPG + day).then(window.Epg.ardEntries) : pwEntries(now))
        .then(function (all) { answer(callbackId, { ch: window.Epg.nowAndNext(all, now) }); }, fail(callbackId));
    },
    download: download,
    showKeyboard: function () {},
    exit: function () {}
  };

  // mouse: right click opens the menu that holding opens on a touch screen
  var pointer = 'mouse';
  document.addEventListener('pointerdown', function (e) { pointer = e.pointerType; }, true);
  document.addEventListener('contextmenu', function (e) {
    var b = e.target.closest && e.target.closest('button');
    if (b && b.onLongPress && pointer === 'mouse') { e.preventDefault(); b.onLongPress(); }
  });
  // Escape = the Back key of the phone
  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Escape' || document.querySelector('dialog[open]')) return;
    if (window.Player.isOpen()) window.Player.close();
    else if (window.onBack) window.onBack();
  });
})();
