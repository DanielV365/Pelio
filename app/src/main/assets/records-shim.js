/* Remplace le service "actions" (records.*) de Meta AI par un stockage local au téléphone. */
(function () {
  var PREFIX = 'records_v1:';
  var mem = {};
  var realFetch = window.fetch ? window.fetch.bind(window) : null;

  function load(c) {
    if (mem[c]) return mem[c];
    var arr = [];
    try {
      var s = window.localStorage.getItem(PREFIX + c);
      if (s) arr = JSON.parse(s) || [];
    } catch (e) {}
    mem[c] = arr;
    return arr;
  }
  function save(c) {
    try { window.localStorage.setItem(PREFIX + c, JSON.stringify(mem[c] || [])); } catch (e) {}
  }
  function newId() {
    try { if (window.crypto && crypto.randomUUID) return crypto.randomUUID(); } catch (e) {}
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
  }
  function fail(msg) { throw new Error(msg); }

  function handle(action, a) {
    a = a || {};
    var c = a.collection;
    if (typeof c !== 'string' || !c) fail('collection manquante');
    var list = load(c);
    var now = new Date().toISOString();
    var i;
    if (action === 'records.list') {
      return { records: list.map(function (r) { return JSON.parse(JSON.stringify(r)); }) };
    }
    if (action === 'records.create') {
      if (a.idempotency_key) {
        for (i = 0; i < list.length; i++) {
          if (list[i]._key === a.idempotency_key) return { id: list[i].id, createdAt: list[i].createdAt };
        }
      }
      var rec = { id: newId(), value: a.value, createdAt: now, updatedAt: now };
      if (a.idempotency_key) rec._key = a.idempotency_key;
      list.push(rec);
      save(c);
      return { id: rec.id, createdAt: rec.createdAt };
    }
    if (action === 'records.replace') {
      for (i = 0; i < list.length; i++) {
        if (String(list[i].id) === String(a.id)) {
          list[i].value = a.value;
          list[i].updatedAt = now;
          save(c);
          return { id: list[i].id };
        }
      }
      fail('enregistrement introuvable');
    }
    if (action === 'records.delete') {
      var before = list.length;
      mem[c] = list.filter(function (r) { return String(r.id) !== String(a.id); });
      save(c);
      return { id: a.id, deleted: before !== mem[c].length };
    }
    fail('action inconnue : ' + action);
  }

  function isActions(input) {
    try {
      var u = new URL(typeof input === 'string' ? input : (input && input.url) || String(input), window.location.href);
      return /(^|\/)actions$/.test(u.pathname);
    } catch (e) { return false; }
  }
  function json(status, obj) {
    return new Response(JSON.stringify(obj), { status: status, headers: { 'content-type': 'application/json' } });
  }

  window.fetch = function (input, init) {
    var method = ((init && init.method) || (input && input.method) || 'GET').toUpperCase();
    if (method === 'POST' && isActions(input)) {
      return Promise.resolve().then(function () {
        var body = init && init.body;
        var p = (typeof body === 'string') ? JSON.parse(body) : {};
        try {
          return json(200, { data: handle(p.action, p.args) });
        } catch (e) {
          return json(400, { error: String(e && e.message || e) });
        }
      });
    }
    return realFetch ? realFetch(input, init) : Promise.reject(new Error('fetch indisponible'));
  };
})();
