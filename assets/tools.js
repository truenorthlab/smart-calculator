// 웹 계산기의 셈과 화면 연결. 입력한 수는 이 페이지 안에서만 쓰고, 보내거나 저장하지 않는다.
// 셈은 분수(BigInt)로 해서 0.1 + 0.2 = 0.3, 1 ÷ 3 × 3 = 1 이 그대로 나온다.
(function () {
  "use strict";

  // ── 정확한 수 ──────────────────────────────────────────────
  const magnitude = (n) => (n < 0n ? -n : n);

  function fraction(n, d = 1n) {
    if (d < 0n) [n, d] = [-n, -d];
    let [a, b] = [magnitude(n), d];
    while (b) [a, b] = [b, a % b];
    return a > 1n ? { n: n / a, d: d / a } : { n, d };
  }

  const plus = (a, b) => fraction(a.n * b.d + b.n * a.d, a.d * b.d);
  const minus = (a, b) => fraction(a.n * b.d - b.n * a.d, a.d * b.d);
  const times = (a, b) => fraction(a.n * b.n, a.d * b.d);
  const over = (a, b) => (b.n === 0n ? null : fraction(a.n * b.d, a.d * b.n));
  const compare = (a, b) => { const gap = a.n * b.d - b.n * a.d; return gap < 0n ? -1 : gap > 0n ? 1 : 0; };
  const ZERO = fraction(0n), ONE = fraction(1n), HUNDRED = fraction(100n);
  const percentOf = (part, whole) => over(times(whole, part), HUNDRED);
  const APPLY = { "+": plus, "-": minus, "*": times, "/": over };

  /** 사사오입한 평문(소수점은 늘 "."). places 가 음수면 정수 쪽을 깎는다. */
  function rounded(value, places) {
    const up = 10n ** BigInt(Math.max(places, 0)), down = 10n ** BigInt(Math.max(-places, 0));
    const divisor = value.d * down;
    const units = ((magnitude(value.n) * up * 2n + divisor) / (divisor * 2n)) * down;
    if (units === 0n) return "0";
    const digits = units.toString().padStart(Math.max(places, 0) + 1, "0");
    const cut = digits.length - Math.max(places, 0);
    const tail = digits.slice(cut).replace(/0+$/, "");
    return (value.n < 0n ? "-" : "") + digits.slice(0, cut) + (tail && "." + tail);
  }

  const SIGNIFICANT = 15, LONGEST_PLAIN = 18;

  /** 10^e ≤ |값| < 10^(e+1) 인 e. */
  function exponentOf(value) {
    const n = magnitude(value.n);
    const e = n.toString().length - value.d.toString().length;
    const [left, right] = e >= 0 ? [n, value.d * 10n ** BigInt(e)] : [n * 10n ** BigInt(-e), value.d];
    return left < right ? e - 1 : e;
  }

  /** 앱과 같은 표기 — 유효숫자 15자리, 길어지면 지수. */
  function plain(value) {
    if (value.n === 0n) return "0";
    const text = rounded(value, SIGNIFICANT - 1 - exponentOf(value));
    if (text.replace("-", "").length <= LONGEST_PLAIN) return text;
    const [whole, tail = ""] = text.replace("-", "").split(".");
    const digits = (whole + tail).replace(/^0+/, "").replace(/0+$/, "");
    const e = whole === "0" ? -(tail.length - tail.replace(/^0+/, "").length + 1) : whole.length - 1;
    return `${value.n < 0n ? "-" : ""}${digits[0]}${digits.length > 1 ? "." + digits.slice(1) : ""}e${e < 0 ? "-" : "+"}${Math.abs(e)}`;
  }

  // ── 읽기 ──────────────────────────────────────────────────
  const LONGEST_INPUT = 40;

  const tidy = (text) => text.normalize("NFKC").replace(/[\s'’_]/g, "").replace(/[−–﹣]/g, "-")
    .replace(/[०-९]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x966 + 48));

  /** 소수점이 "." 인 평문을 그대로 분수로. */
  function parsed(text) {
    const [whole, tail = ""] = text.split(".");
    return fraction(BigInt(whole + tail || "0"), 10n ** BigInt(tail.length));
  }

  /** 적은 수를 읽는다. 못 읽으면 null. "1.500" 은 소수 쉼표를 쓰는 곳에서 1500 이다. */
  function read(text, decimal) {
    let s = tidy(text).replace(/^(-?)[¥₩$€₹]/, "$1").replace(/[¥₩$€₹円원%]$/, "");
    if (!s || s.length > LONGEST_INPUT) return null;
    const other = decimal === "," ? "." : ",";
    if (s.includes(other)) {
      const pieces = s.replace("-", "").split(decimal)[0].split(other);
      const grouped = !s.slice(s.indexOf(decimal) + 1 || s.length).includes(other)
        && /^\d{1,3}$/.test(pieces[0]) && /^\d{3}$/.test(pieces.at(-1)) && pieces.slice(1, -1).every((p) => /^\d{2,3}$/.test(p));
      if (grouped) s = s.split(other).join("");
      else if (pieces.length === 2 && !s.includes(decimal)) s = s.replace(other, decimal);
      else return null;
    }
    const match = /^(-?)(\d*)(?:\.(\d*))?$/.exec(s.replace(decimal, "."));
    if (!match || !(match[2] || match[3])) return null;
    return parsed(match[0]);
  }

  /** 이제 막 적기 시작한 칸(「-」「¥」「.」). 「..」는 잘못 적은 것이다. */
  const UNFINISHED = /^-?(?:[¥₩$€₹]?[.,]?|[.,]?[¥₩$€₹円원%])$/;
  /** 적혀 있는데 수로 읽지 못하는 칸. 빈칸처럼 0으로 치면 틀린 답이 맞는 얼굴로 나온다. */
  const unreadable = (text, decimal) => !UNFINISHED.test(tidy(text)) && read(text, decimal) === null;

  // ── 식 ────────────────────────────────────────────────────
  // % 는 앱과 같이 읽는다: + − 뒤에서는 앞 값의 비율(200 + 10% = 220), 그 밖에서는 ÷100.
  /**
   * exact 는 15자리로 깎아 적은 수의 원래 값들 {at, text, value} — 그 자리의 글이 그대로면 원래 값을 쓴다.
   * operand 는 연산자로 끝난 식의 마지막 값. 답과 함께 마지막 연산(last)과 마지막 항(term)을 돌려준다.
   */
  function evaluate(text, decimal, exact = [], operand = null) {
    const written = tidy(text).replace(/[×xX]/g, "*").replace(/[÷:]/g, "/");
    const source = operand ? written : written.replace(/[*/+(-]+$/, "");
    if (!source) return { error: "empty" };
    const words = [...source.matchAll(/[\d.,]+|[-+*/()%]/g)];
    if (words.map((word) => word[0]).join("") !== source || source.length - exact.reduce((sum, e) => sum + e.text.length, 0) > 200) return { error: "syntax" };
    const tokens = words.map((word) => (exact.find((e) => e.at === word.index && e.text === word[0]) || { value: word[0] }).value);
    if (operand) tokens.push(operand);
    let at = 0, last = null, term = null;
    const fail = (error) => { throw { error }; };

    function atom() {
      if (tokens[at] === "(") {
        at += 1;
        const outside = last;
        const value = sum();
        last = outside;
        if (tokens[at] === ")") at += 1;
        else if (at < tokens.length) fail("syntax");
        return value;
      }
      const value = tokens[at] === undefined ? null : typeof tokens[at] === "string" ? read(tokens[at], decimal) : tokens[at];
      if (!value) fail("syntax");
      at += 1;
      return value;
    }

    /** whole 이 있으면(+ − 바로 뒤) % 는 그 값의 비율이다. */
    function factor(whole) {
      if (tokens[at] === "-" || tokens[at] === "+") {
        const sign = tokens[at] === "-" ? fraction(-1n) : ONE;
        at += 1;
        return times(sign, factor(whole));
      }
      const value = atom();
      if (tokens[at] !== "%") return value;
      // 앱처럼 잇달아 누른 % 는 한 번이다.
      while (tokens[at] === "%") at += 1;
      return percentOf(value, whole || ONE);
    }

    function product(whole) {
      let value = factor(whole);
      while (tokens[at] === "*" || tokens[at] === "/") {
        const operator = tokens[at];
        at += 1;
        const right = factor(null);
        value = APPLY[operator](value, right) || fail("zero");
        last = { operator, value: right };
      }
      return value;
    }

    function sum() {
      let value = product(null), right = value;
      while (tokens[at] === "+" || tokens[at] === "-") {
        const operator = tokens[at];
        at += 1;
        last = null;
        right = product(value);
        value = APPLY[operator](value, right);
        last = last || { operator, value: right };
      }
      term = right;
      return value;
    }

    try {
      const value = sum();
      return at === tokens.length ? { value, last, term } : { error: "syntax" };
    } catch (problem) {
      if (problem.error) return problem;
      throw problem;
    }
  }

  // ── 키패드 ────────────────────────────────────────────────
  // 같은 키에 앱의 계산기와 같은 답을 낸다. settled 는 「=」로 나온 답이 서 있는 동안, failed 는 「=」로 0으로 나눈 뒤다.
  const EMPTY_PAD = { text: "", last: "", exact: [], settled: false, failed: false, repeat: null };
  const ENDS_WITH_OPERATOR = /[-+×÷*/xX:]$/;
  /** 이어 갈 답의 한도(앱의 수도 10^127 에서 넘친다)와 분수로 들고 갈 자릿수. */
  const FARTHEST_EXPONENT = 127, LONGEST_FRACTION = 100;

  /** 칸에 적는 글. 지수 표기는 식으로 읽지 못해 자릿수로 편다. */
  const typable = (value, decimal) =>
    rounded(value, value.n === 0n ? 0 : SIGNIFICANT - 1 - exponentOf(value)).replace(".", decimal);

  /** 답을 되풀이해 곱하면 분수가 두 배씩 길어진다 — 길어지면 60자리로 줄인다. */
  const shortened = (value) =>
    [value.n, value.d].some((part) => part.toString().length > LONGEST_FRACTION) ? parsed(rounded(value, 59 - exponentOf(value))) : value;

  /** 칸의 at 자리에 적은 값의 원래 값. 부호는 글에 따로 있다. */
  const remembered = (text, value, at) => {
    const signed = text.startsWith("-");
    return { at: at + (signed ? 1 : 0), text: text.slice(signed ? 1 : 0), value: shortened(fraction(magnitude(value.n), value.d)) };
  };

  function settle(pad, value, expression, repeat, decimal) {
    if (value.n !== 0n && Math.abs(exponentOf(value)) > FARTHEST_EXPONENT) return pad;
    const text = typable(value, decimal);
    return { ...EMPTY_PAD, text, last: `${expression} =`, exact: [remembered(text, value, 0)], settled: true, repeat };
  }

  /** 괄호 안이 빈 채로 끝난 식(2 × ( · 2 × (3 +)은 「=」를 눌러도 답이 없다. */
  const leftOpen = (text) => /\($/.test(text) || (ENDS_WITH_OPERATOR.test(text) && text.split("(").length > text.split(")").length);

  /** 연산자로 끝난 식이 이어받는 값(5 + → 5, 2 + 3 × → 3). */
  const pending = (text, now) => (/[-+]$/.test(text) ? now.value : now.term);

  function finish(pad, text, decimal) {
    if (leftOpen(text)) return pad;
    const now = evaluate(text, decimal, pad.exact);
    if (now.error === "zero") return { ...pad, text, failed: true };
    if (!now.value) return pad;
    if (pad.settled && !text.endsWith("%")) {
      if (!pad.repeat) return pad;
      const { operator, value } = pad.repeat;
      const sign = { "*": "×", "/": "÷" }[operator] || operator;
      return settle(pad, APPLY[operator](now.value, value), text + sign + typable(value, decimal), pad.repeat, decimal);
    }
    if (ENDS_WITH_OPERATOR.test(text)) {
      const operand = pending(text, now), whole = text + typable(operand, decimal);
      const { value, last } = evaluate(text, decimal, pad.exact, operand);
      return value ? settle(pad, value, whole, last, decimal) : { ...pad, text: whole, failed: true };
    }
    return /^-?[\d.,]*$/.test(text) ? pad : settle(pad, now.value, text, now.last, decimal);
  }

  function pressOperator(pad, text, key, decimal) {
    const left = pad.failed ? "" : text.replace(ENDS_WITH_OPERATOR, "");
    // 0으로 나눈 식은 더 잇지 않는다.
    if (evaluate(left, decimal, pad.exact).error === "zero") return { ...pad, text: left, failed: true };
    return { ...pad, text: (left || "0") + key, settled: false, failed: false, repeat: null };
  }

  function pressPercent(pad, text, decimal) {
    if (pad.failed || !text || text.endsWith("%") || leftOpen(text)) return pad;
    if (!ENDS_WITH_OPERATOR.test(text)) return { ...pad, text: `${text}%` };
    const now = evaluate(text, decimal, pad.exact);
    if (!now.value) return pad;
    const operand = pending(text, now), written = typable(operand, decimal);
    return { ...pad, text: `${text}${written}%`, exact: [...pad.exact, remembered(written, operand, text.length)] };
  }

  function press(pad, key, decimal) {
    const text = tidy(pad.text), { settled, failed } = pad;
    if (key === "clear") return EMPTY_PAD;
    if (key === "equals") return failed ? pad : finish(pad, text, decimal);
    if (key === "%") return pressPercent(pad, text, decimal);
    if (/^[-+×÷]$/.test(key)) return pressOperator(pad, text, key, decimal);
    if (key === "back") {
      const left = text.slice(0, -1);
      return settled && /^-?$/.test(left) ? EMPTY_PAD : { ...pad, text: left, failed: false, exact: untouched(pad.exact, left.length) };
    }
    // 답이나 오류 뒤의 숫자는 새 계산을 시작하고, % 뒤의 숫자는 그 값을 새로 적는다.
    const fresh = settled || failed;
    const start = fresh ? "" : text.replace(/([-+×÷*/xX:])-[\d.,]+%$/, "$1").replace(/[\d.,]+%$/, "");
    const typing = /[\d.,]*$/.exec(start)[0];
    if (key === "." && typing.includes(decimal)) return pad;
    const next = key === "." ? start + (typing ? "" : "0") + decimal : (typing === "0" ? start.slice(0, -1) : start) + key;
    return fresh ? { ...EMPTY_PAD, text: next } : { ...pad, text: next, exact: untouched(pad.exact, start.length) };
  }

  /** end 자리부터 고쳤을 때 그대로 남는 값들. */
  const untouched = (exact, end) => exact.filter((e) => e.at + e.text.length <= end);

  // ── 도구 ──────────────────────────────────────────────────
  const positive = (v) => v !== null && v.n > 0n;
  const notNegative = (v) => v !== null && v.n >= 0n;
  /** 화면에 적히는 돈. 여러 답이 서로 맞으려면 나머지는 이 값에서 뺀다. */
  const toCents = (v) => {
    const cents = (magnitude(v.n) * 200n + v.d) / (v.d * 2n);
    return fraction(v.n < 0n ? -cents : cents, 100n);
  };

  function raisedTo(value, unit) {
    const steps = over(value, unit);
    const whole = steps.n / steps.d + (steps.n % steps.d > 0n ? 1n : 0n);
    return times(fraction(whole), unit);
  }

  // 무게는 g, 부피는 mL 가 바탕이고 100 g · 100 mL · 1개당 값으로 견준다. 온스·파운드·미국 액량 온스는 정의값이다.
  const UNITS = {
    g: ["weight", "1"], kg: ["weight", "1000"], oz: ["weight", "28.349523125"], lb: ["weight", "453.59237"],
    mL: ["volume", "1"], L: ["volume", "1000"], floz: ["volume", "29.5735295625"], ea: ["count", "1"],
  };
  const REFERENCE = { weight: HUNDRED, volume: HUNDRED, count: ONE };

  function unitPrice(price, amount, packs, unit) {
    if (!positive(price) || !positive(amount) || !positive(packs)) return null;
    const [kind, factor] = UNITS[unit];
    return times(over(price, times(times(amount, read(factor, ".")), packs)), REFERENCE[kind]);
  }

  const DAY = 86400000;
  /** "2026-12-28" → 하루 번호. 없는 날짜면 null. */
  function dayNumber(text) {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text || "");
    if (!match) return null;
    const [year, month, day] = match.slice(1).map(Number);
    const date = new Date(0);
    date.setUTCFullYear(year, month - 1, day);
    return date.getUTCMonth() === month - 1 && date.getUTCDate() === day ? Math.round(date.getTime() / DAY) : null;
  }

  const FARTHEST_DAYS = 3650000;

  // 도구마다 (읽은 칸) → {나타낼 값} 또는 {error}. 빈 칸은 empty 라 아무 말도 하지 않는다.
  const TOOLS = {
    percentOf: ({ rate, whole }) => (rate && whole ? { result: percentOf(rate, whole) } : { error: "empty" }),
    percentRatio: ({ part, whole }) => {
      if (!part || !whole) return { error: "empty" };
      return whole.n === 0n ? { error: "zero" } : { result: times(over(part, whole), HUNDRED) };
    },
    percentChange: ({ before, after }) => {
      if (!before || !after) return { error: "empty" };
      if (before.n === 0n) return { error: "zero" };
      return { result: times(over(minus(after, before), fraction(magnitude(before.n), before.d)), HUNDRED) };
    },
    discount: ({ price, rate, extra }) => {
      if (!notNegative(price) || !rate) return { error: "empty" };
      extra = extra || ZERO;
      if ([rate, extra].some((r) => r.n < 0n || compare(r, HUNDRED) > 0)) return { error: "range" };
      const kept = (r) => over(minus(HUNDRED, r), HUNDRED);
      const final = toCents(times(times(price, kept(rate)), kept(extra)));
      const off = times(minus(ONE, times(kept(rate), kept(extra))), HUNDRED);
      return { final, saved: minus(toCents(price), final), off };
    },
    split: ({ total, excluded, tip, people, unit }) => {
      if (!notNegative(total) || !people) return { error: "empty" };
      if (people.d !== 1n || people.n < 1n || people.n > 1000n) return { error: "people" };
      excluded = excluded || ZERO;
      tip = tip || ZERO;
      if (excluded.n < 0n || tip.n < 0n || compare(excluded, total) > 0) return { error: "range" };
      const shared = minus(total, excluded);
      const bill = toCents(plus(shared, percentOf(tip, shared)));
      const each = raisedTo(over(bill, people), unit);
      const collected = times(each, people);
      return { bill, each, collected, left: minus(collected, bill) };
    },
    unitPrice: (f) => {
      const packs = [f.packs_a, f.packs_b].map((v) => v || ONE);
      const [a, b] = ["a", "b"].map((k, i) => unitPrice(f[`price_${k}`], f[`amount_${k}`], packs[i], f[`unit_${k}`]));
      const kinds = [f.unit_a, f.unit_b].map((unit) => UNITS[unit][0]);
      if (packs.some((v) => v.d !== 1n || v.n < 1n)) return { kind_a: kinds[0], kind_b: kinds[1], error: "packs" };
      const shown = { per_a: a, per_b: b, kind_a: kinds[0], kind_b: kinds[1] };
      if (!a || !b) return { ...shown, error: "empty" };
      if (kinds[0] !== kinds[1]) return { ...shown, error: "mixed" };
      const order = compare(a, b);
      const [low, high] = order <= 0 ? [a, b] : [b, a];
      return { ...shown, verdict: order === 0 ? "same" : order < 0 ? "a" : "b", percent: times(over(minus(high, low), high), HUNDRED) };
    },
    daysBetween: ({ from, to }) => {
      if (from === null || to === null) return { error: "empty" };
      const days = Math.abs(to - from);
      return { days, inclusive: days + 1, weeks: Math.floor(days / 7), rest: days % 7 };
    },
    daysAfter: ({ start, count, direction }) => {
      if (start === null || !count) return { error: "empty" };
      count = times(count, direction);
      if (count.d !== 1n || magnitude(count.n) > BigInt(FARTHEST_DAYS)) return { error: "range" };
      const day = start + Number(count.n);
      const year = new Date(day * DAY).getUTCFullYear();
      return year >= 1 && year <= 9999 ? { date: day } : { error: "range" };
    },
  };

  // ── 표기 ──────────────────────────────────────────────────
  /** 방문자의 지역에 맞춘 숫자·날짜. */
  function notation(locale) {
    const number = (least) => new Intl.NumberFormat(locale, { minimumFractionDigits: least, maximumFractionDigits: 20, numberingSystem: "latn" });
    const short = number(0), cents = number(2);
    const exact = (value) => {
      const [digits, exponent] = plain(value).split("e");
      return short.format(digits) + (exponent ? ` × 10${[...String(Number(exponent))].map((c) => "⁰¹²³⁴⁵⁶⁷⁸⁹"[c] || "⁻").join("")}` : "");
    };
    /** 자릿수로 적으면 0 으로 보이거나(소수 20자리까지다) 칸을 넘칠 값. */
    const extreme = (value) => value.n !== 0n && Math.abs(exponentOf(value)) >= LONGEST_PLAIN;
    // 0.01 보다 작아도 0 으로 보이지 않게 두 자리는 남긴다.
    const brief = (value) => (extreme(value) ? exact(value) : short.format(rounded(value, value.n === 0n ? 2 : Math.max(2, 1 - exponentOf(value)))));
    const day = new Intl.DateTimeFormat(locale, { dateStyle: "full", timeZone: "UTC", calendar: "gregory", numberingSystem: "latn" });
    return {
      decimal: short.formatToParts(1.5).find((p) => p.type === "decimal").value,
      exact,
      count: (value) => short.format(value),
      brief,
      /** 57.6 은 57.60 으로, 74000 은 그대로. */
      money: (value) => {
        const text = rounded(value, 2);
        return text === "0" || extreme(value) ? brief(value) : (text.includes(".") ? cents : short).format(text);
      },
      date: (dayNumber) => day.format(new Date(dayNumber * DAY)),
    };
  }

  const core = { EMPTY_PAD, press, read, unreadable, evaluate, plain, rounded, fraction, dayNumber, notation, TOOLS, UNITS };
  if (typeof module !== "undefined") { module.exports = core; return; }

  // ── 화면 ──────────────────────────────────────────────────
  const page = document.documentElement.lang;
  // 같은 스페인어라도 멕시코는 소수점이 "." 이다 — 방문자의 지역 표기를 따른다.
  const locale = (navigator.languages || []).find((l) => l.toLowerCase().split("-")[0] === page) || page;
  const text = notation(locale), decimal = text.decimal;
  const fill = (template, values) => template.replace(/\{(\w+)\}/g, (_, key) => values[key]);

  /** 칸을 모두 읽는다. 읽지 못하는 칸이 하나라도 있으면 그 칸을 알리고 null. */
  function readForm(form) {
    const fields = {};
    let mistaken = false;
    for (const input of form.elements) {
      if (!input.name || input.tagName === "OUTPUT" || input.tagName === "BUTTON") continue;
      if (input.type === "date") fields[input.name] = dayNumber(input.value);
      else if (input.tagName === "SELECT") fields[input.name] = input.dataset.number === undefined ? input.value : read(input.value, ".");
      else {
        const wrong = unreadable(input.value, decimal);
        input.setAttribute("aria-invalid", wrong);
        mistaken = mistaken || wrong;
        fields[input.name] = read(input.value, decimal);
      }
    }
    return mistaken ? null : fields;
  }

  function shown(output, result) {
    const value = result[output.name];
    if (value === undefined || value === null) return output.dataset.empty || "—";
    switch (output.name) {
      case "verdict": return fill(output.dataset[value], { percent: text.brief(result.percent) });
      case "date": return text.date(value);
      case "weeks": return fill(output.dataset.text, { weeks: text.count(value), days: text.count(result.rest) });
    }
    if (typeof value === "number") return text.count(value);
    if (output.dataset.money !== undefined) return text.money(value);
    return output.dataset.suffix ? text.brief(value) + output.dataset.suffix : text.exact(value);
  }

  function write(form, result) {
    for (const output of form.querySelectorAll("output[name]")) {
      const next = shown(output, result);
      if (output.textContent !== next) output.textContent = next;
    }
    for (const kind of form.querySelectorAll("[data-kind]")) kind.textContent = kind.dataset[result[`kind_${kind.dataset.kind}`]];
    for (const note of form.querySelectorAll("[data-error]")) note.hidden = note.dataset.error !== result.error;
  }

  function wireTool(form) {
    const update = () => {
      const fields = readForm(form);
      write(form, fields ? TOOLS[form.dataset.tool](fields) : { error: "unreadable" });
    };
    form.addEventListener("input", update);
    form.addEventListener("submit", (event) => { event.preventDefault(); update(); });
    form.addEventListener("focusin", (event) => { if (event.target.inputMode === "decimal") event.target.select(); });
    for (const input of form.querySelectorAll("input[type=date][data-today]")) {
      const now = new Date();
      const day = new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate() + Number(input.dataset.today)));
      if (!input.value) input.value = day.toISOString().slice(0, 10);
    }
    update();
  }

  const LONG_ANSWER = 13;

  function wireKeypad(form) {
    const field = form.elements.expression;
    const answer = form.querySelector("output[name=answer]"), last = form.querySelector("output[name=last]");
    let pad = EMPTY_PAD;
    const update = () => {
      const { value, error } = evaluate(field.value, decimal, pad.exact);
      // 아직 적는 중일 수 있어 못 읽는 식은 조용히 비운다. 0으로 나눈 것만 알린다.
      answer.textContent = value ? text.exact(value) : error === "empty" ? "0" : error === "zero" ? answer.dataset.zero : "";
      // 긴 답은 줄이 갈라지지 않게 작게 그린다(모양은 style.css).
      answer.toggleAttribute("data-long", answer.textContent.length > LONG_ANSWER);
      field.scrollLeft = field.scrollWidth;
    };
    const show = (next) => {
      pad = next;
      [field.value, last.textContent] = [pad.text, pad.last];
      update();
    };
    const tap = (key) => show(press(pad, key, decimal));
    form.addEventListener("click", (event) => {
      const button = event.target.closest("button[data-key]");
      if (button) tap(button.dataset.key);
    });
    form.querySelector('button[data-key="."]').textContent = decimal;
    // 자판으로 적을 때도 답 뒤의 숫자는 새 계산이다. 고친 자리 뒤의 깎기 전 값은 버린다.
    let edited = 0;
    field.addEventListener("beforeinput", (event) => {
      const typed = tidy(event.data || "");
      edited = field.selectionStart;
      if (!(pad.settled || pad.failed) || !/^[\d.,(]/.test(typed) || edited !== field.value.length) return;
      event.preventDefault();
      if (/^[\d.,]$/.test(typed)) tap(/\d/.test(typed) ? typed : ".");
      else show({ ...EMPTY_PAD, text: event.data });
    });
    field.addEventListener("input", () => {
      pad = { ...pad, text: field.value, exact: untouched(pad.exact, Math.min(edited, field.value.length)), settled: false, failed: false };
      update();
    });
    form.addEventListener("submit", (event) => { event.preventDefault(); tap("equals"); });
    update();
  }

  for (const form of document.querySelectorAll("form[data-tool]")) wireTool(form);
  for (const form of document.querySelectorAll("form[data-keypad]")) wireKeypad(form);
  document.documentElement.classList.add("ready");
})();
