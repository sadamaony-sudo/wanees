/* ============================================================
   Wanees · المحادثات
   ------------------------------------------------------------
   الوحدة دي هي اللي بتملك المحادثات ورسايلها وبس.
   الواجهة بتكلمها بالدوال دي:
     list() / create() / rename() / remove() / messages() / append()
   ومفيش أي حاجة تانية في الواجهة بتعرف المحادثات متخزنة فين.

   في وضعين:
   - على الجهاز (IndexedDB): شغال أوفلاين بالكامل.
   - على السيرفر: نفس الدوال بالظبط، والسيرفر هو المصدر،
     والنسخة اللي على الجهاز بتشتغل كاش بيظهر على طول وبيفضل شغال أوفلاين.
   التبديل بينهم بسطر واحد: setAdapter(WaneesConvo.serverAdapter({...}))
   ============================================================ */
window.WaneesConvo = (function () {
  "use strict";

  var DB_NAME = "wanees";
  var DB_VER = 2;

  var dbPromise = null;

  /* ---------- قاعدة البيانات ---------- */

  function openDB() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise(function (resolve, reject) {
      var req = indexedDB.open(DB_NAME, DB_VER);
      req.onupgradeneeded = function () {
        var db = req.result;

        if (!db.objectStoreNames.contains("conversations")) {
          var c = db.createObjectStore("conversations", { keyPath: "id" });
          c.createIndex("updated_at", "updated_at");
        }
        if (!db.objectStoreNames.contains("conv_messages")) {
          var m = db.createObjectStore("conv_messages", { keyPath: "id", autoIncrement: true });
          m.createIndex("conv", "conv_id");
          m.createIndex("conv_ts", ["conv_id", "ts"]);
        }
        if (!db.objectStoreNames.contains("memory")) {
          var mem = db.createObjectStore("memory", { keyPath: "id", autoIncrement: true });
          mem.createIndex("text", "text");
        }
        if (!db.objectStoreNames.contains("reminders")) {
          db.createObjectStore("reminders", { keyPath: "id", autoIncrement: true });
        }
        if (!db.objectStoreNames.contains("kv")) db.createObjectStore("kv");

        migrateOldMessages(db, req.transaction);
      };
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error); };
      req.onblocked = function () { reject(new Error("db-blocked")); };
    });
    return dbPromise;
  }

  /* النسخة القديمة كان فيها شات واحد في ستور اسمه messages.
     بننقله لمحادثة واحدة، وبعدها بنشيل الستور القديم. */
  function migrateOldMessages(db, t) {
    if (!db.objectStoreNames.contains("messages") || !t) return;
    var old = t.objectStore("messages");
    var convs = t.objectStore("conversations");
    var rows = t.objectStore("conv_messages");

    var conv = {
      id: "c_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      title: "",
      created_at: Date.now(),
      updated_at: Date.now()
    };
    var wrote = false;

    var cur = old.openCursor();
    cur.onsuccess = function () {
      var c = cur.result;
      if (!c) {
        if (wrote) convs.put(conv);
        try { db.deleteObjectStore("messages"); } catch (e) {}
        return;
      }
      var r = c.value || {};
      if (r.text || r.role) {
        wrote = true;
        rows.put({
          conv_id: conv.id,
          role: r.role || "user",
          text: r.text || "",
          ts: r.ts || Date.now(),
          kind: r.kind || "text"
        });
        if (r.role === "user" && !conv.title) conv.title = titleFrom(r.text);
        if (r.ts && r.ts < conv.created_at) conv.created_at = r.ts;
        if (r.ts && r.ts > conv.updated_at) conv.updated_at = r.ts;
      }
      c.continue();
    };
  }

  function txReq(db, stores, mode, fn) {
    return new Promise(function (resolve, reject) {
      var t = db.transaction(stores, mode);
      var out;
      t.oncomplete = function () { resolve(out); };
      t.onerror = function () { reject(t.error); };
      t.onabort = function () { reject(t.error || new Error("aborted")); };
      out = fn(t);
    });
  }

  function req(r) {
    return new Promise(function (resolve, reject) {
      r.onsuccess = function () { resolve(r.result); };
      r.onerror = function () { reject(r.error); };
    });
  }

  function uid() {
    return "c_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  }

  /* ---------- العنوان من أول رسالة ---------- */

  var MAX_TITLE = 40;

  function titleFrom(text) {
    var s = String(text || "").replace(/\s+/g, " ").trim();
    if (!s) return "";
    if (s.length <= MAX_TITLE) return s;
    var cut = s.slice(0, MAX_TITLE);
    var space = cut.lastIndexOf(" ");
    if (space > 18) cut = cut.slice(0, space);
    return cut.replace(/[\s،,.!?؟:؛-]+$/, "");
  }

  /* ---------- دمج رسايل السيرفر مع الكاش ----------
     السيرفر هو الأصل، وأي رسالة محلية مش موجودة عنده (اتبعتت أوفلاين
     وماوصلتش) بتفضل في مكانها بدل ما تضيع. */

  function msgKey(m) {
    return (m.role === "bot" ? "bot" : "user") + "|" + (m.text || "");
  }

  function mergeMessages(base, extra) {
    var left = {};
    base.forEach(function (m) {
      var k = msgKey(m);
      left[k] = (left[k] || 0) + 1;
    });
    var tail = [];
    extra.forEach(function (m) {
      var k = msgKey(m);
      if (left[k] > 0) { left[k] -= 1; return; }
      tail.push(m);
    });
    return base.concat(tail).sort(function (a, b) { return (a.ts || 0) - (b.ts || 0); });
  }

  /* ---------- التخزين على الجهاز ---------- */

  var local = {
    list: function () {
      return openDB().then(function (db) {
        return new Promise(function (resolve, reject) {
          var t = db.transaction(["conversations", "conv_messages"], "readonly");
          var cs = t.objectStore("conversations");
          var ms = t.objectStore("conv_messages");
          var rows = [];
          var all = cs.getAll();
          all.onsuccess = function () {
            rows = all.result || [];
            rows.forEach(function (r) {
              var c = ms.index("conv").count(IDBKeyRange.only(r.id));
              c.onsuccess = function () { r.count = c.result || 0; };
            });
          };
          t.oncomplete = function () {
            rows.sort(function (a, b) { return (b.updated_at || 0) - (a.updated_at || 0); });
            resolve({ rows: rows, cursor: "" });
          };
          t.onerror = function () { reject(t.error); };
        });
      });
    },

    create: function (title) {
      var conv = {
        id: uid(),
        title: title ? titleFrom(title) : "",
        created_at: Date.now(),
        updated_at: Date.now(),
        count: 0
      };
      return openDB().then(function (db) {
        return txReq(db, "conversations", "readwrite", function (t) {
          t.objectStore("conversations").put(conv);
          return conv;
        });
      });
    },

    rename: function (id, title) {
      var clean = String(title || "").replace(/\s+/g, " ").trim().slice(0, 80);
      return openDB().then(function (db) {
        return txReq(db, "conversations", "readwrite", function (t) {
          var s = t.objectStore("conversations");
          var got = s.get(id);
          got.onsuccess = function () {
            var conv = got.result;
            if (!conv) return;
            conv.title = clean;
            s.put(conv);
          };
          return clean;
        });
      });
    },

    remove: function (id) {
      return openDB().then(function (db) {
        return txReq(db, ["conversations", "conv_messages"], "readwrite", function (t) {
          t.objectStore("conversations").delete(id);
          var idx = t.objectStore("conv_messages").index("conv");
          var cur = idx.openCursor(IDBKeyRange.only(id));
          cur.onsuccess = function () {
            var c = cur.result;
            if (!c) return;
            c.delete();
            c.continue();
          };
          return true;
        });
      });
    },

    pin: function (id, on) {
      return local.putConversation({ id: id, pinned: on ? 1 : 0 }).then(function () { return true; });
    },

    messages: function (id) {
      return openDB().then(function (db) {
        return txReq(db, "conv_messages", "readonly", function (t) {
          var idx = t.objectStore("conv_messages").index("conv_ts");
          return req(idx.getAll(IDBKeyRange.bound([id, 0], [id, Infinity])));
        });
      }).then(function (rows) {
        return (rows || []).map(function (r) {
          var out = {};
          Object.keys(r).forEach(function (k) { if (k !== "conv_id") out[k] = r[k]; });
          return out;
        }).sort(function (a, b) { return (a.ts || 0) - (b.ts || 0); });
      });
    },

    append: function (convId, msg) {
      var row = {
        conv_id: convId,
        role: msg.role === "bot" || msg.role === "assistant" ? "bot" : "user",
        text: msg.text || "",
        ts: msg.ts || Date.now(),
        kind: msg.kind || "text"
      };
      if (msg.thumb && String(msg.thumb).length < 400000) row.thumb = msg.thumb;
      if (msg.audioLen) row.audioLen = msg.audioLen;
      if (msg.sticker) row.sticker = msg.sticker;
      if (msg.chips && msg.chips.length) row.chips = msg.chips;
      if (msg.imageUrl) row.imageUrl = msg.imageUrl;
      if (msg.imageCap) row.imageCap = msg.imageCap;
      if (msg.weather) row.weather = msg.weather;

      return openDB().then(function (db) {
        return txReq(db, ["conversations", "conv_messages"], "readwrite", function (t) {
          var cs = t.objectStore("conversations");
          var ms = t.objectStore("conv_messages");
          var add = ms.add(row);
          add.onsuccess = function () { row.id = add.result; };

          var got = cs.get(convId);
          got.onsuccess = function () {
            var conv = got.result;
            if (!conv) {
              conv = { id: convId, title: "", created_at: row.ts, updated_at: row.ts };
            }
            if (row.ts > (conv.updated_at || 0)) conv.updated_at = row.ts;
            if (!conv.title && row.role === "user") conv.title = titleFrom(row.text);
            cs.put(conv);
          };
          return row;
        });
      });
    },

    /* بيكتب محادثة أو بيحدّث اللي موجودة */
    putConversation: function (conv) {
      return openDB().then(function (db) {
        return txReq(db, "conversations", "readwrite", function (t) {
          var s = t.objectStore("conversations");
          var got = s.get(conv.id);
          got.onsuccess = function () {
            var cur = got.result || {};
            var row = {
              id: conv.id,
              title: conv.title || cur.title || "",
              created_at: conv.created_at || cur.created_at || Date.now(),
              updated_at: Math.max(conv.updated_at || 0, cur.updated_at || 0),
              count: conv.count != null ? conv.count : (cur.count || 0),
              pinned: conv.pinned != null ? conv.pinned : (cur.pinned || 0)
            };
            s.put(row);
          };
          return conv;
        });
      });
    },

    putConversations: function (rows) {
      return Promise.all((rows || []).map(function (r) { return local.putConversation(r); }));
    },

    /* بيحط رسايل السيرفر ويحافظ على اللي اتبعت أوفلاين بعده */
    replaceMessages: function (convId, serverRows) {
      return local.messages(convId).then(function (mine) {
        var base = serverRows || [];
        var lastTs = 0;
        base.forEach(function (m) { if ((m.ts || 0) > lastTs) lastTs = m.ts || 0; });
        /* هامش ٥ ثواني: الرسايل اللي اتبعتت أوفلاين بتبقى أبعد من كده */
        var tail = (mine || []).filter(function (m) { return (m.ts || 0) > lastTs + 5000; });
        var merged = base.concat(tail).sort(function (a, b) { return (a.ts || 0) - (b.ts || 0); });
        return openDB().then(function (db) {
          return txReq(db, "conv_messages", "readwrite", function (t) {
            var store = t.objectStore("conv_messages");
            var idx = store.index("conv");
            var cur = idx.openCursor(IDBKeyRange.only(convId));
            cur.onsuccess = function () {
              var c = cur.result;
              if (!c) return;
              c.delete();
              c.continue();
            };
            merged.forEach(function (m) {
              var row = {
                conv_id: convId,
                role: m.role === "bot" || m.role === "assistant" ? "bot" : "user",
                text: m.text || "",
                ts: m.ts || Date.now(),
                kind: m.kind || "text"
              };
              if (m.thumb && String(m.thumb).length < 400000) row.thumb = m.thumb;
              if (m.audioLen) row.audioLen = m.audioLen;
              if (m.sticker) row.sticker = m.sticker;
              if (m.chips && m.chips.length) row.chips = m.chips;
              if (m.imageUrl) row.imageUrl = m.imageUrl;
              if (m.imageCap) row.imageCap = m.imageCap;
              if (m.weather) row.weather = m.weather;
              store.add(row);
            });
            return merged;
          });
        });
      });
    },

    clearAll: function () {
      return openDB().then(function (db) {
        return txReq(db, ["conversations", "conv_messages"], "readwrite", function (t) {
          t.objectStore("conversations").clear();
          t.objectStore("conv_messages").clear();
          return true;
        });
      });
    }
  };

  /* ---------- طابور الحاجات اللي محتاجة تتقال للسيرفر بعدين ---------- */

  var PENDING_KEY = "wanees_pending";

  function pendingGet() {
    try {
      var o = JSON.parse(localStorage.getItem(PENDING_KEY) || "null");
      return { renames: (o && o.renames) || {}, deletes: (o && o.deletes) || [] };
    } catch (e) {
      return { renames: {}, deletes: [] };
    }
  }

  /* ١٢٣: طابور الرسايل اللي اتبعتت من غير نت — بتتبعت لوحدها لما الاتصال يرجع */
  var OUTBOX_KEY = "wanees_outbox";
  var OUTBOX_MAX = 60;

  function outboxGet() {
    try {
      var l = JSON.parse(localStorage.getItem(OUTBOX_KEY) || "[]");
      return Array.isArray(l) ? l : [];
    } catch (e) { return []; }
  }

  function outboxSet(list) {
    try {
      var l = (list || []).slice(-OUTBOX_MAX);
      if (!l.length) localStorage.removeItem(OUTBOX_KEY);
      else localStorage.setItem(OUTBOX_KEY, JSON.stringify(l));
    } catch (e) {}
  }

  function pendingSet(p) {
    try {
      var empty = !Object.keys(p.renames || {}).length && !(p.deletes || []).length;
      if (empty) localStorage.removeItem(PENDING_KEY);
      else localStorage.setItem(PENDING_KEY, JSON.stringify(p));
    } catch (e) {}
  }

  /* ---------- السيرفر ---------- */

  function serverAdapter(o) {
    var cache = (o && o.cache) || local;
    var lastFail = null;                    /* آخر فشل من السيرفر، عشان الواجهة تقوله */
    var base = (o && o.base) || function () { return ""; };
    var token = (o && o.token) || function () { return ""; };

    function online() { return !!(base() && token()); }

    function call(method, path, body) {
      if (!online()) return Promise.reject(new Error("no-session"));
      var b = String(base()).replace(/\/+$/, "");
      var headers = { "Authorization": "Bearer " + token() };
      if (body) headers["Content-Type"] = "application/json";
      return fetch(b + path, {
        method: method,
        headers: headers,
        body: body ? JSON.stringify(body) : undefined
      }).then(function (res) {
        if (!res.ok) {
          var e = new Error("http-" + res.status);
          e.status = res.status;
          throw e;
        }
        return res.json().catch(function () { return {}; });
      });
    }

    function mapConv(c) {
      return {
        id: c.id,
        title: c.title || "",
        created_at: c.created_at || 0,
        updated_at: c.updated_at || 0,
        count: c.message_count != null ? c.message_count : (c.count || 0),
        pinned: c.pinned ? 1 : 0
      };
    }

    /* ٢٣٤: محتوى الرسالة ممكن يرجع مصفوفة أجزاء — بنحوّله نص قبل التخزين */
    function flatContent(v) {
      if (v == null) return "";
      if (typeof v === "string") return v;
      if (Array.isArray(v)) {
        var out = [];
        for (var i = 0; i < v.length; i++) {
          var p = v[i];
          if (typeof p === "string") out.push(p);
          else if (p && typeof p === "object") {
            var t = p.text != null ? p.text : (p.content != null ? p.content : "");
            if (typeof t === "string" && t) out.push(t);
          }
        }
        return out.join(" ").trim();
      }
      if (typeof v === "object") {
        var q = v.text != null ? v.text : (v.content != null ? v.content : "");
        return typeof q === "string" ? q : "";
      }
      return String(v);
    }

    function mapMsg(m) {
      return {
        id: m.id,
        role: m.role === "assistant" || m.role === "bot" ? "bot" : "user",
        text: flatContent(m.content),
        ts: m.created_at || Date.now(),
        kind: "text"
      };
    }

    /* بنقول للسيرفر بالحاجات اللي فاتت أوفلاين، وبنشيلها من الطابور لما تنجح */
    function flushPending() {
      var p = pendingGet();
      var jobs = [];

      p.deletes.forEach(function (id) {
        jobs.push(call("DELETE", "/api/conversations/" + encodeURIComponent(id))
          .then(function () {
            var now = pendingGet();
            now.deletes = now.deletes.filter(function (x) { return x !== id; });
            pendingSet(now);
          }).catch(function () {}));
      });

      Object.keys(p.renames).forEach(function (id) {
        jobs.push(call("PATCH", "/api/conversations/" + encodeURIComponent(id), { title: p.renames[id] })
          .then(function () {
            var now = pendingGet();
            delete now.renames[id];
            pendingSet(now);
          }).catch(function () {}));
      });

      return Promise.all(jobs);
    }

    return {
      list: function (opts) {
        opts = opts || {};
        var limit = opts.limit || 30;
        if (!online()) return cache.list();
        if (opts.cursor) {
          return call("GET", "/api/conversations?limit=" + limit + "&cursor=" + encodeURIComponent(opts.cursor))
            .then(function (j) {
              var rows = (j.conversations || []).map(mapConv);
              return cache.putConversations(rows).then(function () {
                return { rows: rows, cursor: j.next_cursor || "" };
              });
            })
            .catch(function (e) { lastFail = { status: (e && e.status) || 0, code: String((e && e.message) || "") }; return { rows: [], cursor: "" }; });
        }
        return call("GET", "/api/conversations?limit=" + limit)
          .then(function (j) {
            var rows = (j.conversations || []).map(mapConv);
            return cache.putConversations(rows).then(function () {
              /* اللي على الجهاز بس (اتعمل أوفلاين) بيفضل ظاهر */
              return cache.list().then(function (l) {
                var byId = {};
                (l.rows || []).forEach(function (r) { byId[r.id] = r; });
                var seen = {};
                var all = rows.map(function (r) {
                  seen[r.id] = 1;
                  var c = byId[r.id];
                  if (!c) return r;
                  /* ٢٢٣: السيرفر هو المصدر — الكاش بيكمّل بس (تثبيت/عنوان)،
                     وعمره ما يقلّل عدد الرسايل اللي السيرفر رجّعه */
                  return {
                    id: r.id,
                    title: r.title || c.title || "",
                    created_at: r.created_at || c.created_at || 0,
                    updated_at: Math.max(r.updated_at || 0, c.updated_at || 0),
                    count: Math.max(r.count || 0, c.count || 0),
                    pinned: (c.pinned || r.pinned) ? 1 : 0
                  };
                });
                (l.rows || []).forEach(function (r) {
                  if (!seen[r.id] && (r.count || 0) > 0) all.push(r);
                });
                all.sort(function (a, b) { return (b.updated_at || 0) - (a.updated_at || 0); });
                return { rows: all, cursor: j.next_cursor || "" };
              });
            });
          })
          .then(function (res) {
            flushPending();
            lastFail = null;
            return res;
          })
          .catch(function (e) {
            lastFail = { status: (e && e.status) || 0, code: String((e && e.message) || "") };
            return cache.list();
          });
      },

      create: function (title) {
        return cache.create(title);
      },

      rename: function (id, title) {
        var clean = String(title || "").replace(/\s+/g, " ").trim().slice(0, 60);
        return cache.rename(id, clean).then(function () {
          if (!online()) {
            var p = pendingGet();
            p.renames[id] = clean;
            pendingSet(p);
            return clean;
          }
          return call("PATCH", "/api/conversations/" + encodeURIComponent(id), { title: clean })
            .then(function () { return clean; })
            .catch(function () {
              var p = pendingGet();
              p.renames[id] = clean;
              pendingSet(p);
              return clean;
            });
        });
      },

      remove: function (id) {
        return cache.remove(id).then(function () {
          if (!online()) {
            var p = pendingGet();
            if (p.deletes.indexOf(id) < 0) p.deletes.push(id);
            pendingSet(p);
            return true;
          }
          return call("DELETE", "/api/conversations/" + encodeURIComponent(id))
            .catch(function () {
              var p = pendingGet();
              if (p.deletes.indexOf(id) < 0) p.deletes.push(id);
              pendingSet(p);
            });
        });
      },

      /* ١٢٢: بترجّع { rows, has_more, oldest } وبقت بتقبل { limit, before }
         عشان الشات يقدر يجيب الصفحات القديمة وهو بيتسحب لفوق */
      messages: function (id, opts) {
        opts = opts || {};
        var before = Number(opts.before) || 0;
        var limit = Number(opts.limit) || (before ? 80 : 500);
        function fromCache() {
          return cache.messages(id).then(function (rows) {
            return { rows: rows || [], has_more: false, oldest: (rows && rows[0] && rows[0].ts) || 0 };
          });
        }
        if (!online()) return fromCache();
        var q = "/api/conversations/" + encodeURIComponent(id) + "/messages?limit=" + limit;
        if (before) q += "&before=" + encodeURIComponent(before);
        return call("GET", q).then(function (j) {
          var rows = (j.messages || []).map(mapMsg);
          var oldest = Number(j.oldest) || (rows[0] && rows[0].ts) || 0;
          var hasMore = j.has_more != null ? !!j.has_more : rows.length >= limit;
          lastFail = null;
          /* صفحة قديمة: مبتلمسش الكاش خالص، بترجع زي ما هي */
          if (before) return { rows: rows, has_more: hasMore, oldest: oldest };
          /* لو السيرفر رجّع صفر رسايل، منمسحش اللي على الجهاز */
          if (!rows.length) return fromCache();
          return cache.replaceMessages(id, rows).then(function (merged) {
            return { rows: merged || rows, has_more: hasMore, oldest: oldest };
          });
        }).catch(function (e) {
          lastFail = { status: (e && e.status) || 0, code: String((e && e.message) || "") };
          return fromCache();
        });
      },

      /* ١٢٢: تثبيت/إلغاء تثبيت المحادثة */
      pin: function (id, on) {
        var val = on ? 1 : 0;
        if (!online()) return cache.putConversation({ id: id, pinned: val }).then(function () { return true; });
        return call("PATCH", "/api/conversations/" + encodeURIComponent(id), { pinned: val })
          .then(function () {
            return cache.putConversation({ id: id, pinned: val }).then(function () { return true; });
          });
      },

      append: function (convId, msg) {
        return cache.append(convId, msg);
      },

      clearAll: function () {
        pendingSet({ renames: {}, deletes: [] });
        return cache.clearAll();
      },

      lastFailure: function () { return lastFail; }
    };
  }

  /* ---------- نقطة التبديل ---------- */

  var adapter = local;

  function setAdapter(a) { adapter = a || local; }

  function asList(res) {
    if (!res) return { rows: [], cursor: "" };
    if (Array.isArray(res)) return { rows: res, cursor: "" };
    return { rows: res.rows || [], cursor: res.cursor || "" };
  }

  return {
    openDB: openDB,
    setAdapter: setAdapter,
    local: local,
    serverAdapter: serverAdapter,
    titleFrom: titleFrom,

    list: function (opts) { return adapter.list(opts).then(asList); },
    create: function (title) { return adapter.create(title); },
    rename: function (id, title) { return adapter.rename(id, title); },
    remove: function (id) { return adapter.remove(id); },
    /* ١٢٢: بترجّع دايمًا { rows, has_more, oldest } */
    messages: function (id, opts) {
      return adapter.messages(id, opts).then(function (res) {
        if (!res) return { rows: [], has_more: false, oldest: 0 };
        if (Array.isArray(res)) return { rows: res, has_more: false, oldest: (res[0] && res[0].ts) || 0 };
        return { rows: res.rows || [], has_more: !!res.has_more, oldest: Number(res.oldest) || 0 };
      });
    },
    pin: function (id, on) {
      if (!adapter.pin) return Promise.resolve(false);
      return adapter.pin(id, on);
    },
    /* اللي على الجهاز بس، من غير أي نداء للسيرفر: بنعرضه أول حاجة */
    cached: function (id) {
      return local.messages(id).catch(function () { return []; });
    },
    append: function (id, msg) { return adapter.append(id, msg); },
    /* ١٢٣: طابور الإرسال وقت انقطاع الشبكة */
    outbox: {
      list: function () { return outboxGet(); },
      add: function (item) {
        var it = {
          id: uid(),
          convId: item.convId || "",
          text: item.text || "",
          apiText: item.apiText || "",
          kind: item.kind || "text",
          ts: item.ts || Date.now(),
          clientId: item.clientId || "",
          imageDataUrl: item.imageDataUrl || "",
          tries: 0
        };
        var l = outboxGet();
        l.push(it);
        outboxSet(l);
        return it;
      },
      remove: function (id) {
        outboxSet(outboxGet().filter(function (x) { return x.id !== id; }));
      },
      bump: function (id) {
        var l = outboxGet();
        l.forEach(function (x) { if (x.id === id) x.tries = (x.tries || 0) + 1; });
        outboxSet(l);
      },
      count: function () { return outboxGet().length; },
      clear: function () { outboxSet([]); }
    },
    clearAll: function () { return (adapter.clearAll || local.clearAll)(); },
    lastFailure: function () { return adapter.lastFailure ? adapter.lastFailure() : null; }
  };
})();
