/* 상병명 입력칸에서 한글 병명을 치면 KOICD(질병분류정보센터) KCD-8 검색 결과를 아래에 띄우고, 고르면 "[코드] 병명"으로 채웁니다.
   환자 정보는 보내지 않고 입력한 검색어만 KOICD로 보냅니다. */
(function () {
  var URL = "https://www.koicd.kr/kcd/08/kcd.search.json";
  var box = null, timer = null, seq = 0, curInput = null, cache = {};
  function css() {
    var s = document.createElement("style");
    s.textContent = "#kcdBox{position:absolute;z-index:9999;background:var(--surface,#fff);color:var(--fg,#1a2330);border:1px solid var(--line,#dce1e8);border-radius:8px;box-shadow:0 6px 20px rgba(0,0,0,.18);max-height:300px;overflow:auto;font:13px var(--font,sans-serif)}" +
      "#kcdBox .kh{padding:6px 10px;color:var(--muted,#5b6676);font-size:12px;border-bottom:1px solid var(--line,#dce1e8)}" +
      "#kcdBox button{display:flex;gap:10px;width:100%;text-align:left;padding:8px 10px;border:0;background:transparent;color:inherit;font:inherit;cursor:pointer;border-bottom:1px solid var(--line,#eef1f5)}" +
      "#kcdBox button:hover,#kcdBox button.on{background:var(--accent-soft,#e2ecfa)}" +
      "#kcdBox .kc{font-weight:700;min-width:64px;color:var(--accent,#1d5fb8)}#kcdBox .kn{flex:1}";
    document.head.appendChild(s);
  }
  function ensure() {
    if (box) return box;
    css(); box = document.createElement("div"); box.id = "kcdBox"; box.hidden = true; document.body.appendChild(box);
    box.addEventListener("mousedown", function (e) { e.preventDefault(); });
    box.addEventListener("click", function (e) { var b = e.target.closest("button[data-pick]"); if (b) pick(b.dataset.pick); });
    return box;
  }
  function hide() { if (box) box.hidden = true; }
  function place(el) {
    var r = el.getBoundingClientRect(), b = ensure();
    b.style.left = (r.left + window.scrollX) + "px"; b.style.top = (r.bottom + window.scrollY + 2) + "px"; b.style.width = Math.max(r.width, 320) + "px"; b.hidden = false;
  }
  function term(el) { var p = el.value.split(","); return p[p.length - 1].trim(); }
  function strip(h) { return String(h || "").replace(/<[^>]*>/g, ""); }
  function render(el, list, msg) {
    var b = ensure(), h = '<div class="kh">' + (msg || "KCD-8 검색 결과 · 고르면 입력됩니다") + "</div>";
    list.forEach(function (d) { h += '<button type="button" data-pick="' + (d.code + "").replace(/"/g, "") + '"><span class="kc">' + d.code + '</span><span class="kn">' + d.name.replace(/</g, "&lt;") + "</span></button>"; });
    b.innerHTML = h; place(el);
  }
  var picks = {};
  function search(el) {
    var w = term(el), my = ++seq;
    if (!w || w.length < 2 || /^\[/.test(w) || /^[A-Za-z]\d/.test(w) && w.length < 3) { hide(); return; }
    if (cache[w]) { show(el, cache[w]); return; }
    render(el, [], "검색 중…");
    var tries = [w], nos = w.replace(/\s+/g, ""); if (nos !== w) tries.push(nos); w.split(/\s+/).forEach(function (x) { if (x.length >= 2 && tries.indexOf(x) < 0) tries.push(x); });
    function ask(i) {
      if (i >= tries.length) { if (my === seq) { cache[w] = []; show(el, []); } return; }
      fetch(URL, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: "searchWrd=" + encodeURIComponent(tries[i]) + "&searchTarget=" })
        .then(function (r) { return r.json(); })
        .then(function (j) {
          if (my !== seq) return;
          var docs = (j && j.result === "S" && j.list && j.list.response && j.list.response.docs) || [], seen = {}, out = [];
          docs.forEach(function (d) {
            var code = d.code_title || d.code; if (!code || seen[code]) return; seen[code] = 1;
            out.push({ code: code, name: strip(d.kor_content || d.kor_text) });
          });
          if (!out.length) { ask(i + 1); return; }
          cache[w] = out.slice(0, 12); show(el, cache[w]);
        })
        .catch(function () { if (my === seq) render(el, [], "KOICD에 연결하지 못했습니다. 코드를 직접 입력해도 됩니다."); });
    }
    ask(0);
  }
  function show(el, list) {
    list.forEach(function (d) { picks[d.code] = d.name; });
    if (!list.length) render(el, [], "검색 결과가 없습니다"); else render(el, list);
  }
  function pick(code) {
    var el = curInput; if (!el) return;
    var p = el.value.split(","); p[p.length - 1] = (p.length > 1 ? " " : "") + "[" + code + "] " + (picks[code] || "");
    el.value = p.join(",");
    el.dispatchEvent(new Event("input", { bubbles: true })); el.dispatchEvent(new Event("change", { bubbles: true }));
    hide(); el.focus();
  }
  document.addEventListener("input", function (e) {
    var el = e.target;
    if (!el || !el.dataset || el.dataset.f !== "dx" || e.isTrusted === false) return;
    curInput = el; clearTimeout(timer); timer = setTimeout(function () { search(el); }, 400);
  });
  document.addEventListener("focusout", function (e) { if (e.target && e.target.dataset && e.target.dataset.f === "dx") setTimeout(hide, 150); });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape") hide(); });
  window.addEventListener("scroll", function () { if (box && !box.hidden && curInput) place(curInput); }, true);
})();
