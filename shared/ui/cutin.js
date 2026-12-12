// 対戦版（online）と1台版（local）で共通の演出の出し方：テーマ・回戦のカットインと、N長2短の短所②をめくる演出。
// 正本はリポジトリの shared/ui/。写し（各版の js/ui/）は scripts/sync-shared.mjs が作るので、写しは直さない。
// 中身の HTML は parts.js（themeCutinHtml・roundCutinHtml・revealCutinHtml）。見た目は ui.css の .cutin。
//
// 決まり（両方の版で同じ）
//   ・1つずつ順に出し、時間が来たら次へ。タップ（クリック）・Enter・Space で次へ（最後なら閉じる）。Esc で残りもまとめて閉じる
//   ・出た直後の TAP_GUARD_MS のタップは受け止めるだけ（前の画面のボタンを連打したときに、すぐ閉じてしまわないように）
//   ・めくる演出は「裏向きのままドラムロール（drum ミリ秒）→ めくって表（残り）」。裏のあいだのタップは「すぐめくる」、表のあいだのタップは「次へ」
//   ・「動きを減らす」設定（prefers-reduced-motion）では動かさない。カットインは1枚 still ミリ秒、めくる演出は裏 → 表を切り替えるだけ
//   ・文は読み上げにも流す（#cutin 自体は aria-hidden）。音は deps.sfx（音 OFF なら各版の SFX が鳴らさない）

import { CUTIN_MS, TAP_GUARD_MS, revealCutinHtml, roundCutinHtml, themeCutinHtml } from "./parts.js";

// deps：{ box: () => #cutin の要素, sfx, announce(text), reduced: () => 動きを減らす設定か, now: () => ミリ秒 }
export function createCutin(deps) {
  let queue = [];
  let timer = null;
  let rollTimers = [];
  let shownAt = 0;
  let cur = null;
  let onDone = null;
  let solid = false;
  const now = deps.now || (() => (typeof performance !== "undefined" ? performance.now() : Date.now()));
  const play = name => { try { deps.sfx[name](); } catch (e) { /* 音が鳴らない環境でも続ける */ } };

  function stopRoll() { rollTimers.forEach(clearTimeout); rollTimers = []; }

  function paint(item, cls) {
    const el = deps.box();
    if (!el) return;
    el.className = "cutin cutin--" + item.kind + (solid ? " solid" : "") + (deps.reduced() ? " still" : "") + (cls ? " " + cls : "");
    el.innerHTML = item.html;
    el.hidden = false;
    if (typeof document !== "undefined") document.body.classList.add("cutin-open");
  }

  function showNext() {
    clearTimeout(timer);
    timer = null;
    stopRoll();
    const item = queue.shift();
    cur = item || null;
    if (!item || !deps.box()) { finish(); return; }
    shownAt = now();
    const still = deps.reduced();
    if (item.kind === "reveal") {
      // 裏向きのまま：ドラムロール（音は約0.7秒なので、裏のあいだ続けて鳴らす）
      item.stage = "back";
      paint(item, still ? "" : "drum");
      if (deps.announce) deps.announce("伏せられた短所②をオープンします");
      const drum = Math.max(0, Math.min(item.drum, item.ms));
      for (let t = 0; t < drum - 200; t += 700) rollTimers.push(setTimeout(() => play("suspenseRoll"), t));
      timer = setTimeout(() => flip(item), drum);
      return;
    }
    paint(item, "");
    play("cutin");
    if (deps.announce && item.text) deps.announce(item.text);
    timer = setTimeout(showNext, still ? Math.min(CUTIN_MS.still, item.ms) : item.ms);
  }

  // めくる：表にして、残りの時間だけ見せる
  function flip(item) {
    clearTimeout(timer);
    stopRoll();
    if (cur !== item || item.stage !== "back") return;
    item.stage = "open";
    item.html = revealCutinHtml({ open: true, hidden: item.hidden, hiddenBy: item.hiddenBy });
    paint(item, deps.reduced() ? "" : "flipping");
    // 裏の面を描いた後に .open を付けて、裏から表へ回す（動きを減らす設定では最初から表）
    const el = deps.box();
    if (el && !deps.reduced()) {
      const card = el.querySelector(".reveal-card");
      if (card) { card.classList.remove("open"); void card.offsetWidth; card.classList.add("open"); }
    }
    play("revealImpact");
    if (deps.announce) deps.announce("短所②は「" + item.hidden + "」");
    const rest = Math.max(0, item.ms - item.drum);
    timer = setTimeout(showNext, rest);
  }

  function finish() {
    clearTimeout(timer);
    timer = null;
    stopRoll();
    queue = [];
    cur = null;
    const el = deps.box();
    if (el) { el.hidden = true; el.innerHTML = ""; el.className = "cutin"; }
    if (typeof document !== "undefined") document.body.classList.remove("cutin-open");
    const fn = onDone;
    onDone = null;
    if (fn) fn();
  }

  return {
    // items：themeItem・roundItem・revealItem の配列。done：全部閉じた後に呼ぶ。opts.solid：地を塗りつぶす（後ろを見せない）
    play(items, done, opts = {}) {
      onDone = null;
      finish();
      solid = !!opts.solid;
      queue = items.filter(Boolean).slice();
      onDone = done || null;
      showNext();
    },
    active() { const el = deps.box(); return !!el && !el.hidden; },
    current() { return cur ? cur.kind : null; },
    // タップ・Enter・Space：次へ（めくる演出の裏のあいだは、すぐめくる）。出た直後は受け止めるだけ。戻り値：受け止めたか
    next() {
      if (!this.active()) return false;
      if (now() - shownAt < TAP_GUARD_MS) return true;
      if (cur && cur.kind === "reveal" && cur.stage === "back") { shownAt = now(); flip(cur); return true; }
      showNext();
      return true;
    },
    // Esc：残りもまとめて閉じる（閉じた後の処理は呼ぶ）。silent：閉じた後の処理を呼ばずに片付ける
    close({ silent = false } = {}) {
      if (silent) onDone = null;
      if (!this.active() && !queue.length) { if (!silent) finish(); return; }
      finish();
    }
  };
}

// 出すものを作る（中身の HTML と、読み上げに流す文と、長さ）
export function themeItem(pos, roundsText, ms) {
  return {
    kind: "theme",
    html: themeCutinHtml(pos, roundsText),
    text: "今回のテーマは「" + pos.name + "」。この人を「" + pos.name + "」として許せるかで選ぼう。" + roundsText + "。",
    ms: ms || CUTIN_MS.theme
  };
}
export function roundItem(o, ms) {
  return {
    kind: "round",
    html: roundCutinHtml(o),
    text: "第" + o.round + "回戦（全" + o.max + "回戦）。短所は「" + o.flaw + "」" + (o.two ? "と、裏向きの短所②" : "") + "。テーマは「" + o.pos.name + "」。",
    ms: ms || CUTIN_MS.round
  };
}
// hidden・hiddenBy：めくった後の短所②（裏のあいだは HTML に入れない）。ms：全体の長さ。drum：裏のままの長さ
export function revealItem(hidden, hiddenBy, ms, drum) {
  const total = ms || CUTIN_MS.reveal;
  return {
    kind: "reveal",
    html: revealCutinHtml({ open: false }),
    hidden, hiddenBy,
    ms: total,
    // 裏のままの長さは、指定が無ければ全体と同じ割合（既定 5秒のうち2秒）
    drum: Math.min(drum || Math.round(total * CUTIN_MS.revealDrum / CUTIN_MS.reveal), total)
  };
}
