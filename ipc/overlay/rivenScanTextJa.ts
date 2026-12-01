import type { RivenStat } from "./rivenScanText";

interface JaStat {
  /** The English name the rest of the riven pipeline uses. */
  name: string;
  ja: string;
  /** The card prints the name before the value for these, after it for the rest. */
  nameFirst?: boolean;
}

// Spellings follow the Japanese game client's riven card.
export const JA_RIVEN_STATS: readonly JaStat[] = [
  { name: "Critical Chance", ja: "クリティカル率" },
  { name: "Critical Damage", ja: "クリティカルダメージ" },
  { name: "Multishot", ja: "マルチショット" },
  { name: "Fire Rate", ja: "発射速度" },
  { name: "Attack Speed", ja: "攻撃速度" },
  { name: "Damage", ja: "ダメージ" },
  { name: "Melee Damage", ja: "近接ダメージ" },
  { name: "Reload Speed", ja: "リロード速度" },
  { name: "Status Chance", ja: "状態異常確率" },
  { name: "Status Duration", ja: "状態異常の持続時間" },
  { name: "Punch Through", ja: "貫通距離" },
  { name: "Magazine Capacity", ja: "マガジンサイズ" },
  { name: "Ammo Maximum", ja: "弾薬所持上限" },
  { name: "Weapon Recoil", ja: "リコイル" },
  { name: "Zoom", ja: "ズーム" },
  { name: "Projectile Speed", ja: "弾速" },
  { name: "Impact", ja: "衝撃" },
  { name: "Puncture", ja: "貫通" },
  { name: "Slash", ja: "切断" },
  { name: "Cold", ja: "冷気" },
  { name: "Heat", ja: "火炎" },
  { name: "Electricity", ja: "電気" },
  { name: "Toxin", ja: "毒" },
  { name: "Damage to Grineer", ja: "対グリニアダメージ", nameFirst: true },
  { name: "Damage to Corpus", ja: "対コーパスダメージ", nameFirst: true },
  { name: "Damage to Infested", ja: "対感染体ダメージ", nameFirst: true },
  { name: "Range", ja: "範囲" },
  { name: "Combo Duration", ja: "コンボ持続時間", nameFirst: true },
  { name: "Slide Attack", ja: "スライド攻撃のクリティカル率", nameFirst: true },
  { name: "Finisher Damage", ja: "追撃ダメージ" },
  { name: "Heavy Attack Efficiency", ja: "ヘビー攻撃効率" },
  { name: "Initial Combo", ja: "初期コンボ" },
  { name: "Chance to Gain Combo Count", ja: "コンボカウンターを得る確率", nameFirst: true },
  { name: "Additional Combo Count Chance", ja: "追加コンボカウント率" },
];

// Windows OCR drops a wrapped second line or the first glyph of a line, so long
// names also match when slightly cut. Short ones would collide, so they must be whole.
const MIN_CUT_LENGTH = 6;
const MIN_PREFIX_SHARE = 0.7;

interface NameHit {
  stat: JaStat;
  start: number;
  end: number;
  score: number;
}

interface ValueHit {
  start: number;
  value: number;
  sign: "+" | "-" | "x";
  used: boolean;
}

function normalise(raw: string): string {
  return (
    raw
      .normalize("NFKC")
      .replace(/\s+/g, "")
      // The OCR reads a multiplier's leading digit as a letter ("xl.72", "xO.58").
      .replace(/x[lI|](?=[.,]\d)/g, "x1")
      .replace(/x[Oo](?=[.,]\d)/g, "x0")
      .replace(/(\d),(\d)/g, "$1.$2")
      // A minus can come back as a long-vowel mark or the kanji for one.
      .replace(/[−–—ー一](?=\d)/g, "-")
      // Qualifiers carry numbers of their own that are not stat values.
      .replace(/\(?弓[はば]x2\)?/g, "")
      .replace(/\(?[ヘべ]?ビ?ー攻撃[はば]2倍\)?/g, "")
  );
}

