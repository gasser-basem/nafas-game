/* ============================================================
   phone.js — تليفون جوه اللعبة (المشروع)
   وحدة مستقلة، مفيش أي مكتبات خارجية.
   التركيب: <script src="phone.js"></script> + <link href="phone.css">
   الاستخدام:
     var phone = Mashrou3Phone.create({ state: {...}, on: {...} });
     phone.open();
   العقد الكامل في README.md
   ============================================================ */
(function (global) {
  "use strict";

  var VERSION = "1.0.0";
  var LS_CONTACTS = "m3p.contacts.v1";
  var LS_SETTINGS = "m3p.settings.v1";
  var LS_THREADS = "m3p.threads.v1";

  /* ---------- أدوات صغيرة ---------- */

  function esc(v) {
    return String(v == null ? "" : v).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  function copy(o) {
    var r = {}, k;
    for (k in o) if (Object.prototype.hasOwnProperty.call(o, k)) r[k] = o[k];
    return r;
  }

  function isObj(v) {
    return v && typeof v === "object" && !Array.isArray(v);
  }

  function arr(v) {
    return Array.isArray(v) ? v : [];
  }

  function uid(p) {
    return (p || "id") + "-" + Math.random().toString(36).slice(2, 8);
  }

  function digits(v) {
    return String(v == null ? "" : v).replace(/[^\d+]/g, "");
  }

  function money(n, currency) {
    var v = Number(n);
    if (!isFinite(v)) v = 0;
    var s = String(Math.round(v * 100) / 100);
    var parts = s.split(".");
    parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ",");
    return parts.join(".") + " " + (currency || "جنيه");
  }

  function dist(a, b) {
    if (!a || !b) return null;
    var dx = (a.x || 0) - (b.x || 0);
    var dz = (a.z || 0) - (b.z || 0);
    return Math.sqrt(dx * dx + dz * dz);
  }

  function fmtDist(d) {
    if (d == null) return "";
    if (d < 950) return Math.round(d) + " م";
    return (d / 1000).toFixed(1) + " كم";
  }

  function clockNow() {
    try {
      var d = new Date();
      return ("0" + d.getHours()).slice(-2) + ":" + ("0" + d.getMinutes()).slice(-2);
    } catch (e) {
      return "";
    }
  }

  function timeLabel(ts) {
    if (!ts) return "";
    try {
      var d = new Date(ts);
      return ("0" + d.getHours()).slice(-2) + ":" + ("0" + d.getMinutes()).slice(-2);
    } catch (e) {
      return "";
    }
  }

  function initial(name) {
    var t = String(name || "؟").trim();
    return t ? t.charAt(0) : "؟";
  }

  /* ---------- أيقونات (SVG جوّه الكود، مفيش مكتبات) ---------- */

  var ICONS = {
    back: '<path d="M9 6l6 6-6 6"/>',
    close: '<path d="M6 6l12 12M18 6L6 18"/>',
    map: '<path d="M9 4l6 2 6-2v14l-6 2-6-2-6 2V6z"/><path d="M9 4v14M15 6v14"/>',
    phone:
      '<path d="M7 3h3l2 5-2.4 1.4a11 11 0 005 5L16 12l5 2v3a2 2 0 01-2.2 2A16.5 16.5 0 013 5.2 2 2 0 015 3z"/>',
    chat: '<path d="M4 5h16v11H9l-5 4z"/>',
    wallet:
      '<path d="M3 7h18v12H3z"/><path d="M3 7l2-3h12l2 3"/><path d="M16 13h2"/>',
    people:
      '<circle cx="9" cy="9" r="3"/><path d="M3.5 20a5.5 5.5 0 0111 0"/><path d="M16 6.5a3 3 0 010 5.6M17.5 20a5.4 5.4 0 00-2.2-4.2"/>',
    gear:
      '<circle cx="12" cy="12" r="3"/><path d="M12 3v2.6M12 18.4V21M3 12h2.6M18.4 12H21M5.6 5.6l1.9 1.9M16.5 16.5l1.9 1.9M18.4 5.6l-1.9 1.9M7.5 16.5l-1.9 1.9"/>',
    send: '<path d="M20 12L4 5l6.5 7L4 19z"/>',
    fuel:
      '<path d="M6 21V5a2 2 0 012-2h5a2 2 0 012 2v16"/><path d="M5 21h12"/><path d="M15 9h3a2 2 0 012 2v6a1.5 1.5 0 01-3 0v-3"/>',
    home: '<path d="M4 11l8-7 8 7v9H4z"/><path d="M10 20v-5h4v5"/>',
    garage: '<path d="M3 20V9l9-4 9 4v11"/><path d="M7 20v-6h10v6"/>',
    coffee:
      '<path d="M5 8h11v5a4 4 0 01-4 4H9a4 4 0 01-4-4z"/><path d="M16 9h2a2 2 0 010 4h-2"/><path d="M4 21h14"/>',
    hospital:
      '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M12 8v8M8 12h8"/>',
    bus: '<rect x="5" y="4" width="14" height="12" rx="2"/><path d="M5 10h14M8 16v3M16 16v3"/>',
    pin: '<path d="M12 21s7-6.3 7-11a7 7 0 10-14 0c0 4.7 7 11 7 11z"/><circle cx="12" cy="10" r="2.4"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',
    check: '<path d="M5 13l4 4 10-10"/>',
    warn: '<path d="M12 4l9 16H3z"/><path d="M12 10v4M12 17h.01"/>',
    battery: '<rect x="3" y="8" width="16" height="9" rx="2"/><path d="M21 11v3"/>',
    signal: '<path d="M4 19v-3M9 19v-6M14 19v-9M19 19V6"/>',
    lock: '<rect x="5" y="10" width="14" height="10" rx="2"/><path d="M8 10V7a4 4 0 018 0v3"/>',
    car: '<path d="M4 16h16M6 16l1.6-5.2h8.8L18 16"/><circle cx="7.6" cy="18.4" r="1.6"/><circle cx="16.4" cy="18.4" r="1.6"/>',
    pencil: '<path d="M4 20h4l10-10-4-4L4 16z"/><path d="M14 6l4 4"/>',
    key: '<circle cx="8" cy="12" r="3.4"/><path d="M11.4 12H21M17.5 12v3M20 12v2.4"/>',
    spark: '<path d="M12 4l1.8 5.2L19 11l-5.2 1.8L12 18l-1.8-5.2L5 11l5.2-1.8z"/>',
    sliders:
      '<path d="M4 7h9M17 7h3M4 12h3M11 12h9M4 17h11M19 17h1"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="17" cy="17" r="2"/>'
  };

  function icon(name) {
    return (
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" ' +
      'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      (ICONS[name] || ICONS.pin) +
      "</svg>"
    );
  }

  var PLACE_ICON = {
    fuel: "fuel",
    home: "home",
    garage: "garage",
    coffee: "coffee",
    hospital: "hospital",
    stop: "bus",
    bus: "bus",
    workshop: "spark",
    shop: "pin",
    beach: "pin",
    mosque: "pin",
    work: "car"
  };

  /* ---------- الحالة الافتراضية ---------- */

  function defaults() {
    return {
      playerName: "",
      balance: 0,
      currency: "جنيه",
      clock: "",
      battery: 76,
      signal: 4,
      carLabel: "",
      position: null,
      places: [],
      contacts: [],
      threads: [],
      transactions: [],
      settings: { sound: true, vibration: true, quality: "high" },
      incoming: null,
      call: null
    };
  }

  function normalize(s) {
    var d = defaults(), k, sk;
    s = s || {};
    var givenSettings = isObj(s.settings) ? s.settings : null;
    for (k in d) {
      if (!Object.prototype.hasOwnProperty.call(d, k)) continue;
      if (s[k] === undefined) s[k] = d[k];
    }
    s.settings = copy(d.settings);
    if (givenSettings) {
      for (sk in givenSettings) if (Object.prototype.hasOwnProperty.call(givenSettings, sk)) s.settings[sk] = givenSettings[sk];
    }
    s.places = arr(s.places).slice();
    s.contacts = arr(s.contacts).slice();
    s.threads = arr(s.threads).slice();
    s.transactions = arr(s.transactions).slice();
    return s;
  }

  /* ---------- الوحدة ---------- */

  function Phone(opts) {
    opts = opts || {};
    this.opts = opts;
    this.on = isObj(opts.on) ? opts.on : {};
    this.handlers = {};
    this.persist = opts.persist !== false;
    this.persistThreads = opts.persistThreads === true;
    this.autoCallFailMs = opts.autoCallFailMs === 0 ? 0 : opts.autoCallFailMs || 15000;
    this.state = normalize(opts.state || {});
    this.route = "home";
    this.param = null;
    this.stack = [];
    this.drafts = {};
    this.unread = {};
    this.form = null;
    this.confirmId = null;
    this.toastTimer = null;
    this.callTimer = null;
    this.failTimer = null;
    this.ringTimer = null;
    this.audio = null;
    this.root = null;
    this.mounted = false;
    this._prevOverflow = "";
    if (this.persist) this._load();
    if (opts.autoOpen) this.open();
  }

  Phone.prototype._store = function (key, val) {
    if (!this.persist) return;
    try {
      if (val === undefined) return global.localStorage.removeItem(key);
      global.localStorage.setItem(key, JSON.stringify(val));
    } catch (e) {}
  };

  Phone.prototype._read = function (key) {
    if (!this.persist) return null;
    try {
      var raw = global.localStorage.getItem(key);
      return raw ? JSON.parse(raw) : null;
    } catch (e) {
      return null;
    }
  };

  Phone.prototype._load = function () {
    var stored = this._read(LS_CONTACTS);
    if (Array.isArray(stored) && stored.length) {
      var seen = {}, out = [];
      var i, c;
      for (i = 0; i < stored.length; i++) {
        c = stored[i];
        if (!c || !c.number) continue;
        seen[digits(c.number)] = true;
        out.push(c);
      }
      for (i = 0; i < this.state.contacts.length; i++) {
        c = this.state.contacts[i];
        if (!c) continue;
        if (c.number && seen[digits(c.number)]) continue;
        out.push(c);
      }
      this.state.contacts = out;
    }
    var st = this._read(LS_SETTINGS);
    if (isObj(st)) {
      var k;
      for (k in st) if (Object.prototype.hasOwnProperty.call(st, k)) this.state.settings[k] = st[k];
    }
    if (this.persistThreads) {
      var th = this._read(LS_THREADS);
      if (Array.isArray(th) && th.length) this.state.threads = th;
    }
  };

  /* ---------- الواجهة ---------- */

  Phone.prototype._build = function () {
    if (this.mounted) return;
    var root = document.createElement("div");
    root.className = "m3p";
    root.setAttribute("hidden", "");
    root.setAttribute("dir", "rtl");
    root.setAttribute("role", "dialog");
    root.setAttribute("aria-label", "تليفون اللعبة");
    root.innerHTML =
      '<div class="m3p-frame">' +
      '<div class="m3p-status"></div>' +
      '<div class="m3p-body"></div>' +
      '<div class="m3p-toast" role="status" aria-live="polite"></div>' +
      "</div>";
    (this.opts.container || document.body).appendChild(root);
    this.root = root;
    this.mounted = true;

    var self = this;
    root.addEventListener("click", function (e) {
      var t = e.target;
      while (t && t !== root && !(t.getAttribute && t.getAttribute("data-act"))) t = t.parentNode;
      if (!t || t === root) return;
      var act = t.getAttribute("data-act");
      e.preventDefault();
      self._action(act, t);
    });
    root.addEventListener("input", function (e) {
      var t = e.target;
      if (!t) return;
      var bind = t.getAttribute && t.getAttribute("data-bind");
      if (bind && self.form) self.form[bind] = t.value;
      if (t.getAttribute && t.getAttribute("data-draft") === "1") {
        self.drafts[self.param || ""] = t.value;
      }
    });
    root.addEventListener("focusin", function (e) {
      if (!e.target || !e.target.tagName) return;
      var tag = e.target.tagName.toLowerCase();
      if (tag !== "input" && tag !== "textarea") return;
      setTimeout(function () {
        var t = self.root && self.root.querySelector(".m3p-thread");
        if (t) t.scrollTop = t.scrollHeight;
      }, 260);
    });
    if (global.visualViewport) {
      var vv = global.visualViewport;
      this._vv = function () {
        if (!self.root) return;
        if (!self.isOpen()) {
          self.root.style.height = "";
          return;
        }
        self.root.style.height = Math.round(vv.height) + "px";
      };
      vv.addEventListener("resize", this._vv);
      vv.addEventListener("scroll", this._vv);
    }
    root.addEventListener("keydown", function (e) {
      if (e.key === "Escape") {
        self.close();
        return;
      }
      if (e.key === "Enter" && e.target && e.target.getAttribute && e.target.getAttribute("data-enter") === "send") {
        e.preventDefault();
        self._send();
      }
    });
  };

  Phone.prototype.open = function () {
    this._build();
    this.root.removeAttribute("hidden");
    if (this._vv) this._vv();
    if (document.body) {
      this._prevOverflow = document.body.style.overflow || "";
      document.body.style.overflow = "hidden";
    }
    this.render();
    this.emit("open", { route: this.route });
    return this;
  };

  Phone.prototype.close = function () {
    if (!this.mounted) return this;
    this.root.setAttribute("hidden", "");
    this.root.style.height = "";
    if (document.body) document.body.style.overflow = this._prevOverflow || "";
    this._ring(false);
    this._stopCallTimer();
    this.emit("close", { route: this.route });
    return this;
  };

  Phone.prototype.toggle = function () {
    return this.isOpen() ? this.close() : this.open();
  };

  Phone.prototype.isOpen = function () {
    return !!(this.mounted && this.root && !this.root.hasAttribute("hidden"));
  };

  Phone.prototype.destroy = function () {
    if (this._vv && global.visualViewport) {
      global.visualViewport.removeEventListener("resize", this._vv);
      global.visualViewport.removeEventListener("scroll", this._vv);
    }
    this._ring(false);
    this._stopCallTimer();
    if (this.root && this.root.parentNode) this.root.parentNode.removeChild(this.root);
    if (document.body) document.body.style.overflow = this._prevOverflow || "";
    this.root = null;
    this.mounted = false;
  };

  /* ---------- أحداث ---------- */

  Phone.prototype.emit = function (type, payload) {
    var list = this.handlers[type] || [];
    var i;
    for (i = 0; i < list.length; i++) {
      try {
        list[i](payload, this);
      } catch (e) {}
    }
    var fn = this.on && this.on[type];
    if (typeof fn === "function") {
      try {
        fn(payload, this);
      } catch (e) {}
    }
  };

  Phone.prototype.subscribe = function (type, fn) {
    if (typeof fn !== "function") return function () {};
    (this.handlers[type] = this.handlers[type] || []).push(fn);
    var self = this;
    return function () {
      var l = self.handlers[type] || [];
      var i = l.indexOf(fn);
      if (i >= 0) l.splice(i, 1);
    };
  };

  /* ---------- تحديث الحالة من اللعبة ---------- */

  Phone.prototype.setState = function (patch) {
    var k;
    patch = patch || {};
    for (k in patch) {
      if (!Object.prototype.hasOwnProperty.call(patch, k)) continue;
      if (k === "settings" && isObj(patch.settings)) {
        var sk;
        for (sk in patch.settings) {
          if (Object.prototype.hasOwnProperty.call(patch.settings, sk)) this.state.settings[sk] = patch.settings[sk];
        }
      } else if (k === "position" && isObj(patch.position)) {
        this.state.position = { x: +patch.position.x || 0, z: +patch.position.z || 0, label: patch.position.label || "" };
      } else {
        this.state[k] = patch[k];
      }
    }
    if (this.isOpen()) this.render();
    return this;
  };

  Phone.prototype.getState = function () {
    return this.state;
  };

  Phone.prototype.setPlaces = function (places) {
    this.state.places = arr(places).slice();
    if (this.isOpen()) this.render();
    return this;
  };

  Phone.prototype.setContacts = function (contacts) {
    this.state.contacts = arr(contacts).slice();
    this._saveContacts();
    if (this.isOpen()) this.render();
    return this;
  };

  Phone.prototype._saveContacts = function () {
    this._store(LS_CONTACTS, this.state.contacts);
  };

  /* ---------- مكالمات ---------- */

  Phone.prototype.incomingCall = function (call) {
    call = call || {};
    this.state.incoming = {
      id: call.id || uid("call"),
      name: call.name || call.number || "رقم غريب",
      number: call.number || "",
      reason: call.reason || ""
    };
    this.state.call = null;
    this.open();
    this.go("call");
    this._ring(true);
    this._vibrate([300, 180, 300]);
    this.emit("ringing", { call: this.state.incoming });
    return this;
  };

  Phone.prototype.answerCall = function () {
    if (!this.state.incoming) return this;
    var c = this.state.incoming;
    this.state.incoming = null;
    this.state.call = {
      id: c.id,
      name: c.name,
      number: c.number,
      dir: "in",
      startedAt: Date.now(),
      status: "active"
    };
    this._ring(false);
    this._startCallTimer();
    this.render();
    this.emit("answer", { call: c });
    return this;
  };

  Phone.prototype.declineCall = function () {
    if (!this.state.incoming) return this;
    var c = this.state.incoming;
    this.state.incoming = null;
    this._ring(false);
    this.go("calls");
    this.toast("المكالمة اتقفلت");
    this.emit("decline", { call: c });
    return this;
  };

  Phone.prototype.hangup = function () {
    var c = this.state.call;
    if (!c) return this;
    this.state.call = null;
    this._stopCallTimer();
    this.go("calls");
    this.emit("hangup", { call: c, seconds: Math.round((Date.now() - (c.startedAt || Date.now())) / 1000) });
    return this;
  };

  Phone.prototype.callActive = function (info) {
    if (!this.state.call) return this;
    this.state.call.status = "active";
    if (info && info.name) this.state.call.name = info.name;
    this.state.call.startedAt = this.state.call.startedAt || Date.now();
    this._clearFail();
    this._startCallTimer();
    if (this.isOpen()) this.render();
    return this;
  };

  Phone.prototype.endCall = function () {
    if (!this.state.call) return this;
    var c = this.state.call;
    this.state.call = null;
    this._stopCallTimer();
    if (this.route === "call") this.go("calls");
    this.emit("callEnded", { call: c });
    return this;
  };

  Phone.prototype._startCallTimer = function () {
    var self = this;
    this._stopCallTimer();
    this.callTimer = setInterval(function () {
      var el = self.root && self.root.querySelector("[data-call-time]");
      if (el && self.state.call && self.state.call.startedAt) {
        var s = Math.max(0, Math.round((Date.now() - self.state.call.startedAt) / 1000));
        el.textContent = ("0" + Math.floor(s / 60)).slice(-2) + ":" + ("0" + (s % 60)).slice(-2);
      }
    }, 1000);
  };

  Phone.prototype._stopCallTimer = function () {
    if (this.callTimer) clearInterval(this.callTimer);
    this.callTimer = null;
  };

  Phone.prototype._clearFail = function () {
    if (this.failTimer) clearTimeout(this.failTimer);
    this.failTimer = null;
  };

  /* ---------- رسايل ---------- */

  Phone.prototype.receiveMessage = function (msg) {
    msg = msg || {};
    var thread = this._thread(msg.threadId || msg.from || "game");
    var item = {
      id: msg.id || uid("m"),
      text: msg.text || "",
      from: msg.from === "me" ? "me" : "them",
      at: msg.at || Date.now()
    };
    thread.messages = arr(thread.messages);
    thread.messages.push(item);
    if (msg.name && !thread.name) thread.name = msg.name;
    if (!(this.isOpen() && this.route === "thread" && this.param === thread.id)) {
      this.unread[thread.id] = (this.unread[thread.id] || 0) + 1;
    }
    if (this.persistThreads) this._store(LS_THREADS, this.state.threads);
    if (this.isOpen()) this.render();
    this.emit("messageIn", { threadId: thread.id, message: item, thread: thread });
    return this;
  };

  Phone.prototype._thread = function (id) {
    var i, t;
    for (i = 0; i < this.state.threads.length; i++) {
      t = this.state.threads[i];
      if (t && t.id === id) return t;
    }
    t = { id: id, name: id, subtitle: "", messages: [] };
    this.state.threads.push(t);
    return t;
  };

  Phone.prototype._send = function () {
    var thread = this._thread(this.param);
    var text = String(this.drafts[this.param] || "").trim();
    if (!text) return;
    var item = { id: uid("m"), text: text, from: "me", at: Date.now() };
    thread.messages = arr(thread.messages);
    thread.messages.push(item);
    this.drafts[this.param] = "";
    if (this.persistThreads) this._store(LS_THREADS, this.state.threads);
    this.render();
    this.emit("message", { threadId: thread.id, text: text, message: item });
  };

  Phone.prototype.notify = function (text) {
    this.toast(text);
  };

  Phone.prototype.toast = function (text, warn) {
    if (!this.mounted) return;
    var el = this.root.querySelector(".m3p-toast");
    if (!el) return;
    el.textContent = text;
    el.className = "m3p-toast m3p-toast--on" + (warn ? " m3p-toast--warn" : "");
    var self = this;
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(function () {
      el.className = "m3p-toast";
    }, 2200);
  };

  /* ---------- نغمه + اهتزاز ---------- */

  Phone.prototype._vibrate = function (pattern) {
    if (!this.state.settings.vibration) return;
    try {
      if (navigator.vibrate) navigator.vibrate(pattern);
    } catch (e) {}
  };

  Phone.prototype._ring = function (on) {
    var self = this;
    if (!on) {
      if (this.ringTimer) clearInterval(this.ringTimer);
      this.ringTimer = null;
      if (this.audio) {
        try {
          this.audio.close();
        } catch (e) {}
        this.audio = null;
      }
      return;
    }
    if (!this.state.settings.sound || this.ringTimer) return;
    var beep = function () {
      try {
        var Ctx = global.AudioContext || global.webkitAudioContext;
        if (!Ctx) return;
        if (!self.audio) self.audio = new Ctx();
        var ctx = self.audio;
        if (ctx.state === "suspended") ctx.resume();
        var t = ctx.currentTime;
        [0, 0.4].forEach(function (off, i) {
          var o = ctx.createOscillator();
          var g = ctx.createGain();
          o.type = "sine";
          o.frequency.value = i ? 640 : 780;
          g.gain.setValueAtTime(0.0001, t + off);
          g.gain.exponentialRampToValueAtTime(0.07, t + off + 0.03);
          g.gain.exponentialRampToValueAtTime(0.0001, t + off + 0.32);
          o.connect(g);
          g.connect(ctx.destination);
          o.start(t + off);
          o.stop(t + off + 0.34);
        });
      } catch (e) {}
    };
    beep();
    this.ringTimer = setInterval(beep, 1800);
  };

  /* ---------- تنقّل ---------- */

  Phone.prototype.go = function (route, param) {
    if (!route) return this;
    if (this.route !== route || param !== this.param) this.stack.push({ route: this.route, param: this.param });
    if (this.stack.length > 12) this.stack.shift();
    this.route = route;
    this.param = param == null ? null : param;
    if (route !== "people") this.form = null;
    this.confirmId = null;
    if (this.isOpen()) this.render();
    this.emit("route", { route: route, param: this.param });
    return this;
  };

  Phone.prototype.back = function () {
    if (this.form) {
      this.form = null;
      this.confirmId = null;
      if (this.isOpen()) this.render();
      return this;
    }
    if (this.confirmId) {
      this.confirmId = null;
      if (this.isOpen()) this.render();
      return this;
    }
    var prev = this.stack.pop();
    if (!prev) {
      if (this.route !== "home") {
        this.route = "home";
        this.param = null;
      }
      if (this.isOpen()) this.render();
      return this;
    }
    this.route = prev.route || "home";
    this.param = prev.param;
    this.form = null;
    this.confirmId = null;
    if (this.isOpen()) this.render();
    return this;
  };

  Phone.prototype._action = function (act, node) {
    var i = act.indexOf(":");
    var cmd = i < 0 ? act : act.slice(0, i);
    var arg = i < 0 ? "" : act.slice(i + 1);
    var c, idx;

    switch (cmd) {
      case "close":
        this.close();
        break;
      case "home":
        this.go("home");
        break;
      case "back":
        this.back();
        break;
      case "map":
        this.go("map");
        break;
      case "calls":
        this.go("calls");
        break;
      case "chats":
        this.go("chats");
        break;
      case "wallet":
        this.go("wallet");
        break;
      case "people":
        this.form = null;
        this.go("people");
        break;
      case "settings":
        this.go("settings");
        break;
      case "place":
        c = this._place(arg);
        if (c) {
          this.emit("navigate", { place: c, x: c.x, z: c.z, name: c.name });
          this.toast("اللعبة هتمشي على " + c.name);
          if (this.opts.closeOnNavigate !== false) this.close();
        }
        break;
      case "call":
        c = this._contact(arg);
        if (c) this._startOutgoing(c);
        break;
      case "answer":
        this.answerCall();
        break;
      case "decline":
        this.declineCall();
        break;
      case "hangup":
        this.hangup();
        break;
      case "thread":
        this.go("thread", arg);
        break;
      case "send":
        this._send();
        break;
      case "recharge":
        this._recharge(Number(arg));
        break;
      case "addPerson":
        this.form = { mode: "add", id: "", name: "", number: "", note: "", err: "" };
        this.render();
        break;
      case "editPerson":
        c = this._contact(arg);
        if (c) {
          this.form = { mode: "edit", id: c.id, name: c.name || "", number: c.number || "", note: c.note || "", err: "" };
          this.render();
        }
        break;
      case "savePerson":
        this._savePerson();
        break;
      case "cancelForm":
        this.form = null;
        this.render();
        break;
      case "askDelete":
        this.confirmId = this.confirmId === arg ? null : arg;
        this.render();
        break;
      case "delPerson":
        this._deletePerson(arg);
        break;
      case "callPerson":
        c = this._contact(arg);
        if (c) this._startOutgoing(c);
        break;
      case "sound":
        this.state.settings.sound = !this.state.settings.sound;
        if (!this.state.settings.sound) this._ring(false);
        this.render();
        break;
      case "vibration":
        this.state.settings.vibration = !this.state.settings.vibration;
        this.render();
        break;
      case "quality":
        this.state.settings.quality = arg;
        this.render();
        break;
      case "saveSettings":
        this._store(LS_SETTINGS, this.state.settings);
        this.toast("الإعدادات اتحفظت");
        this.emit("settings", { settings: copy(this.state.settings) });
        break;
      case "resetContacts":
        this.state.contacts = [];
        this._saveContacts();
        this.emit("contactsChange", { contacts: [] });
        this.render();
        break;
      default:
        idx = null;
        break;
    }
  };

  Phone.prototype._place = function (id) {
    var i;
    for (i = 0; i < this.state.places.length; i++) if (this.state.places[i] && this.state.places[i].id === id) return this.state.places[i];
    return null;
  };

  Phone.prototype._contact = function (id) {
    var i;
    for (i = 0; i < this.state.contacts.length; i++) if (this.state.contacts[i] && this.state.contacts[i].id === id) return this.state.contacts[i];
    return null;
  };

  Phone.prototype._startOutgoing = function (contact) {
    this.state.incoming = null;
    this.state.call = {
      id: contact.id || uid("call"),
      name: contact.name || contact.number || "رقم",
      number: contact.number || "",
      dir: "out",
      startedAt: 0,
      status: "out"
    };
    this.go("call");
    this.emit("call", { contact: contact, number: contact.number || "", name: contact.name || "" });
    var self = this;
    this._clearFail();
    if (this.autoCallFailMs > 0) {
      this.failTimer = setTimeout(function () {
        if (self.state.call && self.state.call.status === "out") {
          self.state.call.status = "nope";
          if (self.isOpen()) self.render();
          setTimeout(function () {
            if (self.state.call && self.state.call.status === "nope") {
              self.state.call = null;
              if (self.route === "call") self.go("calls");
              self.emit("callFailed", {});
            }
          }, 1400);
        }
      }, this.autoCallFailMs);
    }
  };

  Phone.prototype._recharge = function (amount) {
    if (!isFinite(amount) || amount <= 0) return;
    this.toast("طلب شحن " + money(amount, this.state.currency) + " — اللعبة هتأكد");
    this.emit("recharge", { amount: amount, currency: this.state.currency });
  };

  Phone.prototype._savePerson = function () {
    var f = this.form;
    if (!f) return;
    var name = String(f.name || "").trim();
    var number = digits(f.number);
    var note = String(f.note || "").trim();
    if (name.length < 2) {
      f.err = "اكتب الاسم (حرفين على الأقل)";
      this.render();
      return;
    }
    if (number.replace(/\+/g, "").length < 6) {
      f.err = "الرقم ناقص، اكتب 6 أرقام على الأقل";
      this.render();
      return;
    }
    var i, exists = null;
    for (i = 0; i < this.state.contacts.length; i++) {
      var c = this.state.contacts[i];
      if (f.mode === "edit" && c.id === f.id) continue;
      if (c && digits(c.number) === number) exists = c;
    }
    if (exists) {
      f.err = "الرقم ده مسجل قبل كده عند " + (exists.name || "حد");
      this.render();
      return;
    }
    if (f.mode === "edit") {
      var target = this._contact(f.id);
      if (target) {
        target.name = name;
        target.number = number;
        target.note = note;
      }
    } else {
      this.state.contacts.push({ id: uid("p"), name: name, number: number, note: note });
    }
    this._saveContacts();
    this.form = null;
    this.render();
    this.toast("اتحفظ");
    this.emit("contactsChange", { contacts: this.state.contacts.slice() });
    this.emit("contactSaved", { name: name, number: number, note: note });
  };

  Phone.prototype._deletePerson = function (id) {
    var out = [], i;
    for (i = 0; i < this.state.contacts.length; i++) {
      if (this.state.contacts[i].id !== id) out.push(this.state.contacts[i]);
    }
    this.state.contacts = out;
    this.confirmId = null;
    this._saveContacts();
    this.render();
    this.emit("contactsChange", { contacts: this.state.contacts.slice() });
    this.emit("contactDeleted", { id: id });
  };

  /* ---------- رسم ---------- */

  Phone.prototype.render = function () {
    if (!this.mounted) return;
    var body = this.root.querySelector(".m3p-body");
    if (!body) return;
    var oldScroll = body.querySelector(".m3p-scroll");
    var keepTop = oldScroll ? oldScroll.scrollTop : 0;
    var fn = this["view_" + this.route];
    body.innerHTML = typeof fn === "function" ? fn.call(this) : this.view_home();
    var sc = body.querySelector(".m3p-scroll");
    if (sc && keepTop) sc.scrollTop = keepTop;
    var thread = body.querySelector(".m3p-thread");
    if (thread) thread.scrollTop = thread.scrollHeight;
    var input = body.querySelector("[data-draft='1']");
    if (input && !input.value) input.value = this.drafts[this.param] || "";
    this._renderStatus();
  };

  Phone.prototype._renderStatus = function () {
    var el = this.root.querySelector(".m3p-status");
    if (!el) return;
    var s = this.state;
    var bars = Math.max(0, Math.min(4, Number(s.signal) || 0));
    var batt = Math.max(0, Math.min(100, Math.round(Number(s.battery) || 0)));
    var sig = "";
    var i;
    for (i = 1; i <= 4; i++) {
      sig +=
        '<span style="display:inline-block;width:3px;border-radius:2px;background:' +
        (i <= bars ? "var(--m3p-text)" : "rgba(255,255,255,.22)") +
        ";height:" + (4 + i * 3) + 'px"></span>';
    }
    el.innerHTML =
      '<span class="m3p-batt">' +
      '<span style="font-variant-numeric:tabular-nums">' + batt + "%</span>" +
      icon("battery") +
      "</span>" +
      '<span class="m3p-status-mid">' +
      '<span style="display:inline-flex;align-items:flex-end;gap:2px;height:16px">' + sig + "</span>" +
      "</span>" +
      '<span style="font-variant-numeric:tabular-nums">' + esc(s.clock || clockNow()) + "</span>";
  };

  /* ---------- رأس الشاشة ---------- */

  Phone.prototype._head = function (title, backAct) {
    return (
      '<div class="m3p-head">' +
      '<button class="m3p-iconbtn m3p-iconbtn--ghost" data-act="' + (backAct || "back") + '" aria-label="رجوع">' + icon("back") + "</button>" +
      "<h2>" + esc(title) + "</h2>" +
      '<button class="m3p-iconbtn m3p-iconbtn--ghost" data-act="close" aria-label="اقفل التليفون">' + icon("close") + "</button>" +
      "</div>"
    );
  };

  Phone.prototype._unreadTotal = function () {
    var u = this.unread || {}, n = 0, k;
    for (k in u) if (Object.prototype.hasOwnProperty.call(u, k)) n += Number(u[k]) || 0;
    return n;
  };

  /* ---------- الرئيسية ---------- */

  Phone.prototype._recent = function () {
    var s = this.state, out = "", last = null, lastTx = null, i, t;
    for (i = 0; i < s.threads.length; i++) {
      t = s.threads[i];
      if (!t || !arr(t.messages).length) continue;
      var m = t.messages[t.messages.length - 1];
      if (!last || (m.at || 0) > (last.at || 0)) last = { at: m.at, msg: m, thread: t };
    }
    if (s.transactions.length) lastTx = s.transactions[0];
    if (!last && !lastTx) return "";
    out += '<div class="m3p-sep">آخر اللي حصل</div>';
    if (last) {
      out +=
        '<button class="m3p-row" data-act="thread:' + esc(last.thread.id) + '">' +
        '<span class="m3p-row-ico">' + icon("chat") + "</span>" +
        '<span class="m3p-row-main"><b>' + esc(last.thread.name || last.thread.id) + "</b>" +
        "<small>" + esc(last.msg.text) + "</small></span>" +
        '<span class="m3p-row-side">' + timeLabel(last.msg.at) + "</span></button>";
    }
    if (lastTx) {
      out +=
        '<div class="m3p-row">' +
        '<span class="m3p-row-ico">' + icon("wallet") + "</span>" +
        '<span class="m3p-row-main"><b>' + esc(lastTx.label || "حركة") + "</b>" +
        "<small>" + esc(timeLabel(lastTx.at)) + "</small></span>" +
        '<span class="m3p-row-side" style="color:' + (Number(lastTx.amount) >= 0 ? "var(--m3p-green)" : "var(--m3p-red)") + '">' +
        (Number(lastTx.amount) >= 0 ? "+" : "") + esc(money(lastTx.amount, s.currency)) + "</span></div>";
    }
    return out;
  };

  Phone.prototype.view_home = function () {
    var s = this.state;
    var unread = this._unreadTotal();
    var tiles = [
      { act: "map", ico: "map", name: "الخريطة", sub: "روح مكان" },
      { act: "calls", ico: "phone", name: "المكالمات", sub: "اتصل بحد" },
      { act: "chats", ico: "chat", name: "الشات", sub: "كلم حد", badge: unread },
      { act: "wallet", ico: "wallet", name: "الرصيد", sub: "فلوس اللعبة" },
      { act: "people", ico: "people", name: "الناس", sub: "سجل أرقام" },
      { act: "settings", ico: "sliders", name: "الإعدادات", sub: "صوت وجودة" }
    ];
    var i, t, html = "";
    for (i = 0; i < tiles.length; i++) {
      t = tiles[i];
      html +=
        '<button class="m3p-tile" data-act="' + t.act + '">' +
        (t.badge ? '<span class="m3p-badge">' + (t.badge > 9 ? "9+" : t.badge) + "</span>" : "") +
        '<span class="m3p-tile-ico">' + icon(t.ico) + "</span>" +
        "<span><b>" + t.name + '</b><span class="m3p-sub">' + t.sub + "</span></span>" +
        "</button>";
    }
    return (
      '<div class="m3p-screen">' +
      '<div class="m3p-scroll">' +
      '<div class="m3p-home-top">' +
      '<div class="m3p-home-bar">' +
      '<p class="m3p-hello">التليفون بتاعك</p>' +
      '<button class="m3p-iconbtn m3p-iconbtn--ghost" data-act="close" aria-label="اقفل التليفون">' + icon("close") + "</button>" +
      "</div>" +
      '<h1 class="m3p-name">' + esc(s.playerName || "يا معلم") + "</h1>" +
      '<div class="m3p-chips">' +
      '<span class="m3p-chip">' + icon("wallet") + esc(money(s.balance, s.currency)) + "</span>" +
      (s.carLabel ? '<span class="m3p-chip">' + icon("car") + esc(s.carLabel) + "</span>" : "") +
      "</div></div>" +
      '<div class="m3p-grid">' + html + "</div>" +
      this._recent() +
      '<div class="m3p-home-foot">فلوس اللعبة بس — مفيش أي دفع حقيقي هنا.</div>' +
      "</div></div>"
    );
  };

  /* ---------- الخريطة ---------- */

  Phone.prototype.view_map = function () {
    var s = this.state;
    var places = arr(s.places).slice();
    var pos = s.position;
    var i, p, rows = "", d;
    if (pos) {
      places.sort(function (a, b) {
        var da = dist(pos, a), db = dist(pos, b);
        return (da == null ? 1e9 : da) - (db == null ? 1e9 : db);
      });
    }
    for (i = 0; i < places.length; i++) {
      p = places[i];
      if (!p) continue;
      d = dist(pos, p);
      rows +=
        '<button class="m3p-row" data-act="place:' + esc(p.id) + '">' +
        '<span class="m3p-row-ico">' + icon(PLACE_ICON[p.type] || "pin") + "</span>" +
        '<span class="m3p-row-main"><b>' + esc(p.name || "مكان") + "</b>" +
        "<small>" + esc(p.note || p.subtitle || "روح على المكان ده") + "</small></span>" +
        '<span class="m3p-row-side">' + (d != null ? fmtDist(d) : "") + "</span>" +
        "</button>";
    }
    return (
      '<div class="m3p-screen">' +
      this._head("الخريطة", "home") +
      '<div class="m3p-map-strip">' + icon("pin") +
      "<span>دوس على المكان، واللعبة هتمشي عليه. " +
      (pos && pos.label ? "انت دلوقتي: " + esc(pos.label) : "") +
      "</span></div>" +
      '<div class="m3p-scroll">' + (rows || '<div class="m3p-empty">مفيش أماكن متسجلة لسه.<br>اللعبة هتبعتلك الأماكن لما تبدأ.</div>') + "</div>" +
      "</div>"
    );
  };

  /* ---------- المكالمات ---------- */

  Phone.prototype.view_calls = function () {
    var s = this.state;
    var i, c, rows = "";
    for (i = 0; i < s.contacts.length; i++) {
      c = s.contacts[i];
      if (!c) continue;
      rows +=
        '<div class="m3p-row">' +
        '<span class="m3p-row-ico">' + icon("people") + "</span>" +
        '<button class="m3p-row-main" data-act="call:' + esc(c.id) + '" style="text-align:right">' +
        "<b>" + esc(c.name || "بدون اسم") + "</b>" +
        "<small>" + esc(c.number || "") + (c.note ? " — " + esc(c.note) : "") + "</small>" +
        "</button>" +
        '<button class="m3p-mini" data-act="call:' + esc(c.id) + '" aria-label="اتصل">' + icon("phone") + "</button>" +
        "</div>";
    }
    return (
      '<div class="m3p-screen">' +
      this._head("المكالمات", "home") +
      '<div class="m3p-scroll">' +
      (rows || '<div class="m3p-empty">لسه مفيش أرقام.<br>سجل الناس من «الناس» الأول.</div>') +
      '<div class="m3p-note">المكالمات دي جوه اللعبة بس، مش مكالمات حقيقية.</div>' +
      "</div></div>"
    );
  };

  /* ---------- شاشة المكالمة ---------- */

  Phone.prototype.view_call = function () {
    var s = this.state;
    var c = s.incoming || s.call;
    if (!c) return this.view_calls();
    var incoming = !!s.incoming;
    var status = "";
    if (incoming) {
      status = "مكالمة جاية" + (c.reason ? " — " + esc(c.reason) : "");
    } else if (s.call.status === "active") {
      var secs = s.call.startedAt ? Math.max(0, Math.round((Date.now() - s.call.startedAt) / 1000)) : 0;
      status = '<span data-call-time>' + ("0" + Math.floor(secs / 60)).slice(-2) + ":" + ("0" + (secs % 60)).slice(-2) + "</span>";
    } else if (s.call.status === "nope") {
      status = "مفيش رد";
    } else {
      status = "بيتصل...";
    }
    var actions;
    if (incoming) {
      actions =
        '<div class="m3p-call-actions">' +
        '<button class="m3p-call-btn m3p-call-btn--answer" data-act="answer"><i>' + icon("phone") + "</i>رد</button>" +
        '<button class="m3p-call-btn m3p-call-btn--hangup" data-act="decline"><i>' + icon("close") + "</i>اقفل</button>" +
        "</div>";
    } else {
      actions =
        '<div class="m3p-call-actions">' +
        '<button class="m3p-call-btn m3p-call-btn--hangup" data-act="hangup"><i>' + icon("close") + "</i>اقفل</button>" +
        "</div>";
    }
    return (
      '<div class="m3p-screen">' +
      '<div class="m3p-call' + (incoming ? " m3p-call--ringing" : "") + '">' +
      '<button class="m3p-iconbtn m3p-iconbtn--ghost m3p-call-close" data-act="close" aria-label="سيب الشاشة">' + icon("close") + "</button>" +
      '<div class="m3p-call-top">' +
      '<div class="m3p-avatar">' + esc(initial(c.name)) + "</div>" +
      '<h2 class="m3p-call-name">' + esc(c.name || "رقم غريب") + "</h2>" +
      '<p class="m3p-call-sub">' + (c.number ? '<span class="m3p-call-num">' + esc(c.number) + "</span><br>" : "") + status + "</p>" +
      "</div>" +
      actions +
      '<div class="m3p-call-note">' + (incoming ? "المكالمة دي جوه اللعبة" : "لو مردش هيرجع لوحده") + "</div>" +
      "</div></div>"
    );
  };

  /* ---------- الشات ---------- */

  Phone.prototype.view_chats = function () {
    var s = this.state;
    var i, t, rows = "", last, unread;
    var list = arr(s.threads).slice();
    for (i = 0; i < list.length; i++) {
      t = list[i];
      if (!t) continue;
      last = arr(t.messages).length ? t.messages[t.messages.length - 1] : null;
      unread = (this.unread && this.unread[t.id]) || 0;
      rows +=
        '<button class="m3p-row" data-act="thread:' + esc(t.id) + '">' +
        '<span class="m3p-row-ico">' + esc(initial(t.name || t.id)) + "</span>" +
        '<span class="m3p-row-main"><b>' + esc(t.name || t.id) + "</b>" +
        "<small>" + esc(last ? (last.from === "me" ? "انت: " : "") + last.text : t.subtitle || "ابدأ الكلام") + "</small></span>" +
        '<span class="m3p-row-side">' + (last ? timeLabel(last.at) : "") +
        (unread ? '<span class="m3p-badge" style="position:static">' + (unread > 9 ? "9+" : unread) + "</span>" : "") +
        "</span></button>";
    }
    return (
      '<div class="m3p-screen">' +
      this._head("الشات", "home") +
      '<div class="m3p-scroll">' +
      (rows || '<div class="m3p-empty">مفيش محادثات لسه.<br>لما حد من شخصيات اللعبة يكلمك هتلاقيه هنا.</div>') +
      "</div></div>"
    );
  };

  Phone.prototype.view_thread = function () {
    var s = this.state;
    var t = this._thread(this.param);
    var i, m, bub = "";
    var msgs = arr(t.messages);
    for (i = 0; i < msgs.length; i++) {
      m = msgs[i];
      if (!m) continue;
      bub +=
        '<div class="m3p-bub' + (m.from === "me" ? " m3p-bub--me" : "") + '">' +
        esc(m.text) + (m.at ? "<small>" + timeLabel(m.at) + "</small>" : "") +
        "</div>";
    }
    if (this.unread) this.unread[t.id] = 0;
    return (
      '<div class="m3p-screen">' +
      '<div class="m3p-head">' +
      '<button class="m3p-iconbtn" data-act="back" aria-label="رجوع">' + icon("back") + "</button>" +
      "<h2>" + esc(t.name || t.id) + "</h2>" +
      '<button class="m3p-iconbtn m3p-iconbtn--ghost" data-act="close" aria-label="اقفل">' + icon("close") + "</button>" +
      "</div>" +
      '<div class="m3p-thread">' + (bub || '<div class="m3p-empty">ابدأ الكلام مع ' + esc(t.name || t.id) + "</div>") + "</div>" +
      '<div class="m3p-composer">' +
      '<input type="text" placeholder="اكتب رسالة" data-draft="1" data-enter="send" value="' + esc(this.drafts[this.param] || "") + '" aria-label="رسالة">' +
      '<button class="m3p-send" data-act="send" aria-label="ابعت">' + icon("send") + "</button>" +
      "</div></div>"
    );
  };

  /* ---------- الرصيد ---------- */

  Phone.prototype.view_wallet = function () {
    var s = this.state;
    var amounts = [50, 100, 250, 500];
    var i, a, cards = "";
    for (i = 0; i < amounts.length; i++) {
      a = amounts[i];
      cards +=
        '<button class="m3p-amount" data-act="recharge:' + a + '">' +
        "<b>" + money(a, s.currency) + "</b><small>فلوس لعبة</small></button>";
    }
    var tx = "", t;
    for (i = 0; i < s.transactions.length && i < 12; i++) {
      t = s.transactions[i];
      if (!t) continue;
      tx +=
        '<div class="m3p-tx"><span>' + esc(t.label || "حركة") +
        "<small>" + esc(t.at ? timeLabel(t.at) : "") + "</small></span>" +
        '<em class="' + (Number(t.amount) >= 0 ? "up" : "down") + '">' +
        (Number(t.amount) >= 0 ? "+" : "") + esc(money(t.amount, s.currency)) + "</em></div>";
    }
    return (
      '<div class="m3p-screen">' +
      this._head("الرصيد", "home") +
      '<div class="m3p-scroll">' +
      '<div class="m3p-wallet"><small>رصيدك في اللعبة</small><b>' +
      esc(money(s.balance, s.currency)).replace(" " + esc(s.currency), "<span>" + esc(s.currency) + "</span>") +
      "</b></div>" +
      '<div class="m3p-sep">اشحن</div>' +
      '<div class="m3p-amounts">' + cards + "</div>" +
      '<div class="m3p-note">' + icon("lock") + " ده رصيد جوه اللعبة بس. مفيش أي فلوس حقيقية ومفيش أي دفع، وانت اللي بتأكد الشحن من اللعبة.</div>" +
      (tx ? '<div class="m3p-sep">آخر الحركات</div>' + tx : "") +
      "</div></div>"
    );
  };

  /* ---------- الناس ---------- */

  Phone.prototype.view_people = function () {
    var s = this.state;
    var f = this.form;
    if (f) {
      var editing = f.mode === "edit";
      return (
        '<div class="m3p-screen">' +
        this._head(editing ? "تعديل شخص" : "تسجيل شخص", "cancelForm") +
        '<div class="m3p-scroll"><div class="m3p-form">' +
        '<div class="m3p-field"><label for="m3p-p-name">الاسم</label>' +
        '<input id="m3p-p-name" type="text" data-bind="name" value="' + esc(f.name) + '" placeholder="اسمه ايه؟" autocomplete="off"></div>' +
        '<div class="m3p-field"><label for="m3p-p-num">الرقم</label>' +
        '<input id="m3p-p-num" type="tel" inputmode="tel" data-bind="number" value="' + esc(f.number) + '" placeholder="01xxxxxxxxx" autocomplete="off"></div>' +
        '<div class="m3p-field"><label for="m3p-p-note">ملاحظة (اختياري)</label>' +
        '<textarea id="m3p-p-note" data-bind="note" placeholder="صاحبي، ريس الموقف، سواق تاني...">' + esc(f.note) + "</textarea></div>" +
        '<div class="m3p-err">' + esc(f.err || "") + "</div>" +
        '<button class="m3p-btn m3p-btn--primary m3p-btn--block" data-act="savePerson">' + icon("check") + "حفظ</button>" +
        '<button class="m3p-btn m3p-btn--block" data-act="cancelForm">إلغاء</button>' +
        "</div></div></div>"
      );
    }
    var i, c, rows = "";
    for (i = 0; i < s.contacts.length; i++) {
      c = s.contacts[i];
      if (!c) continue;
      rows +=
        '<div class="m3p-row">' +
        '<span class="m3p-row-ico">' + esc(initial(c.name)) + "</span>" +
        '<span class="m3p-row-main"><b>' + esc(c.name || "بدون اسم") + "</b>" +
        '<small style="direction:ltr;text-align:right">' + esc(c.number || "") + "</small>" +
        (c.note ? '<span class="m3p-person-note">' + esc(c.note) + "</span>" : "") +
        "</span>" +
        '<button class="m3p-mini" data-act="callPerson:' + esc(c.id) + '" aria-label="اتصل">' + icon("phone") + "</button>" +
        '<button class="m3p-mini" data-act="editPerson:' + esc(c.id) + '" aria-label="تعديل">' + icon("pencil") + "</button>" +
        (this.confirmId === c.id
          ? '<button class="m3p-mini m3p-mini--on" data-act="delPerson:' + esc(c.id) + '" aria-label="تأكيد المسح">' + icon("check") + "</button>"
          : '<button class="m3p-mini m3p-mini--danger" data-act="askDelete:' + esc(c.id) + '" aria-label="امسح">' + icon("trash") + "</button>") +
        "</div>";
    }
    return (
      '<div class="m3p-screen">' +
      this._head("الناس", "home") +
      '<div class="m3p-scroll">' +
      '<div class="m3p-pad" style="padding-top:2px;padding-bottom:12px">' +
      '<button class="m3p-btn m3p-btn--primary m3p-btn--block" data-act="addPerson">' + icon("plus") + "سجل شخص جديد</button>" +
      "</div>" +
      (rows || '<div class="m3p-empty">مفيش ناس متسجلين.<br>سجل اسم ورقم وملاحظة وهيفضلوا محفوظين.</div>') +
      (rows ? '<div class="m3p-note">دوس على السلة مرة، وبعدين على العلامة الخضرا عشان تأكد المسح.</div>' : "") +
      "</div></div>"
    );
  };

  /* ---------- الإعدادات ---------- */

  Phone.prototype.view_settings = function () {
    var s = this.state.settings;
    var q = s.quality || "high";
    var qbtn = function (val, label) {
      return '<button data-act="quality:' + val + '" aria-pressed="' + (q === val ? "true" : "false") + '">' + label + "</button>";
    };
    return (
      '<div class="m3p-screen">' +
      this._head("الإعدادات", "home") +
      '<div class="m3p-scroll">' +
      '<div class="m3p-set-row"><div><b>الصوت</b><small>نغمه المكالمات وأصوات التليفون</small></div>' +
      '<button class="m3p-switch" role="switch" aria-checked="' + (s.sound ? "true" : "false") + '" data-act="sound" aria-label="الصوت"></button></div>' +
      '<div class="m3p-set-row"><div><b>اهتزاز</b><small>لو الجهاز بيدعم الاهتزاز</small></div>' +
      '<button class="m3p-switch" role="switch" aria-checked="' + (s.vibration ? "true" : "false") + '" data-act="vibration" aria-label="اهتزاز"></button></div>' +
      '<div class="m3p-set-row"><div><b>جودة الرسم</b><small>لو التليفون بيهنج خليها منخفضة</small></div>' +
      '<div class="m3p-seg">' + qbtn("low", "منخفضة") + qbtn("mid", "متوسطة") + qbtn("high", "عالية") + "</div></div>" +
      '<div class="m3p-note">' + icon("warn") + " جودة الرسم بتتبعت للعبة عشان تظبط الشغل على جهازك.</div>" +
      '<div class="m3p-sep">بيانات التليفون</div>' +
      '<div class="m3p-set-row"><div><b>الأرقام المحفوظة</b><small>' + arr(this.state.contacts).length + " رقم على التليفون</small></div>" +
      (this.confirmId === "reset"
        ? '<button class="m3p-mini m3p-mini--on" data-act="resetContacts" aria-label="تأكيد المسح">' + icon("check") + "</button>"
        : '<button class="m3p-mini m3p-mini--danger" data-act="askDelete:reset" aria-label="امسح الأرقام">' + icon("trash") + "</button>") +
      "</div>" +
      '<div class="m3p-set-row"><div><b>الوحدة</b><small>phone.js — نسخة ' + VERSION + '</small></div><span class="m3p-place-tag">مستقلة</span></div>' +
      "</div>" +
      '<div class="m3p-save-bar"><button class="m3p-btn m3p-btn--primary m3p-btn--block" data-act="saveSettings">' +
      icon("check") + "حفظ</button></div>" +
      "</div>"
    );
  };

  /* ---------- التصدير ---------- */

  var api = {
    version: VERSION,
    create: function (opts) {
      return new Phone(opts);
    },
    mount: function (opts) {
      var p = new Phone(opts || {});
      p.open();
      return p;
    },
    Phone: Phone
  };

  global.Mashrou3Phone = api;
  global.M3Phone = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : this);
