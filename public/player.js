// Video player overlay; the web counterpart of PlayerActivity.java.
(function () {
  var DURATIONS = [10, 15, 20, 30, 45, 60, 90, 120];
  var timer = window.MV.timer;
  var ICONS = {
    back: 'M20,11H7.83l5.59-5.59L12,4l-8,8 8,8 1.41-1.41L7.83,13H20z',
    prev: 'M6,6h2v12H6zM9.5,12l8.5,6V6z',
    next: 'M6,18l8.5-6L6,6zM16,6v12h2V6z',
    autoplay: 'M4,10h12v2H4zM4,6h12v2H4zM4,14h8v2H4zM14,14v6l5-3z',
    subs: 'M19,4H5c-1.11,0-2,.9-2,2v12c0,1.1.89,2,2,2h14c1.1,0 2-.9 2-2V6c0-1.1-.9-2-2-2zM11,11H9.5v-.5h-2v3h2V13H11v1c0,.55-.45,1-1,1H7c-.55,0-1-.45-1-1v-4c0-.55.45-1 1-1h3c.55,0 1,.45 1,1zM18,11h-1.5v-.5h-2v3h2V13H18v1c0,.55-.45,1-1,1h-3c-.55,0-1-.45-1-1v-4c0-.55.45-1 1-1h3c.55,0 1,.45 1,1z',
    star: 'M12,17.27L18.18,21l-1.64-7.03L22,9.24l-7.19-.61L12,2 9.19,8.63 2,9.24l5.46,4.73L5.82,21z',
    timer: 'M15,1H9v2h6zM11,14h2V8h-2zM19.03,7.39l1.42-1.42c-.43-.51-.9-.99-1.41-1.41l-1.42,1.42C16.07,4.74 14.12,4 12,4c-4.97,0-9,4.03-9,9s4.02,9 9,9 9-4.03 9-9c0-2.12-.74-4.07-1.97-5.61zM12,20c-3.87,0-7-3.13-7-7s3.13-7 7-7 7,3.13 7,7-3.13,7-7,7z',
    lock: 'M18,8h-1V6c0-2.76-2.24-5-5-5S7,3.24 7,6v2H6c-1.1,0-2,.9-2,2v10c0,1.1.9,2 2,2h12c1.1,0 2-.9 2-2V10c0-1.1-.9-2-2-2zM9,6c0-1.66 1.34-3 3-3s3,1.34 3,3v2H9z'
  };

  var root, video, titleEl, infoEl, buttons = {}, hls = null, ticker = null;
  var list = [], index = 0, single = false;
  var finishAtEnd = false, exhausted = false, finishingIndex = -1, warned = false, lastTick = 0, lastSave = 0;

  function autoplay() { return window.MV.get('autoplay') === '1'; }
  function subsOn() { return window.MV.get('subs') === '1'; }

  function el(tag, props, parent) {
    var e = document.createElement(tag);
    Object.keys(props || {}).forEach(function (k) { e[k] = props[k]; });
    if (parent) parent.appendChild(e);
    return e;
  }
  function button(parent, name, label, fn) {
    var b = el('button', { type: 'button', title: label }, parent);
    b.setAttribute('aria-label', label);
    b.innerHTML = '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="' + ICONS[name] + '"/></svg><span></span>';
    b.onclick = fn;
    buttons[name] = b;
    return b;
  }
  function toast(text) {
    var t = el('div', { className: 'toast', textContent: text }, document.body);
    t.setAttribute('role', 'status');
    setTimeout(function () { t.remove(); }, 3500);
  }

  function build() {
    root = el('div', { id: 'player', className: 'hidden' }, document.body);
    var bar = el('div', { className: 'pbar-top' }, root);
    button(bar, 'back', 'Zurück', close);
    titleEl = el('div', { className: 'ptitle' }, bar);
    var tools = el('div', { className: 'ptools' }, root);
    button(tools, 'prev', 'Vorherige Sendung', function () { skip(-1); });
    button(tools, 'next', 'Nächste Sendung', function () { skip(1); });
    button(tools, 'autoplay', 'Autoplay', toggleAutoplay);
    button(tools, 'subs', 'Untertitel', toggleSubs);
    button(tools, 'star', 'Zu Favoriten', addFavorite);
    button(tools, 'timer', 'Timer', onTimerButton);
    button(tools, 'lock', 'Letzte Folge: danach sperren', lockAfterThis);
    infoEl = el('div', { className: 'pinfo' }, root);
    video = el('video', { controls: true, autoplay: true, playsInline: true }, root);
    video.addEventListener('ended', onEnded);
    video.addEventListener('error', function () { if (video.getAttribute('src')) onError(); });
    video.addEventListener('pause', save);
    video.addEventListener('playing', function () { lastTick = performance.now(); });
    window.addEventListener('popstate', function () { if (isOpen()) doClose(); });
    window.addEventListener('pagehide', save);
  }

  function isOpen() { return !!root && !root.classList.contains('hidden'); }

  function open(items, start, startSingle) {
    if (!root) build();
    list = items; index = start; single = startSingle;
    var st = timer.status();
    finishAtEnd = st.finishEpisode; exhausted = false; warned = false;
    root.classList.remove('hidden');
    document.body.classList.add('playing');
    if (!(history.state && history.state.player)) history.pushState({ player: true }, '');
    lastTick = performance.now();
    clearInterval(ticker);
    ticker = setInterval(tick, 1000);
    load(index);
    buttons.back.focus();
  }
  function close() {
    if (history.state && history.state.player) history.back();   // popstate closes
    else doClose();
  }
  function doClose() {
    save();
    clearInterval(ticker);
    document.querySelectorAll('dialog').forEach(function (d) { d.remove(); });
    unload();
    root.classList.add('hidden');
    document.body.classList.remove('playing');
    window.onResume();
  }

  function unload() {
    if (hls) { hls.destroy(); hls = null; }
    video.removeAttribute('src');
    video.load();
  }
  function load(i) {
    unload();
    index = i;
    var item = list[i], url = item.url.replace(/^http:/, 'https:');   // an https page must not load http video
    titleEl.textContent = item.title;
    if (/\.m3u8(\?|$)/i.test(url) && window.Hls && window.Hls.isSupported()) {
      hls = new window.Hls();
      hls.subtitleDisplay = subsOn();
      hls.on(window.Hls.Events.SUBTITLE_TRACKS_UPDATED, function () { if (subsOn()) hls.subtitleTrack = 0; update(); });
      hls.on(window.Hls.Events.ERROR, function (_, d) { if (d.fatal) onError(); });
      hls.loadSource(url);
      hls.attachMedia(video);
    } else {
      video.src = url;
    }
    var p = video.play();
    if (p) p.catch(function () {});   // autoplay refused: the play button of the video does it
    update();
  }
  function onError() {
    // a dead stream in a playlist must not stop the whole list
    if (index + 1 < list.length && !stopAtEnd()) load(index + 1);
    else toast('Diese Sendung lässt sich im Browser nicht abspielen (evtl. nur in Deutschland verfügbar).');
  }
  function stopAtEnd() { return (exhausted && finishAtEnd) || (single && !autoplay()); }
  function onEnded() {
    save(true);
    if (!stopAtEnd() && index + 1 < list.length) load(index + 1);
    else close();
  }

  // ---- progress: {id: [positionMs, durationMs]}, the format the list reads ----
  function save(done) {
    var item = list[index];
    if (!item || !item.id || !video.duration || !isFinite(video.duration)) return;
    var dur = Math.round(video.duration * 1000), pos = done === true ? dur : Math.round(video.currentTime * 1000);
    if (pos < 3000) return;
    var all;
    try { all = JSON.parse(window.MV.get('progress') || '{}'); } catch (e) { all = {}; }
    var old = all[item.id];
    if (old && old[0] >= 0.95 * old[1]) return;   // seen to the end: watching again keeps the mark
    all[item.id] = [Math.min(pos, dur), dur];
    window.MV.set('progress', JSON.stringify(all));
  }

  // ---- live: jump between the shows of the programme ----
  function edge() { return video.seekable.length ? video.seekable.end(video.seekable.length - 1) : video.currentTime; }
  function playbackTime() {
    if (hls && hls.playingDate) return hls.playingDate.getTime();
    return Date.now() - Math.max(0, edge() - video.currentTime) * 1000;
  }
  function showAt(l, t) {
    var found = -1;
    l.forEach(function (s, i) { if (s.b <= t) found = i; });
    return found;
  }
  function seekToTime(t) {
    var target = video.currentTime + (t - playbackTime()) / 1000;
    var first = video.seekable.length ? video.seekable.start(0) : 0;
    if (target < first) { toast('Weiter zurück hat der Sender nicht gespeichert'); target = first; }
    video.currentTime = target;
  }
  function skip(dir) {
    var progs = list[index].progs;
    if (!progs) {
      if (list[index + dir]) { save(); load(index + dir); }
      return;
    }
    var t = Math.min(playbackTime(), Date.now()), i = showAt(progs, t);
    if (dir < 0) {
      var target = i >= 0 && t - progs[i].b > 6000 ? i : i - 1;
      if (target < 0) toast('Keine frühere Sendung bekannt');
      else seekToTime(progs[target].b);
    } else if (i >= 0 && progs[i + 1] && progs[i + 1].b < Date.now() - 5000) seekToTime(progs[i + 1].b);
    else video.currentTime = hls && hls.liveSyncPosition ? hls.liveSyncPosition : edge();
  }

  function hhmm(ms) { return new Date(ms).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' }); }
  function update() {
    var item = list[index], progs = item.progs, st = timer.status();
    buttons.prev.disabled = !progs && index === 0;
    buttons.next.disabled = !progs && index === list.length - 1;
    buttons.autoplay.classList.toggle('hidden', !(single && list.length > 1));
    buttons.autoplay.classList.toggle('on', autoplay());
    buttons.subs.classList.toggle('hidden', !(hls && hls.subtitleTracks && hls.subtitleTracks.length));
    buttons.subs.classList.toggle('on', subsOn());
    buttons.star.classList.toggle('hidden', !item.item);
    buttons.timer.classList.toggle('on', st.active);
    buttons.timer.disabled = st.locked;
    buttons.timer.lastChild.textContent = st.active ? Math.max(1, Math.ceil(st.remainingMs / 60000)) + ' min' : '';
    buttons.lock.disabled = exhausted && finishAtEnd;
    var i = progs ? showAt(progs, Math.min(playbackTime(), Date.now())) : -1;
    infoEl.textContent = i < 0 ? '' : hhmm(progs[i].b) + '–' + hhmm(progs[i].e) + ' · ' + progs[i].t;
  }

  function toggleAutoplay() {
    window.MV.set('autoplay', autoplay() ? '0' : '1');
    update();
    toast(autoplay() ? 'Autoplay an: danach kommt der nächste Treffer' : 'Autoplay aus: nach dieser Sendung ist Schluss');
  }
  function toggleSubs() {
    window.MV.set('subs', subsOn() ? '0' : '1');
    if (hls) { hls.subtitleDisplay = subsOn(); hls.subtitleTrack = subsOn() ? 0 : -1; }
    update();
  }
  function addFavorite() {
    var it = list[index].item, favs;
    try { favs = JSON.parse(window.MV.get('favs') || '[]'); } catch (e) { favs = []; }
    if (favs.some(function (f) { return f.id === it.id; })) { toast('★ Ist schon in den Favoriten'); return; }
    favs.unshift(it);
    window.MV.set('favs', JSON.stringify(favs));
    toast('★ Zu Favoriten hinzugefügt');
  }

  // ---- kids timer ----
  function tick() {
    var now = performance.now(), delta = now - lastTick;
    lastTick = now;
    // only real playback time counts
    if (!exhausted && !video.paused && !video.seeking && video.readyState > 2) {
      if (timer.consume(delta)) onBudgetExhausted();
      else {
        var st = timer.status();
        if (st.active && !warned && st.remainingMs <= 60000) { warned = true; toast('Noch eine Minute'); }
      }
    }
    // locked from another tab
    if (!exhausted && timer.status().locked) { close(); return; }
    if (now - lastSave > 5000) { lastSave = now; save(); }
    if (isOpen()) update();
  }
  function onBudgetExhausted() {
    exhausted = true;
    if (finishAtEnd) {
      finishingIndex = index;
      toast('Die Zeit ist um. Diese Folge darf noch zu Ende geschaut werden.');
    } else {
      toast('Die Zeit ist um.');
      close();
    }
  }
  function lockAfterThis() {
    if (!timer.status().pinSet) { newPin(lockAfterThis); return; }
    if (!timer.lockNow()) return;
    exhausted = true; finishAtEnd = true; finishingIndex = index;
    toast('Nach dieser Folge ist gesperrt.');
    update();
  }

  function dialog(title, message) {
    var d = el('dialog', {}, document.body);
    el('h2', { textContent: title }, d);
    if (message) el('p', { textContent: message }, d);
    d.addEventListener('close', function () { d.remove(); });
    return d;
  }
  function askPin(title, message, then) {
    var d = dialog(title, message);
    var input = el('input', { type: 'password', inputMode: 'numeric', maxLength: 4, autocomplete: 'off' }, d);
    input.setAttribute('aria-label', title);
    input.oninput = function () {
      if (input.value.length === 4) { var pin = input.value; d.close(); d.remove(); then(pin); }
    };
    el('button', { type: 'button', textContent: 'Abbrechen', onclick: function () { d.close(); } }, d);
    d.showModal();
    input.focus();
  }
  function pinError(r) { return r.waitSec ? 'Zu viele Versuche. Bitte ' + r.waitSec + ' s warten.' : 'Falsche PIN.'; }
  function newPin(then) {
    askPin('Neue PIN festlegen', '4 Ziffern. Damit wird der Timer beendet und die Sperre aufgehoben.', function (p1) {
      askPin('PIN wiederholen', '', function (p2) {
        if (p1 !== p2) { toast('Die PINs stimmten nicht überein. Nichts wurde geändert.'); return; }
        timer.setPin(p1).then(function (ok) { if (ok) then(); });
      });
    });
  }
  function onTimerButton() {
    var st = timer.status();
    if (st.locked || exhausted) return;
    if (!st.pinSet) newPin(onTimerButton);
    else if (st.active) {
      askPin('Timer beenden', 'PIN zum Beenden:', function (pin) {
        timer.unlock(pin).then(function (r) { toast(r.ok ? 'Timer beendet' : pinError(r)); update(); });
      });
    } else timerDialog();
  }
  function timerDialog() {
    var prefs;
    try { prefs = JSON.parse(window.MV.get('tprefs') || '{}'); } catch (e) { prefs = {}; }
    var min = prefs.min || 30, finish = prefs.finish !== false;
    var d = dialog('Timer starten: wie lange darf geschaut werden?');
    function choice(text, fn) {
      el('button', { type: 'button', textContent: text, onclick: function () { d.close(); d.remove(); fn(); } }, d);
    }
    DURATIONS.forEach(function (m) {
      choice('▶ ' + m + ' min' + (m === min ? '  (zuletzt)' : ''), function () {
        window.MV.set('tprefs', JSON.stringify({ min: m, finish: finish }));
        if (timer.start(m * 60000, finish)) {
          finishAtEnd = finish; warned = false; lastTick = performance.now();
          toast('Timer gestartet: ' + m + ' min');
        }
        update();
      });
    });
    choice('Laufende Folge danach zu Ende schauen: ' + (finish ? 'Ja' : 'Nein'), function () {
      window.MV.set('tprefs', JSON.stringify({ min: min, finish: !finish }));
      timerDialog();
    });
    choice('PIN ändern', function () {
      askPin('Aktuelle PIN', '', function (oldPin) {
        askPin('Neue PIN', '4 Ziffern', function (p) {
          timer.changePin(oldPin, p).then(function (r) { toast(r.ok ? 'PIN geändert.' : pinError(r) + ' Nichts wurde geändert.'); });
        });
      });
    });
    choice('Abbrechen', function () {});
    d.showModal();
  }

  window.Player = { open: open, close: close, isOpen: isOpen };
})();
