// 화면 동작. 조합 로직은 core.js (window.KW)
(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const LIMIT = 5000;
  const KINDS = [["must", "필수"], ["core", "일반"], ["sub", "보조"], ["off", "제외"]];

  let tokens = [];          // [{text, kind, custom, touched}]
  let list = [];            // 화면에 보이는 검색어
  let removed = new Set();  // 사용자가 지운 줄
  let acqPool = [];         // 사용자가 넣은 acq 목록(한 줄에 하나)
  let linkMap = new Map();  // 검색어 -> 네이버 모바일 검색 URL (ackey 등 배정 결과)

  // acq 입력칸을 읽어 목록으로. 줄바꿈·쉼표로 나누되 공백 포함 키워드는 그대로 둔다.
  function readAcq() {
    acqPool = $("acq").value.split(/[\n,]/).map((s) => s.trim()).filter(Boolean);
    const c = $("acq-count");
    c.textContent = acqPool.length ? acqPool.length + "개" : "";
  }

  // 검색어마다 URL 을 만들어 둔다. ackey 는 이번 배치 안에서 유일하게,
  // acq 는 목록에서 랜덤, acr 은 1~10 랜덤. ↗ 버튼과 '검색 링크 복사'가 같은 값을 쓰도록.
  function buildLinks() {
    const full = $("full").checked;
    const used = new Set();
    linkMap = new Map();
    for (const k of list) {
      linkMap.set(k, full ? KW.searchUrl(k, { full: true, used, acqPool }) : KW.searchUrl(k));
    }
  }

  const searchUrl = (q) => linkMap.get(q) || KW.searchUrl(q);

  // acq·전체형식만 바뀐 경우: 조합은 그대로 두고 링크만 다시 배정
  function relink() {
    readAcq();
    buildLinks();
    renderList();
  }

  function opts() {
    return {
      min: +$("min").value, max: +$("max").value, limit: LIMIT,
      reorder: $("reorder").checked, needCore: true, tailLast: $("tailLast").checked,
    };
  }

  // 상품명이 바뀌면: 단어를 새로 뽑되, 사용자가 바꿔둔 쓰임과 직접 추가한 단어는 유지
  function onTitle() {
    const title = $("title").value.replace(/\n/g, " ");
    const prev = new Map(tokens.map((t) => [t.text.toLowerCase(), t]));
    const fresh = KW.tokenize(title).map((t) => {
      const p = prev.get(t.text.toLowerCase());
      return p && p.touched ? Object.assign(t, { kind: p.kind, touched: true }) : t;
    });
    const have = new Set(fresh.map((t) => t.text.toLowerCase()));
    // 직접 추가한 단어는 같은 상품명을 고치는 동안만 유지(겹치는 단어가 하나도 없으면 다른 상품으로 본다)
    const same = tokens.some((t) => !t.custom && have.has(t.text.toLowerCase()));
    const customs = same ? tokens.filter((t) => t.custom && !have.has(t.text.toLowerCase())) : [];
    tokens = title.trim() ? fresh.concat(customs) : [];
    removed = new Set();
    renderWords();
    regen();
  }

  function renderWords() {
    const ul = $("words");
    ul.textContent = "";
    tokens.forEach((t, i) => {
      const li = document.createElement("li");
      li.className = t.kind;
      const w = document.createElement("span");
      w.className = "w"; w.textContent = t.text;
      const seg = document.createElement("span");
      seg.className = "seg"; seg.setAttribute("role", "group"); seg.setAttribute("aria-label", t.text + " 쓰임");
      KINDS.forEach(([kind, label], j) => {
        const b = document.createElement("button");
        b.type = "button"; b.className = kind; b.textContent = label;
        b.setAttribute("aria-pressed", String(t.kind === kind));
        b.addEventListener("click", () => {
          t.kind = kind; t.touched = true;
          renderWords(); regen();
          ul.children[i].querySelectorAll("button")[j].focus();
        });
        seg.appendChild(b);
      });
      li.append(w, seg);
      ul.appendChild(li);
    });
    $("words-card").hidden = $("opt-card").hidden = $("link-card").hidden = tokens.length === 0;
  }

  function regen() {
    const o = opts();
    const r = KW.generate(tokens, o);
    list = r.list.filter((k) => !removed.has(k));
    const note = $("note");
    note.hidden = r.total <= LIMIT;
    note.textContent = "전체 " + r.total.toLocaleString() + "개 중 앞 " + LIMIT.toLocaleString() + "개만 표시합니다. 검색어 길이나 단어를 줄여보세요.";
    const nMust = tokens.filter((t) => t.kind === "must").length;
    $("empty").textContent = !tokens.length
      ? "왼쪽에 상품명을 넣으면 여기에 검색어가 나옵니다."
      : nMust > o.max
        ? "필수 단어가 " + nMust + "개인데 검색어 길이는 최대 " + o.max + "단어입니다. 필수를 줄이거나 길이를 늘리세요."
        : "만들 수 있는 검색어가 없습니다. ‘필수’나 ‘일반’ 단어가 하나 이상 있어야 합니다.";
    readAcq();
    buildLinks();
    renderList();
  }

  // 단어 수별로 묶어서 보여준다
  function renderList() {
    const box = $("groups");
    box.textContent = "";
    const by = new Map();
    for (const k of list) {
      const n = k.split(" ").length;
      if (!by.has(n)) by.set(n, []);
      by.get(n).push(k);
    }
    for (const [n, items] of [...by].sort((a, b) => a[0] - b[0])) {
      const g = document.createElement("div");
      g.className = "group";
      const head = document.createElement("div");
      head.className = "group-head";
      const h = document.createElement("h3"); h.textContent = n + "단어";
      const c = document.createElement("span"); c.textContent = items.length.toLocaleString() + "개";
      const cp = document.createElement("button");
      cp.type = "button"; cp.textContent = "이 묶음 복사";
      cp.addEventListener("click", () => copy(list.filter((k) => k.split(" ").length === n).join("\n"), n + "단어 검색어를 복사했습니다"));
      head.append(h, c, cp);
      const ul = document.createElement("ul");
      ul.className = "list" + (n >= 3 || items.some((k) => k.length > 11) ? " wide" : "");   // 긴 검색어는 2열로
      for (const k of items) {
        const li = document.createElement("li");
        const kw = document.createElement("button");
        kw.type = "button"; kw.className = "kw"; kw.textContent = k; kw.title = "눌러서 복사";
        const del = document.createElement("button");
        del.type = "button"; del.className = "del"; del.textContent = "×"; del.title = "이 줄 지우기";
        del.setAttribute("aria-label", k + " 지우기");
        const go = document.createElement("a");
        go.className = "go"; go.href = searchUrl(k); go.target = "_blank"; go.rel = "noopener";
        go.textContent = "↗"; go.title = "네이버 모바일에서 검색"; go.setAttribute("aria-label", k + " 네이버에서 검색");
        li.append(kw, go, del);
        ul.appendChild(li);
      }
      g.append(head, ul);
      box.appendChild(g);
    }
    $("count").textContent = list.length.toLocaleString();
    $("empty").hidden = list.length > 0;
  }

  async function copy(text, msg) {
    if (!text) return toast("복사할 검색어가 없습니다");
    try {
      await navigator.clipboard.writeText(text);
    } catch (e) {
      // 권한이 없거나 http 로 열었을 때의 대비
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.cssText = "position:fixed;opacity:0";
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand("copy");
      ta.remove();
      if (!ok) return toast("복사하지 못했습니다. 브라우저 권한을 확인하세요");
    }
    toast(msg);
  }

  let timer;
  function toast(msg) {
    const t = $("toast");
    t.textContent = msg;
    t.classList.add("show");
    clearTimeout(timer);
    timer = setTimeout(() => t.classList.remove("show"), 1600);
  }

  $("title").addEventListener("input", onTitle);
  $("clear").addEventListener("click", () => { $("title").value = ""; tokens = []; onTitle(); $("title").focus(); });
  ["reorder", "tailLast"].forEach((id) => $(id).addEventListener("change", regen));
  $("full").addEventListener("change", relink);
  $("acq").addEventListener("input", relink);
  // 최소 > 최대가 되면 방금 바꾼 쪽에 다른 쪽을 맞춘다
  $("min").addEventListener("change", () => { if (+$("min").value > +$("max").value) $("max").value = $("min").value; regen(); });
  $("max").addEventListener("change", () => { if (+$("max").value < +$("min").value) $("min").value = $("max").value; regen(); });

  $("add-form").addEventListener("submit", (e) => {
    e.preventDefault();
    for (const w of $("add").value.trim().split(/[\s,]+/).filter(Boolean)) {
      if (tokens.some((t) => t.text.toLowerCase() === w.toLowerCase())) continue;
      tokens.push({ text: w, kind: KW.classify(w), custom: true, touched: true });
    }
    $("add").value = "";
    renderWords();
    regen();
  });

  $("groups").addEventListener("click", (e) => {
    const li = e.target.closest(".list li");
    if (!li) return;
    const k = li.querySelector(".kw").textContent;
    if (e.target.classList.contains("del")) {
      removed.add(k);
      list = list.filter((x) => x !== k);
      renderList();
    } else {
      copy(k, "복사: " + k);
    }
  });

  $("shuffle").addEventListener("click", () => {
    if (!list.length) return toast("섞을 링크가 없습니다");
    if (!$("full").checked) return toast("‘자동완성형 주소’가 꺼져 있어 바뀔 게 없습니다");
    readAcq();
    buildLinks();   // ackey·acq·acr 을 다시 뽑는다
    renderList();
    toast("링크를 새로 섞었습니다");
  });
  $("copy").addEventListener("click", () => copy(list.join("\n"), list.length.toLocaleString() + "개를 한 줄에 하나씩 복사했습니다"));
  $("copy-comma").addEventListener("click", () => copy(list.join(", "), list.length.toLocaleString() + "개를 쉼표로 이어 복사했습니다"));
  $("copy-links").addEventListener("click", () => copy(list.map(searchUrl).join("\n"), list.length.toLocaleString() + "개의 검색 링크를 복사했습니다"));
  $("save").addEventListener("click", () => {
    if (!list.length) return toast("저장할 검색어가 없습니다");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob(["﻿" + list.join("\r\n")], { type: "text/plain;charset=utf-8" }));
    a.download = "검색어_" + (tokens[0] ? tokens[0].text : "목록") + ".txt";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  });

  onTitle();
})();