function distance(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) {
      next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    row = next;
  }
  return row[b.length];
}

function candidates(text: string, stat: JaStat): NameHit[] {
  const hits: NameHit[] = [];
  const full = stat.ja;
  const add = (start: number, length: number, score: number): void => {
    hits.push({ stat, start, end: start + length, score });
  };
  for (let at = text.indexOf(full); at !== -1; at = text.indexOf(full, at + 1)) {
    add(at, full.length, full.length + 1);
  }
  if (full.length < MIN_CUT_LENGTH) return hits;

  const shortest = Math.ceil(full.length * MIN_PREFIX_SHARE);
  for (let at = 0; at + shortest <= text.length; at++) {
    // Cut tail: the longest prefix present here.
    let length = 0;
    while (length < full.length && text[at + length] === full[length]) length++;
    if (length >= shortest && length < full.length) add(at, length, length);
    // One or two leading glyphs lost, or one glyph misread (パ as バ).
    for (let lost = 1; lost <= 2 && full.length - lost >= MIN_CUT_LENGTH; lost++) {
      const tail = full.slice(lost);
      if (text.startsWith(tail, at)) add(at, tail.length, tail.length - 0.5);
    }
    const window = text.slice(at, at + full.length);
    if (window.length === full.length && distance(window, full) === 1) {
      add(at, full.length, full.length - 1);
    }
  }
  return hits;
}

function findNames(text: string): NameHit[] {
  const all = JA_RIVEN_STATS.flatMap((stat) => candidates(text, stat));
  all.sort((a, b) => b.score - a.score || a.start - b.start);
  const kept: NameHit[] = [];
  for (const hit of all) {
    if (kept.some((other) => hit.start < other.end && other.start < hit.end)) continue;
    // Base damage is only a stat right after its value; anywhere else the word
    // is the wrapped tail of a longer name.
    if (hit.stat.name === "Damage" && !/[+-]\d+(\.\d+)?%?$/.test(text.slice(0, hit.start))) {
      continue;
    }
    kept.push(hit);
  }
  return kept.sort((a, b) => a.start - b.start);
}

function findValues(text: string): ValueHit[] {
  // A number that stops at its decimal point lost its fraction, so it is unread.
  return [...text.matchAll(/([+-])(\d+(?:\.\d+)?)(?![\d.])|(x)(\d\.\d{1,2})/g)].map((match) => ({
    start: match.index,
    sign: (match[1] ?? match[3]) as ValueHit["sign"],
    value: Number(match[2] ?? match[4]),
    used: false,
  }));
}

/**
 * Parses the text Windows OCR reads off a Japanese riven card into the same shape
 * as the English parser. A stat whose value cannot be found keeps value null.
 */
export function parseRivenStatsJa(raw: string): RivenStat[] {
  const text = normalise(raw);
  const names = findNames(text);
  const values = findValues(text);
  const results: RivenStat[] = [];

  names.forEach((hit, index) => {
    let found: ValueHit | undefined;
    if (hit.stat.nameFirst) {
      const limit = names[index + 1]?.end ?? text.length;
      found = values.find((v) => !v.used && v.start >= hit.end && v.start < limit);
    } else {
      const limit = names[index - 1]?.start ?? 0;
      found = [...values].reverse().find((v) => !v.used && v.start < hit.start && v.start >= limit);
    }
    if (found) found.used = true;

    const multiplier = found?.sign === "x";
    const shownPositive = multiplier ? (found?.value ?? 1) >= 1 : found?.sign !== "-";
    // Recoil buffs display with a minus sign, opposite the parsed polarity.
    const positive = hit.stat.name === "Weapon Recoil" ? !shownPositive : shownPositive;

    results.push({
      name: hit.stat.name,
      positive,
      ...(positive !== shownPositive && { displayPositive: shownPositive }),
      value: found?.value ?? null,
      ...(multiplier && { multiplier: true }),
    });
  });

  return results;
}
