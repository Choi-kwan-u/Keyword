// 화면 동작. 조합 로직은 core.js (window.KW)
(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const LIMIT = 5000;
  const NEXT = { core: "must", must: "sub", sub: "off", off: "core" };
  const KIND_LABEL = { core: "핵심", must: "필수", sub: "보조", off: "제외" };

  let tokens = [];          // [{text, kind, custom}]
  let list = [];            // 화면에 보이는 검색어
  let removed = new Set();  // 사용자가 지운 줄

  function opts() {
    return {
      min: +$("min").value, max: +$("max").value, limit: LIMIT,
      reorder: $("reorder").checked,
      needCore: $("needCore").checked,
      tailLast: $("tailLast").checked,
    };
  }

  // 상품명이 바뀌면: 단어를 새로 뽑되, 사용자가 바꿔둔 종류와 직접 추가한 단어는 유지
  function onTitle() {
    const prev = new Map(tokens.map((t) => [t.text.toLowerCase(), t]));
    const fresh = KW.tokenize($("title").value).map((t) => {
      const p = prev.get(t.text.toLowerCase());
      return p && p.touched ? Object.assign(t, { kind: p.kind, touched: true }) : t;
    });
    const have = new Set(fresh.map((t) => t.text.toLowerCase()));
    // 직접 추가한 단어는 같은 상품명을 고치는 동안만 유지(겹치는 단어가 하나도 없으면 다른 상품으로 본다)
    const same = tokens.some((t) => !t.custom && have.has(t.text.toLowerCase()));
    const customs = same ? tokens.filter((t) => t.custom && !have.has(t.text.toLowerCase())) : [];
    tokens = $("title").value.trim() ? fresh.concat(customs) : [];
    removed = new Set();
    renderChips();
    regen();
  }

  function renderChips() {
    const box = $("chips");
    box.textContent = "";
    tokens.forEach((t, i) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "chip " + t.kind;
      b.textContent = t.text;
      b.title = KIND_LABEL[t.kind] + " (눌러서 바꾸기)";
      b.setAttribute("aria-label", t.text + ", " + KIND_LABEL[t.kind]);
      b.addEventListener("click", () => {
        t.kind = NEXT[t.kind];
        t.touched = true;
        renderChips();
        regen();
        box.children[i].focus();
      });
      box.appendChild(b);
    });
    $("words-card").hidden = tokens.length === 0;
  }

  function regen() {
    const r = KW.generate(tokens, opts());
    list = r.list.filter((k) => !removed.has(k));
    const nMust = tokens.filter((t) => t.kind === "must").length;
    $("note").textContent = r.total > LIMIT
      ? "전체 " + r.total.toLocaleString() + "개 중 앞 " + LIMIT.toLocaleString() + "개만 표시 · 단어 수를 줄여보세요"
      : "";
    $("empty").textContent = nMust > opts().max
      ? "필수 단어가 " + nMust + "개인데 단어 수는 최대 " + opts().max + "개입니다. 필수를 줄이거나 단어 수를 늘리세요."
      : "만들 수 있는 검색어가 없습니다. 핵심이나 필수 단어가 하나 이상 있는지 확인하세요.";
    renderList();
  }

  function renderList() {
    const ul = $("list");
    const frag = document.createDocumentFragment();
    for (const k of list) {
      const li = document.createElement("li");
      const kw = document.createElement("button");
      kw.type = "button"; kw.className = "kw"; kw.textContent = k; kw.title = "눌러서 복사";
      const del = document.createElement("button");
      del.type = "button"; del.className = "del"; del.textContent = "×";
      del.setAttribute("aria-label", k + " 지우기");
      li.append(kw, del);
      frag.appendChild(li);
    }
    ul.textContent = "";
    ul.appendChild(frag);
    $("count").textContent = list.length.toLocaleString();
    $("result-card").hidden = tokens.length === 0;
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
  ["reorder", "needCore", "tailLast"].forEach((id) => $(id).addEventListener("change", regen));
  // 최소 > 최대가 되면 방금 바꾼 쪽에 다른 쪽을 맞춘다
  $("min").addEventListener("change", () => { if (+$("min").value > +$("max").value) $("max").value = $("min").value; regen(); });
  $("max").addEventListener("change", () => { if (+$("max").value < +$("min").value) $("min").value = $("max").value; regen(); });

  $("add-form").addEventListener("submit", (e) => {
    e.preventDefault();
    const words = $("add").value.trim().split(/[\s,]+/).filter(Boolean);
    for (const w of words) {
      if (tokens.some((t) => t.text.toLowerCase() === w.toLowerCase())) continue;
      tokens.push({ text: w, kind: KW.classify(w), custom: true, touched: true });
    }
    $("add").value = "";
    renderChips();
    regen();
  });

  $("list").addEventListener("click", (e) => {
    const li = e.target.closest("li");
    if (!li) return;
    const k = li.querySelector(".kw").textContent;
    if (e.target.classList.contains("del")) {
      removed.add(k);
      list = list.filter((x) => x !== k);
      li.remove();
      $("count").textContent = list.length.toLocaleString();
      $("empty").hidden = list.length > 0;
    } else {
      copy(k, "복사: " + k);
    }
  });

  $("copy").addEventListener("click", () => copy(list.join("\n"), list.length.toLocaleString() + "개를 줄바꿈으로 복사했습니다"));
  $("copy-comma").addEventListener("click", () => copy(list.join(", "), list.length.toLocaleString() + "개를 쉼표로 복사했습니다"));
  $("shuffle").addEventListener("click", () => {
    for (let i = list.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [list[i], list[j]] = [list[j], list[i]];
    }
    renderList();
  });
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
