// 상품명 -> 검색어 조합. 화면과 무관한 순수 로직(브라우저·node 공용).
(function (root) {
  "use strict";

  // 검색어로 쓸 일이 없는 판매 문구
  const STOP = new Set([
    "무료배송", "당일발송", "당일배송", "빠른배송", "정품", "증정", "사은품", "특가", "할인", "세일",
    "행사", "이벤트", "추천", "인기", "신상", "신제품", "best", "new", "hot", "sale", "공식", "공식몰",
    "본사", "본사직영", "직영", "국내배송", "해외배송", "묶음", "묶음배송", "선물용", "택1", "택일",
  ]);

  // 수량·포장 단위: "60정", "2개월분", "3박스" -> 뺀다
  const QTY = /^\d+(\.\d+)?(정|알|개|병|박스|포|캡슐|개월|개월분|주분|일분|회분|ea|p|pcs|팩|세트|입|매|장|봉|통|구|롤|켤레|벌|종)$/i;

  // 함량·규격: "5mg", "600mg", "500ml" -> 남기되 '보조'로 둔다
  const SPEC = /^\d+(\.\d+)?(mg|mcg|μg|ug|g|kg|ml|l|iu|%|억|만|cfu|kcal|cm|mm|m|인치|w|v|mah|gb|tb|hz|도|배|단|인용|호)$/i;

  // 혼자서는 검색어가 안 되는 꾸밈말 -> '보조'
  const MODIFIER = new Set([
    "식물성", "동물성", "오가닉", "유기농", "천연", "자연", "고함량", "저함량", "저분자", "대용량", "소용량",
    "프리미엄", "순수", "국내산", "국산", "수입", "무첨가", "무설탕", "무가당", "고순도", "고농축", "저자극",
    "휴대용", "가정용", "업소용", "남성용", "여성용", "남녀공용", "어린이", "성인", "신형", "구형", "정식",
  ]);

  // 맨 뒤에만 올 수 있는 말: "멜라토닌 함유"는 되지만 "함유 멜라토닌"은 안 된다
  const TAIL = new Set(["함유", "포함", "추가", "첨가", "함량", "배합", "사용", "적용"]);

  const CORE = "core", MUST = "must", SUB = "sub", OFF = "off";

  function classify(word) {
    if (SPEC.test(word) || MODIFIER.has(word) || TAIL.has(word)) return SUB;
    return CORE;
  }

  // 상품명 -> [{text, kind}]
  function tokenize(title) {
    let t = String(title || "");
    t = t.replace(/\d+\s*\+\s*\d+/g, " ");                 // 1+1, 2 + 1
    t = t.replace(/[\[\]\(\)【】{}<>「」『』"'“”‘’]/g, " ");  // 괄호·따옴표는 기호만 지움
    t = t.replace(/[×✕✖*]/g, " ");                         // 곱하기 기호
    t = t.replace(/([0-9A-Za-z가-힣])\s+[xX]\s+(?=[0-9A-Za-z가-힣])/g, "$1 "); // "오가닉 x 600mg" 의 x

    const seen = new Set();
    const out = [];
    for (let w of t.split(/[\s,\/|·+&]+/)) {
      w = w.replace(/^[-_.!~:;]+|[-_.!~:;]+$/g, "");
      if (!w) continue;
      const low = w.toLowerCase();
      if (STOP.has(low)) continue;
      if (/^\d+(\.\d+)?$/.test(w)) continue;               // 숫자만
      if (/^[xX]\d+$/.test(w)) continue;                   // x2
      if (QTY.test(w)) continue;
      if (!/[0-9A-Za-z가-힣]/.test(w)) continue;           // 기호만
      if (w.length === 1) continue;                        // 한 글자("x", "용" 등)
      if (seen.has(low)) continue;
      seen.add(low);
      out.push({ text: w, kind: classify(w) });
    }
    return out;
  }

  function* pick(items, n, ordered, start, cur, used) {
    if (cur.length === n) { yield cur.slice(); return; }
    for (let i = ordered ? 0 : start; i < items.length; i++) {
      if (ordered && used[i]) continue;
      used[i] = true; cur.push(items[i]);
      yield* pick(items, n, ordered, i + 1, cur, used);
      cur.pop(); used[i] = false;
    }
  }

  // opts: {min, max, reorder, needCore, tailLast, limit}
  // 단어 수가 많으면 조합이 폭발하므로(어순까지 켜면 n! 배), limit 개를 채우면
  // 즉시 멈춘다. pick 은 지연 생성기라 멈추는 순간 그 이후는 계산하지 않는다.
  function generate(tokens, opts) {
    const o = Object.assign({ min: 2, max: 3, reorder: true, needCore: true, tailLast: true, limit: 5000 }, opts);
    const items = tokens.filter((x) => x.kind !== OFF);
    const must = items.filter((x) => x.kind === MUST);   // 필수: 모든 검색어에 반드시 들어감
    const out = [];
    let capped = false;
    const hi = Math.min(o.max, items.length);
    outer:
    for (let n = Math.max(1, o.min); n <= hi; n++) {
      for (const c of pick(items, n, o.reorder, 0, [], [])) {
        if (must.length && !must.every((m) => c.includes(m))) continue;
        if (o.needCore && !c.some((x) => x.kind === CORE || x.kind === MUST)) continue;
        if (o.tailLast && c.some((x, i) => TAIL.has(x.text) && i !== c.length - 1)) continue;
        if (o.tailLast && n === 1 && TAIL.has(c[0].text)) continue;
        out.push(c.map((x) => x.text).join(" "));
        if (out.length >= o.limit) { capped = true; break outer; }   // 한도 채우면 중단
      }
    }
    return { list: out, total: out.length, capped };
  }

  // ── 네이버 모바일 검색 URL ───────────────────────────────────────────────
  // 관찰된 자동완성형 주소를 재현한다. ackey·acr 의 네이버 내부 의미나 서버
  // 검증 규칙까지 확인한 것은 아니다. 모양만 맞춘 값이다.
  const ACKEY_CHARS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";

  // 0 ~ n-1 정수. 가능하면 crypto 로, 없으면 Math.random 으로.
  function randInt(n) {
    const c = typeof crypto !== "undefined" ? crypto : null;
    if (c && c.getRandomValues) {
      const a = new Uint32Array(1);
      const limit = Math.floor(0xffffffff / n) * n;   // 나머지 편향 제거
      let x;
      do { c.getRandomValues(a); x = a[0]; } while (x >= limit);
      return x % n;
    }
    return Math.floor(Math.random() * n);
  }

  // 8자리 영문·숫자. used(Set)를 주면 같은 생성 작업 안에서 중복을 피한다.
  function ackey(used) {
    let v;
    do {
      v = "";
      for (let i = 0; i < 8; i++) v += ACKEY_CHARS[randInt(ACKEY_CHARS.length)];
    } while (used && used.has(v));
    if (used) used.add(v);
    return v;
  }

  // searchUrl(query)                       -> where·query 만 (단순형)
  // searchUrl(query, { full:true, ... })   -> sm·where·query·ackey·acq·acr·qdt (관찰 형식)
  //   opts: { full, ackey, used, acq, acqPool, acr }
  //   - ackey: 직접 지정. 없으면 생성(used 로 중복 회피)
  //   - acq:   직접 지정. 없으면 acqPool 에서 랜덤. 둘 다 없으면 acq 생략
  //   - acr:   직접 지정. 없으면 1~10 랜덤
  function searchUrl(query, opts) {
    const o = opts || {};
    const u = new URL("https://m.search.naver.com/search.naver");
    if (!o.full) {
      u.searchParams.set("where", "m");
      u.searchParams.set("query", query);
      return u.toString();
    }
    u.searchParams.set("sm", "mtp_sug.top");
    u.searchParams.set("where", "m");
    u.searchParams.set("query", query);
    u.searchParams.set("ackey", o.ackey || ackey(o.used));
    const acq = o.acq != null && o.acq !== ""
      ? o.acq
      : (o.acqPool && o.acqPool.length ? o.acqPool[randInt(o.acqPool.length)] : "");
    if (acq) u.searchParams.set("acq", acq);
    u.searchParams.set("acr", String(o.acr != null ? o.acr : randInt(10) + 1));
    u.searchParams.set("qdt", "0");
    return u.toString();
  }

  const api = { tokenize, generate, classify, ackey, searchUrl, randInt, CORE, MUST, SUB, OFF };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.KW = api;
})(typeof window !== "undefined" ? window : globalThis);
