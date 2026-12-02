/* 산재 사건 진행 관리 - 독립 웹앱용 연결 코드 (구글 드라이브 저장)
 * 원래 Claude 아티팩트의 window.claude(db, user, mcp) 자리를, 내 구글 계정의 Apps Script 웹앱(드라이브 저장소)으로 대신합니다.
 * 사건 기록은 내 구글 드라이브의 '산재사건관리 앱 데이터/sanjae-data.json'에 저장됩니다.
 */
(function () {
  "use strict";
  var K_URL = "sanjae-gas", K_PW = "sanjae-gaspw";
  var cfg = { url: "", pw: "" };
  try { cfg.url = localStorage.getItem(K_URL) || ""; cfg.pw = localStorage.getItem(K_PW) || ""; } catch (e) {}
  var readyResolve, ready = new Promise(function (r) { readyResolve = r; });
  var isReady = false;

  /* ---------- 서버 호출 ---------- */
  function mkErr(code, msg) { var e = new Error(msg || code); e.code = code; return e; }
  function call(req, opt) {
    opt = opt || {};
    var body = Object.assign({}, req, { pw: opt.pw !== undefined ? opt.pw : cfg.pw });
    var ctl = typeof AbortController !== "undefined" ? new AbortController() : null;
    var tm = setTimeout(function () { if (ctl) ctl.abort(); }, 45000);
    return fetch(opt.url || cfg.url, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify(body), signal: ctl ? ctl.signal : undefined })
      .then(function (r) { return r.json(); }, function () { throw mkErr("network", "network"); })
      .then(function (j) {
        clearTimeout(tm);
        if (!j || !j.ok) {
          var c = (j && j.error) || "server";
          if (c === "auth" && isReady && !opt.quiet) authLost();
          throw mkErr(c, c);
        }
        return j;
      }, function (e) { clearTimeout(tm); throw e && e.code ? e : mkErr("network", "network"); });
  }

  /* ---------- 연결 화면 ---------- */
  var gate = null, cssDone = false;
  function css() {
    if (cssDone) return; cssDone = true;
    var s = document.createElement("style");
    s.textContent =
      "#authGate,#qrBox{position:fixed;inset:0;z-index:100000;background:#f3f5f8;display:flex;align-items:center;justify-content:center;padding:16px;font-family:'Noto Sans KR',system-ui,-apple-system,'Malgun Gothic',sans-serif;color:#1a2330}" +
      "#qrBox{background:rgba(20,30,50,.55)}" +
      ".agbox{background:#fff;border:1px solid #dce1e8;border-radius:14px;padding:24px;width:100%;max-width:400px;box-shadow:0 6px 24px rgba(20,30,50,.08);max-height:96vh;overflow:auto}" +
      ".agbox h1{font-size:19px;margin:0 0 4px}.agbox p{font-size:13px;color:#5b6676;margin:6px 0 14px;line-height:1.55}" +
      ".agbox label{display:block;font-size:13px;font-weight:700;margin:12px 0 4px}" +
      ".agbox input{width:100%;box-sizing:border-box;font:inherit;font-size:16px;padding:10px 11px;border:1px solid #c5ccd6;border-radius:8px;background:#fff;color:#1a2330}" +
      ".agbox button{font:inherit;cursor:pointer}.agbox .go{width:100%;margin-top:16px;padding:11px;border:0;border-radius:8px;background:#1d5fb8;color:#fff;font-weight:700;font-size:15px}" +
      ".agbox .go[disabled]{opacity:.6}.agbox .alt{background:none;border:0;color:#1d5fb8;font-size:13px;margin-top:12px;padding:4px;text-decoration:underline}" +
      ".agbox .err{color:#a92f1d;font-size:13px;margin-top:10px;min-height:1em;white-space:pre-wrap}" +
      ".agbox .warn{background:#fbeccb;color:#6b4300;border-radius:8px;padding:9px 10px;font-size:12.5px;line-height:1.5;margin:8px 0}" +
      ".agbox img.qr{display:block;margin:10px auto;width:260px;max-width:100%;image-rendering:pixelated}";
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
    box.appendChild(el("label", { "for": attrs.id }, label));
    var i = el("input", attrs); box.appendChild(i); return i;
  }
  function render(build) {
    var g = ensureGate(); g.innerHTML = "";
    var box = el("div", { "class": "agbox" }); g.appendChild(box);
    box.appendChild(el("h1", null, "산재 사건 진행 관리"));
    build(box);
  }
  function errText(e) {
    var c = e && e.code;
    if (c === "auth") return "접속 비밀번호가 맞지 않습니다.";
    if (c === "locked") return "비밀번호를 여러 번 틀려서 10분간 잠겼습니다. 잠시 후 다시 시도해 주세요.";
    if (c === "short") return "비밀번호는 8자 이상이어야 합니다.";
    if (c === "already") return "이미 비밀번호가 정해져 있습니다. 로그인해 주세요.";
    if (c === "network") return "연결할 수 없습니다. 인터넷 연결과 주소를 확인해 주세요.";
    return "문제가 생겼습니다. (" + (c || "알 수 없음") + ")";
  }

  function showUrl(msg) {
    render(function (box) {
      box.appendChild(el("p", null, "이 기기를 내 구글 드라이브 저장소에 연결합니다. 컴퓨터 앱에서 '휴대폰 연결 (QR)'을 눌러 나오는 QR을 찍으면 자동으로 연결됩니다. 직접 하시려면 안내받은 '연결 주소'나 '연결 링크'를 통째로 붙여넣어 주세요."));
      var u = field(box, "연결 주소", { id: "agUrl", type: "url", placeholder: "https://script.google.com/macros/s/…/exec", autocomplete: "off" });
      var err = el("div", { "class": "err", role: "alert" }, msg || "");
      var go = el("button", { type: "button", "class": "go" }, "연결");
      box.appendChild(err); box.appendChild(go);
      go.onclick = function () {
        var v = u.value.trim();
        try { v = decodeURIComponent(v); } catch (e) {}
        var mm = /https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_\-]+\/exec/.exec(v);
        if (!mm) { err.textContent = "주소 형식이 맞지 않습니다. 안내받은 연결 주소(script.google.com/macros/s/…/exec) 또는 연결 링크를 통째로 붙여넣어 주세요."; return; }
        v = mm[0];
        cfg.url = v; try { localStorage.setItem(K_URL, v); } catch (e) {}
        showStatus();
      };
    });
  }
  function showStatus() {
    render(function (box) { box.appendChild(el("p", null, "확인하는 중…")); });
    call({ a: "status" }, { quiet: true }).then(function (j) { showPw(!j.inited); }, function (e) {
      render(function (box) {
        box.appendChild(el("p", null, errText(e)));
        var b = el("button", { type: "button", "class": "go" }, "다시 시도"); b.onclick = showStatus; box.appendChild(b);
        var o = el("button", { type: "button", "class": "alt" }, "주소 다시 입력"); o.onclick = function () { showUrl(); }; box.appendChild(o);
      });
    });
  }
  function showPw(creating, msg) {
    render(function (box) {
      box.appendChild(el("p", null, creating
        ? "처음 한 번만 '접속 비밀번호'를 정합니다. 휴대폰과 컴퓨터 모두 이 비밀번호로 연결합니다. (8자 이상)"
        : "정해 둔 '접속 비밀번호'를 입력해 주세요."));
      var p1 = field(box, "접속 비밀번호", { id: "agPw", type: "password", autocomplete: creating ? "new-password" : "current-password" });
      var p2 = creating ? field(box, "한 번 더 입력", { id: "agPw2", type: "password", autocomplete: "new-password" }) : null;
      if (creating) box.appendChild(el("div", { "class": "warn" }, "이 비밀번호를 잊어도 사건 기록은 내 구글 드라이브에 그대로 있습니다. 구글 Apps Script에서 비밀번호를 다시 정할 수 있습니다."));
      var err = el("div", { "class": "err", role: "alert" }, msg || "");
      var go = el("button", { type: "button", "class": "go" }, creating ? "비밀번호 정하고 시작" : "확인");
      box.appendChild(err); box.appendChild(go);
      var alt = el("button", { type: "button", "class": "alt" }, "주소 다시 입력"); alt.onclick = function () { showUrl(); }; box.appendChild(alt);
      function submit() {
        err.textContent = "";
        var pw = p1.value;
        if (pw.length < 8) { err.textContent = "비밀번호는 8자 이상이어야 합니다."; return; }
        if (creating && p2.value !== pw) { err.textContent = "두 번 입력한 비밀번호가 같지 않습니다."; return; }
        go.disabled = true;
        call({ a: creating ? "init" : "auth" }, { pw: pw, quiet: true }).then(function () {
          cfg.pw = pw; try { localStorage.setItem(K_PW, pw); } catch (e) {}
          finish();
        }, function (e) { err.textContent = errText(e); go.disabled = false; });
      }
      go.onclick = submit;
      (p2 || p1).addEventListener("keydown", function (ev) { if (ev.key === "Enter") submit(); });
    });
  }
  function authLost() {
    cfg.pw = ""; try { localStorage.removeItem(K_PW); } catch (e) {}
    showStatus();
  }
  function finish() {
    if (gate) { gate.remove(); gate = null; }
    if (!isReady) { isReady = true; readyResolve(); }
    else if (window.__sanjaeRefresh) window.__sanjaeRefresh();
  }

  function logout() {
    var st = (document.getElementById("syncState") || {}).textContent || "";
    var warn = /동기화됨/.test(st) ? "" : "\n\n지금 동기화가 끝나지 않은 상태입니다. 아직 드라이브에 올라가지 않은 내용은 사라질 수 있습니다.";
    if (!confirm("이 기기의 연결을 해제하면 이 기기에 저장된 사건 기록도 지워집니다. (구글 드라이브에 저장된 내용은 그대로 남습니다.)" + warn + "\n\n해제할까요?")) return;
    try { Object.keys(localStorage).forEach(function (k) { if (/^sanjae-/.test(k)) localStorage.removeItem(k); }); } catch (e) {}
    location.reload();
  }

  /* ---------- 휴대폰 연결 QR ---------- */
  function showQr() {
    if (!cfg.url) return;
    css();
    var link = location.origin + location.pathname + "#setup=" + encodeURIComponent(cfg.url);
    var wrap = el("div", { id: "qrBox" });
    var box = el("div", { "class": "agbox" }); wrap.appendChild(box);
    box.appendChild(el("h1", null, "휴대폰 연결"));
    box.appendChild(el("p", null, "휴대폰 카메라로 아래 QR을 찍어 열어 주세요. 열리면 접속 비밀번호만 입력하면 됩니다. 이 QR에는 비밀번호가 들어 있지 않습니다. 그 뒤 브라우저 메뉴에서 '홈 화면에 추가'(또는 '앱 설치')를 누르면 앱처럼 설치됩니다."));
    try {
      var q = window.qrcode(0, "L"); q.addData(link); q.make();
      box.appendChild(el("img", { "class": "qr", alt: "휴대폰 연결 QR", src: q.createDataURL(5, 4) }));
    } catch (e) { box.appendChild(el("div", { "class": "err" }, "QR을 만들지 못했습니다. 아래 링크를 복사해서 쓰세요.")); }
    var cp = el("button", { type: "button", "class": "go" }, "링크 복사 (카카오톡 '나에게'로 보내기용)");
    cp.onclick = function () {
      (navigator.clipboard ? navigator.clipboard.writeText(link) : Promise.reject()).then(function () { cp.textContent = "복사했습니다"; }, function () { prompt("아래 링크를 복사하세요", link); });
    };
    box.appendChild(cp);
    var cl = el("button", { type: "button", "class": "alt" }, "닫기"); cl.onclick = function () { wrap.remove(); }; box.appendChild(cl);
    document.documentElement.appendChild(wrap);
  }

  /* ---------- 저장소(db) 대체 ---------- */
  var pending = 0, wver = 0;
  var queue = {}, waiters = [], flushTimer = null, flushing = false;
  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

  function enqueue(id, op) {
    return ready.then(function () {
      pending++; wver++;
      queue[id] = op;
      var p = new Promise(function (res, rej) { waiters.push({ res: res, rej: rej }); });
      clearTimeout(flushTimer); flushTimer = setTimeout(flush, 350);
      return p;
    });
  }
  function flush() {
    if (flushing) { flushTimer = setTimeout(flush, 300); return; }
    var ids = Object.keys(queue); if (!ids.length) return;
    var ops = ids.map(function (id) { var o = queue[id]; return o.del ? { id: id, del: 1 } : { id: id, set: o.set }; });
    var ws = waiters; queue = {}; waiters = []; flushing = true;
    call({ a: "ops", ops: ops }).then(function () {
      ws.forEach(function (w) { w.res(); });
    }, function (e) {
      ws.forEach(function (w) { w.rej(e); });
    }).then(function () {
      pending -= ws.length; wver++; flushing = false;
      if (Object.keys(queue).length) flush();
    });
  }
  function docRef(id) {
    return {
      set: function (obj) { return enqueue(id, { set: obj }); },
      "delete": function () { return enqueue(id, { del: 1 }); }
    };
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
          if (pending > 0) return sleep(600).then(function () { return attempt(n + 1); });
          return call({ a: "get" }).then(function (j) {
            if (v !== wver || pending > 0) return attempt(n + 1);
            var docs = Object.keys(j.docs || {}).map(function (id) { return mkDoc(id, j.docs[id] || {}); });
            cb({ metadata: { fromCache: false }, docs: docs });
          });
        })(0).then(null, function (e) { if (errCb) errCb(e && e.code ? e : mkErr("network")); }).then(function () {
          running = false;
          if (again) { again = false; refresh(); }
        });
      }
      function soon() { clearTimeout(timer); timer = setTimeout(refresh, 400); }
      window.__sanjaeRefresh = soon;
      refresh();
      setInterval(function () { if (!document.hidden) refresh(); }, 30000);
      document.addEventListener("visibilitychange", function () { if (!document.hidden) soon(); });
      window.addEventListener("online", soon);
      window.addEventListener("focus", soon);
    });
  }

  var db = { collection: function () { return { doc: docRef, onSnapshot: onSnapshot }; } };
  var mcp = {
    callTool: function (server, name, args) {
      return call({ a: "backup", title: args.title, text: args.textContent, parentId: args.parentId });
    }
  };
  window.claude = {
    use: function (name) {
      if (name === "db") return ready.then(function () { return db; });
      if (name === "user") return ready.then(function () { return { id: function () { return Promise.resolve("me"); } }; });
      if (name === "mcp") return ready.then(function () { return mcp; });
      return Promise.resolve(null);
    }
  };

  /* ---------- 시작 ---------- */
  function start() {
    // 연결 링크(#setup=...)로 열면 주소를 저장하고 주소창에서 지움
    try {
      var m = /[#&]setup=([^&]+)/.exec(location.hash || "");
      if (m) {
        var u = decodeURIComponent(m[1]);
        if (/^https:\/\/script\.google\.com\/macros\/s\/[^\s]+\/exec$/.test(u)) {
          if (u !== cfg.url) { cfg.pw = ""; try { localStorage.removeItem(K_PW); } catch (e) {} }
          cfg.url = u; localStorage.setItem(K_URL, u);
        }
        history.replaceState(null, "", location.pathname + location.search);
      }
    } catch (e) {}
    if (cfg.url && cfg.pw) { isReady = true; readyResolve(); return; }
    ensureGate();
    if (!cfg.url) showUrl(); else showStatus();
  }
  start();

  document.addEventListener("DOMContentLoaded", function () {
    var info = document.getElementById("syncInfo");
    if (info) {
      var q = el("button", { "class": "btn small", id: "btnQr", type: "button" }, "휴대폰 연결 (QR)");
      q.addEventListener("click", showQr);
      var b = el("button", { "class": "btn small", id: "btnLogout", type: "button" }, "이 기기 연결 해제");
      b.addEventListener("click", logout);
      info.appendChild(q); info.appendChild(b);
    }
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
