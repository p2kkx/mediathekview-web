// Kids timer: a budget of playback time, a lock once it is used up, and a 4-digit PIN.
// Port of TimerStore.java of the phone app. In a browser this only guards this page.
(function (root) {
  var LOCK_RELEASE_MS = 12 * 3600000, FREE_PIN_TRIES = 3, PIN_DELAY_MS = 30000;

  function validPin(pin) { return /^\d{4}$/.test(pin || ''); }
  function hash(salt, pin) {
    return crypto.subtle.digest('SHA-256', new TextEncoder().encode(salt + pin)).then(function (d) {
      return Array.from(new Uint8Array(d), function (b) { return ('0' + b.toString(16)).slice(-2); }).join('');
    });
  }

  function createTimer(kv, now) {
    function num(k) { return parseInt(kv.get(k), 10) || 0; }
    function put(o) { Object.keys(o).forEach(function (k) { kv.put(k, String(o[k])); }); }
    function clear() { put({ lockedAt: 0, active: 0, remaining: 0 }); }
    function status() {
      if (num('lockedAt') > 0 && now() - num('lockedAt') >= LOCK_RELEASE_MS) clear();
      var lockedAt = num('lockedAt'), active = kv.get('active') === '1';
      return {
        pinSet: !!kv.get('pinHash'), active: active, finishEpisode: kv.get('finish') === '1',
        locked: lockedAt > 0, remainingMs: active ? num('remaining') : 0,
        unlockInMs: lockedAt > 0 ? Math.max(0, LOCK_RELEASE_MS - (now() - lockedAt)) : 0
      };
    }
    function storePin(pin) {
      var salt = Array.from(crypto.getRandomValues(new Uint8Array(8))).join('.');
      return hash(salt, pin).then(function (h) { put({ pinSalt: salt, pinHash: h, fails: 0, nextTry: 0 }); });
    }
    // resolves {ok, waitSec}
    function verify(pin) {
      var t = now();
      if (t < num('nextTry')) return Promise.resolve({ ok: false, waitSec: Math.ceil((num('nextTry') - t) / 1000) });
      return hash(kv.get('pinSalt') || '', pin).then(function (h) {
        if (validPin(pin) && h === kv.get('pinHash')) { put({ fails: 0 }); return { ok: true, waitSec: 0 }; }
        put({ fails: num('fails') + 1 });
        if (num('fails') < FREE_PIN_TRIES) return { ok: false, waitSec: 0 };
        put({ nextTry: t + PIN_DELAY_MS });
        return { ok: false, waitSec: PIN_DELAY_MS / 1000 };
      });
    }
    return {
      status: status,
      verify: verify,
      start: function (ms, finishEpisode) {
        var s = status();
        if (!s.pinSet || s.locked || s.active || !(ms > 0)) return false;
        put({ active: 1, remaining: ms, finish: finishEpisode ? 1 : 0 });
        return true;
      },
      lockNow: function () {
        if (!kv.get('pinHash')) return false;
        if (!status().locked) put({ active: 0, remaining: 0, lockedAt: now() });
        return true;
      },
      // true when the budget just ran out (the lock is set)
      consume: function (ms) {
        if (!status().active || !(ms > 0)) return false;
        var left = num('remaining') - Math.round(ms);
        if (left > 0) { put({ remaining: left }); return false; }
        put({ remaining: 0, active: 0, lockedAt: now() });
        return true;
      },
      setPin: function (pin) {
        if (!validPin(pin) || kv.get('pinHash')) return Promise.resolve(false);
        return storePin(pin).then(function () { return true; });
      },
      changePin: function (oldPin, newPin) {
        if (!validPin(newPin)) return Promise.resolve({ ok: false, waitSec: 0 });
        return verify(oldPin).then(function (r) { return r.ok ? storePin(newPin).then(function () { return r; }) : r; });
      },
      unlock: function (pin) {
        return verify(pin).then(function (r) { if (r.ok) clear(); return r; });
      }
    };
  }

  if (typeof module !== 'undefined') module.exports = createTimer;
  else root.createTimer = createTimer;
})(this);
