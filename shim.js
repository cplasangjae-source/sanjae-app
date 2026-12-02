/* 산재 사건 진행 관리 - 독립 웹앱용 연결 코드
 * 원래 Claude 아티팩트의 window.claude(db, user) 자리를 Supabase 로그인 + 암호화 저장소로 대신합니다.
 * 사건 내용은 이 기기에서 AES-GCM으로 암호화한 뒤에만 서버로 올라갑니다(암호 문구는 서버로 가지 않음).
 */
(function () {
  "use strict";
  var SB_URL = "https://oxaxasrfjhntjnzqtjhy.supabase.co";
  var SB_KEY = "sb_publishable_ph9Cp0FCS5aEE1YTDVmumQ_I2RtlsUx";
  var TABLE = "sanjae_docs", EK = "sanjae-ek", CHECK_ID = "m_check";

  var sb = window.supabase.createClient(SB_URL, SB_KEY, {
    auth: { persistSession: true, autoRefreshToken: true, storageKey: "sanjae-auth" }
  });
  var ctx = { uid: null, key: null };
  var readyResolve, ready = new Promise(function (r) { readyResolve = r; });

  /* ---------- 암호화 ---------- */
  function b64(buf) { var a = new Uint8Array(buf), s = ""; for (var i = 0; i < a.length; i++) s += String.fromCharCode(a[i]); return btoa(s); }
  function unb64(s) { var b = atob(s), a = new Uint8Array(b.length); for (var i = 0; i < b.length; i++) a[i] = b.charCodeAt(i); return a; }
  function deriveKey(pass, uid) {
    var te = new TextEncoder();
    return crypto.subtle.importKey("raw", te.encode(pass), "PBKDF2", false, ["deriveKey"]).then(function (base) {
      return crypto.subtle.deriveKey({ name: "PBKDF2", salt: te.encode("sanjae-v1-" + uid), iterations: 200000, hash: "SHA-256" },
        base, { name: "AES-GCM", length: 256 }, true, ["encrypt", "decrypt"]);
    });
  }
  function importKey(raw) { return crypto.subtle.importKey("raw", unb64(raw), "AES-GCM", true, ["encrypt", "decrypt"]); }
  function saveKey(key, uid) {
    return crypto.subtle.exportKey("raw", key).then(function (raw) {
      try { localStorage.setItem(EK, JSON.stringify({ uid: uid, k: b64(raw) })); } catch (e) {}
    });
  }
  function loadKey(uid) {
    try { var o = JSON.parse(localStorage.getItem(EK) || "null"); if (o && o.uid === uid && o.k) return o.k; } catch (e) {}
    return null;
  }
  function enc(obj) {
    var iv = crypto.getRandomValues(new Uint8Array(12));
    var txt = typeof obj === "string" ? obj : JSON.stringify(obj);
    return crypto.subtle.encrypt({ name: "AES-GCM", iv: iv }, ctx.key, new TextEncoder().encode(txt)).then(function (ct) {
      var out = new Uint8Array(12 + ct.byteLength); out.set(iv); out.set(new Uint8Array(ct), 12);
      return "v1:" + b64(out);
    });
  }
  function dec(str, key) {
    if (typeof str !== "string" || str.slice(0, 3) !== "v1:") return Promise.reject(new Error("format"));
    var a = unb64(str.slice(3));
    return crypto.subtle.decrypt({ name: "AES-GCM", iv: a.slice(0, 12) }, key || ctx.key, a.slice(12)).then(function (pt) { return new TextDecoder().decode(pt); });
  }

  /* ---------- 로그인 화면 ---------- */
  var gate = null;
  function css() {
    var s = document.createElement("style");
    s.textContent =
      "#authGate{position:fixed;inset:0;z-index:100000;background:#f3f5f8;display:flex;align-items:center;justify-content:center;padding:16px;font-family:'Noto Sans KR',system-ui,-apple-system,'Malgun Gothic',sans-serif;color:#1a2330}" +
      "#authGate .box{background:#fff;border:1px solid #dce1e8;border-radius:14px;padding:24px;width:100%;max-width:380px;box-shadow:0 6px 24px rgba(20,30,50,.08)}" +
      "#authGate h1{font-size:19px;margin:0 0 4px}#authGate p{font-size:13px;color:#5b6676;margin:6px 0 14px;line-height:1.55}" +
      "#authGate label{display:block;font-size:13px;font-weight:700;margin:12px 0 4px}" +
      "#authGate input{width:100%;box-sizing:border-box;font:inherit;font-size:16px;padding:10px 11px;border:1px solid #c5ccd6;border-radius:8px;background:#fff;color:#1a2330}" +
      "#authGate button{font:inherit;cursor:pointer}#authGate .go{width:100%;margin-top:16px;padding:11px;border:0;border-radius:8px;background:#1d5fb8;color:#fff;font-weight:700;font-size:15px}" +
      "#authGate .go[disabled]{opacity:.6}#authGate .alt{background:none;border:0;color:#1d5fb8;font-size:13px;margin-top:12px;padding:4px;text-decoration:underline}" +
      "#authGate .err{color:#a92f1d;font-size:13px;margin-top:10px;min-height:1em;white-space:pre-wrap}" +
      "#authGate .warn{background:#fbeccb;color:#6b4300;border-radius:8px;padding:9px 10px;font-size:12.5px;line-height:1.5;margin:8px 0}";
    document.head.appendChild(s);
  }
  function ensureGate() {
    if (gate) return gate;
    css();
    gate = document.createElement("div");
    gate.id = "authGate";
    document.documentElement.appendChild(gate);
    return gate;
  }
  function el(tag, attrs, text) {
    var e = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) { e.setAttribute(k, attrs[k]); });
    if (text) e.textContent = text;
    return e;
  }
  function field(box, label, attrs) {
    var l = el("label", { "for": attrs.id }, label); box.appendChild(l);
    var i = el("input", attrs); box.appendChild(i); return i;
  }
  function render(build) {
    var g = ensureGate(); g.innerHTML = "";
    var box = el("div", { "class": "box" }); g.appendChild(box);
    box.appendChild(el("h1", null, "산재 사건 진행 관리"));
    build(box);
  }
  function msg(e) {
    var m = e && (e.message || e.error_description) || "";
    if (/Invalid login/i.test(m)) return "이메일 또는 비밀번호가 맞지 않습니다.";
    if (/already registered|already been registered/i.test(m)) return "이미 가입된 이메일입니다. 로그인해 주세요.";
    if (/signups? not allowed|Signups not allowed/i.test(m)) return "새 계정 만들기는 닫혀 있습니다.";
    if (/at least 6|Password should/i.test(m)) return "비밀번호는 6자 이상이어야 합니다.";
    if (/rate limit/i.test(m)) return "잠시 후 다시 시도해 주세요.";
    if (/fetch|network|Failed/i.test(m)) return "인터넷 연결을 확인해 주세요.";
    return m || "문제가 생겼습니다. 다시 시도해 주세요.";
  }

  function showLogin(signup) {
    render(function (box) {
      box.appendChild(el("p", null, signup ? "처음 한 번만 계정을 만듭니다." : "로그인하면 휴대폰과 컴퓨터의 사건 기록이 같이 보입니다."));
      var em = field(box, "이메일", { id: "agEmail", type: "email", autocomplete: "username", inputmode: "email" });
      var pw = field(box, "비밀번호", { id: "agPw", type: "password", autocomplete: signup ? "new-password" : "current-password" });
      var err = el("div", { "class": "err", role: "alert" });
      var go = el("button", { type: "button", "class": "go" }, signup ? "계정 만들기" : "로그인");
      box.appendChild(err); box.appendChild(go);
      var alt = el("button", { type: "button", "class": "alt" }, signup ? "이미 계정이 있어요" : "처음이에요 (계정 만들기)");
      alt.onclick = function () { showLogin(!signup); };
      box.appendChild(alt);
      function submit() {
        err.textContent = ""; go.disabled = true;
        var email = em.value.trim(), pass = pw.value;
        if (!email || !pass) { err.textContent = "이메일과 비밀번호를 입력해 주세요."; go.disabled = false; return; }
        var p = signup ? sb.auth.signUp({ email: email, password: pass }) : sb.auth.signInWithPassword({ email: email, password: pass });
        p.then(function (r) {
          if (r.error) throw r.error;
          var s = r.data && r.data.session;
          if (!s) throw new Error("계정이 만들어졌지만 이메일 확인이 필요합니다. 메일함을 확인해 주세요.");
          ctx.uid = s.user.id; afterAuth();
        }).catch(function (e) { err.textContent = msg(e); go.disabled = false; });
      }
      go.onclick = submit;
      pw.addEventListener("keydown", function (ev) { if (ev.key === "Enter") submit(); });
    });
  }

  function afterAuth() {
    var raw = loadKey(ctx.uid);
    if (raw) { importKey(raw).then(function (k) { ctx.key = k; finish(); }, function () { showPassLoading(); }); }
    else showPassLoading();
  }
  function showPassLoading() {
    render(function (box) { box.appendChild(el("p", null, "확인하는 중…")); });
    sb.from(TABLE).select("id,data").eq("id", CHECK_ID).maybeSingle().then(function (r) {
      if (r.error) throw r.error;
      showPass(r.data ? r.data.data : null);
    }).catch(function (e) {
      render(function (box) {
        box.appendChild(el("p", null, msg(e)));
        var b = el("button", { type: "button", "class": "go" }, "다시 시도"); b.onclick = showPassLoading; box.appendChild(b);
        var o = el("button", { type: "button", "class": "alt" }, "로그아웃"); o.onclick = function () { logout(true); }; box.appendChild(o);
      });
    });
  }
  function showPass(checkData) {
    var creating = !checkData;
    render(function (box) {
      box.appendChild(el("p", null, creating
        ? "사건 내용은 이 기기에서 암호화된 뒤에만 서버로 올라갑니다. 그때 쓰는 '데이터 암호 문구'를 정해 주세요."
        : "이 기기에서 처음 여는 것입니다. 정해 두신 '데이터 암호 문구'를 입력해 주세요."));
      var p1 = field(box, "데이터 암호 문구", { id: "agPass", type: "password", autocomplete: "off" });
      var p2 = creating ? field(box, "한 번 더 입력", { id: "agPass2", type: "password", autocomplete: "off" }) : null;
      if (creating) box.appendChild(el("div", { "class": "warn" }, "이 문구를 잊으면 서버에 저장된 사건 내용을 아무도 복구할 수 없습니다. 휴대폰과 컴퓨터 모두 같은 문구를 입력해야 합니다. 안전한 곳에 적어 두세요."));
      var err = el("div", { "class": "err", role: "alert" });
      var go = el("button", { type: "button", "class": "go" }, "확인");
      box.appendChild(err); box.appendChild(go);
      var o = el("button", { type: "button", "class": "alt" }, "로그아웃"); o.onclick = function () { logout(true); }; box.appendChild(o);
      function submit() {
        err.textContent = "";
        var pass = p1.value;
        if (pass.length < 6) { err.textContent = "암호 문구는 6자 이상으로 해 주세요."; return; }
        if (creating && p2.value !== pass) { err.textContent = "두 번 입력한 문구가 같지 않습니다."; return; }
        go.disabled = true; go.textContent = "확인하는 중…";
        deriveKey(pass, ctx.uid).then(function (key) {
          if (creating) {
            ctx.key = key;
            return enc("ok").then(function (d) {
              return sb.from(TABLE).upsert({ user_id: ctx.uid, id: CHECK_ID, data: d, updated_at: new Date().toISOString() }, { onConflict: "user_id,id" });
            }).then(function (r) { if (r.error) throw r.error; return key; });
          }
          return dec(checkData, key).then(function (t) {
            if (t !== "ok") throw new Error("bad");
            return key;
          }, function () { var x = new Error("문구가 다릅니다. 다시 입력해 주세요."); x.bad = true; throw x; });
        }).then(function (key) {
          ctx.key = key; return saveKey(key, ctx.uid);
        }).then(finish, function (e) { err.textContent = msg(e); go.disabled = false; go.textContent = "확인"; });
      }
      go.onclick = submit;
      (p2 || p1).addEventListener("keydown", function (ev) { if (ev.key === "Enter") submit(); });
    });
  }
  function finish() {
    if (gate) { gate.remove(); gate = null; }
    readyResolve(ctx);
  }

  function logout(force) {
    function wipe() {
      try {
        Object.keys(localStorage).forEach(function (k) { if (/^sanjae-/.test(k)) localStorage.removeItem(k); });
      } catch (e) {}
      sb.auth.signOut().then(function () { location.reload(); }, function () { location.reload(); });
    }
    if (force) { wipe(); return; }
    var st = (document.getElementById("syncState") || {}).textContent || "";
    var warn = /동기화됨/.test(st) ? "" : "\n\n지금 동기화가 끝나지 않은 상태입니다. 아직 서버에 올라가지 않은 내용은 사라질 수 있습니다.";
    if (confirm("로그아웃하면 이 기기에 저장된 사건 기록도 지워집니다. (서버에 저장된 내용은 그대로 남습니다.)" + warn + "\n\n로그아웃할까요?")) wipe();
  }

  /* ---------- 저장소(db) 대체 ---------- */
  var pending = 0, wver = 0;
  function wrapErr(e) { var x = new Error((e && e.message) || "error"); x.code = (e && (e.code || e.status)) || "network"; return x; }
  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

  function docRef(id) {
    return {
      set: function (obj) {
        return ready.then(function () {
          pending++; wver++;
          return enc(obj).then(function (d) {
            return sb.from(TABLE).upsert({ user_id: ctx.uid, id: id, data: d, updated_at: new Date().toISOString() }, { onConflict: "user_id,id" });
          }).then(function (r) { if (r.error) throw wrapErr(r.error); }, function (e) { throw e && e.code ? e : wrapErr(e); })
            .then(function (v) { pending--; wver++; return v; }, function (e) { pending--; wver++; throw e; });
        });
      },
      "delete": function () {
        return ready.then(function () {
          pending++; wver++;
          return sb.from(TABLE)["delete"]().eq("user_id", ctx.uid).eq("id", id).then(function (r) { if (r.error) throw wrapErr(r.error); })
            .then(function (v) { pending--; wver++; return v; }, function (e) { pending--; wver++; throw e; });
        });
      }
    };
  }
  function fetchAll() {
    var all = [];
    function page(from) {
      return sb.from(TABLE).select("id,data").order("id").range(from, from + 999).then(function (r) {
        if (r.error) throw wrapErr(r.error);
        all = all.concat(r.data || []);
        if ((r.data || []).length >= 1000) return page(from + 1000);
        return all;
      });
    }
    return page(0);
  }
  function mkDoc(id, obj) { return { id: id, exists: true, data: function () { return obj; } }; }

  function onSnapshot(cb, errCb) {
    ready.then(function () {
      var running = false, again = false, timer = null;
      function refresh() {
        if (running) { again = true; return; }
        running = true;
        (function attempt(n) {
          if (n >= 6) return Promise.resolve();
          var v = wver;
          if (pending > 0) return sleep(500).then(function () { return attempt(n + 1); });
          return fetchAll().then(function (rows) {
            if (v !== wver || pending > 0) return attempt(n + 1);
            return Promise.all(rows.filter(function (r) { return r.id !== CHECK_ID; }).map(function (r) {
              return dec(r.data).then(function (t) { return mkDoc(r.id, JSON.parse(t)); }, function () { return mkDoc(r.id, {}); });
            })).then(function (docs) { cb({ metadata: { fromCache: false }, docs: docs }); });
          });
        })(0).then(null, function (e) { if (errCb) errCb(e && e.code ? e : wrapErr(e)); }).then(function () {
          running = false;
          if (again) { again = false; refresh(); }
        });
      }
      function soon() { clearTimeout(timer); timer = setTimeout(refresh, 400); }
      refresh();
      try {
        sb.channel("sanjae-docs").on("postgres_changes", { event: "*", schema: "public", table: TABLE }, soon).subscribe();
      } catch (e) {}
      setInterval(function () { if (!document.hidden) refresh(); }, 45000);
      document.addEventListener("visibilitychange", function () { if (!document.hidden) soon(); });
      window.addEventListener("online", soon);
      window.addEventListener("focus", soon);
    });
  }

  var db = { collection: function () { return { doc: docRef, onSnapshot: onSnapshot }; } };
  window.claude = {
    use: function (name) {
      if (name === "db") return ready.then(function () { return db; });
      if (name === "user") return ready.then(function () { return { id: function () { return Promise.resolve(ctx.uid); } }; });
      return Promise.resolve(null);
    }
  };

  /* ---------- 시작 ---------- */
  function start() {
    ensureGate(); render(function (box) { box.appendChild(el("p", null, "불러오는 중…")); });
    sb.auth.getSession().then(function (r) {
      var s = r && r.data && r.data.session;
      if (!s) { showLogin(false); return; }
      ctx.uid = s.user.id; afterAuth();
    }, function () { showLogin(false); });
    sb.auth.onAuthStateChange(function (ev) { if (ev === "SIGNED_OUT" && ctx.key) location.reload(); });
  }
  start();

  document.addEventListener("DOMContentLoaded", function () {
    var info = document.getElementById("syncInfo");
    if (info) {
      var b = el("button", { "class": "btn small", id: "btnLogout", type: "button" }, "로그아웃");
      b.addEventListener("click", function () { logout(false); });
      info.appendChild(b);
    }
    var dv = document.getElementById("btnDriveBackup"); if (dv) dv.hidden = true;
    var ds = document.getElementById("bkDriveState");
    if (ds) ds.textContent = "사건 기록은 암호화되어 서버에 자동 동기화됩니다 · 이 백업 내용 복사는 별도 보관용입니다";
  });

  /* ---------- 앱 설치(PWA) ---------- */
  if ("serviceWorker" in navigator) {
    window.addEventListener("load", function () { navigator.serviceWorker.register("./sw.js").then(null, function () {}); });
  }
  var deferred = null;
  function showInstall() {
    var btn = document.getElementById("btnInstall");
    if (!btn || !deferred) return;
    btn.hidden = false; btn.textContent = "앱으로 설치";
    btn.onclick = function () { deferred.prompt(); deferred.userChoice.then(function () { btn.hidden = true; deferred = null; }); };
  }
  window.addEventListener("beforeinstallprompt", function (e) { e.preventDefault(); deferred = e; showInstall(); });
  document.addEventListener("DOMContentLoaded", showInstall);
})();
