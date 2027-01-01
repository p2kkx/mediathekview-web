// The page is the one of the phone app; this provides in the browser what its Java bridge "Android" does there.
(function () {
  var API = 'https://mediathekviewweb.de/api/query';
  var ARD_EPG = 'https://programm-api.ard.de/program/api/program?day=';
  var THUMB_CACHE_MAX = 1500;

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
  // Only these broadcasters allow the browser to read their data; the others show the title instead.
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
    if (host === 'arte.tv') {
      var m = /^\/(\w\w)\/videos\/([\w-]+)/.exec(u.pathname);
      if (!m) return Promise.resolve('');
      return json('https://api.arte.tv/api/player/v2/config/' + m[1] + '/' + m[2]).then(function (d) {
        return d.data.attributes.metadata.images[0].url;
      });
    }
    if (host === 'kika.de' || host === 'phoenix.de') {
      u.protocol = 'https:';
      return fetch(u.href).then(function (r) { return r.text(); }).then(function (html) {
        var tag = /<meta[^>]+(?:property|name)=["']og:image["'][^>]*>/i.exec(html);
        var c = tag && /content=["']([^"']+)["']/i.exec(tag[0]);
        return c ? new URL(c[1].replace(/&amp;/g, '&'), u).href : '';
      });
    }
    return Promise.resolve('');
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
      (source === 'ard' ? json(ARD_EPG + day).then(window.Epg.ardEntries) : json('epg.json'))
        .then(function (all) { answer(callbackId, { ch: window.Epg.nowAndNext(all, now) }); }, fail(callbackId));
    },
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
