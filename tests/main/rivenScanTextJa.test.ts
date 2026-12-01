import fs from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { JA_RIVEN_STATS, parseRivenStatsJa } from "../../ipc/overlay/rivenScanTextJa";
import { statTagToDisplayName } from "../../config/shared/rivenStatDisplayNames";
import cards from "../fixtures/riven-ja/windows-ocr.json";

// Text Windows OCR ("ja") returned for 1080p captures, card region upscaled 3x,
// next to what each card actually shows.
const VARIANT = "x3-inv";

const describeStats = (text: string): string[] =>
  parseRivenStatsJa(text).map((stat) => {
    const sign = stat.multiplier ? "x" : (stat.displayPositive ?? stat.positive) ? "+" : "-";
    return `${stat.name}|${stat.value === null ? "?" : sign + stat.value}`;
  });

// The OCR returned no digits past the decimal point on this card.
const UNREAD: Record<number, string> = { 14: "Damage to Infested|x0.63" };

describe("Japanese riven card text", () => {
  it.each(cards)("reads card $card", ({ card, expect: shown, ocr }) => {
    const want = shown.map(([name, value]) => `${name}|${value}`);
    const unread = UNREAD[card];
    expect(describeStats(ocr[VARIANT])).toEqual(
      want.map((entry) => (entry === unread ? `${entry.split("|")[0]}|?` : entry)),
    );
  });

  it("reads a recoil increase as a negative stat", () => {
    expect(parseRivenStatsJa("+50.8% リコイル")).toEqual([
      { name: "Weapon Recoil", positive: false, displayPositive: true, value: 50.8 },
    ]);
  });

  it("ignores the numbers inside qualifiers", () => {
    expect(describeStats("+141.1% 発射速度(弓は x2)\n-3% ズーム")).toEqual([
      "Fire Rate|+141.1",
      "Zoom|-3",
    ]);
  });

  it("returns nothing for text without a stat", () => {
    expect(parseRivenStatsJa("Ceramic Dagger Paratis MR12 28")).toEqual([]);
  });

  it("names stats the way the rest of the app does", () => {
    const source = fs.readFileSync(
      path.resolve(__dirname, "../../config/shared/rivenStatDisplayNames.ts"),
      "utf8",
    );
    const known = new Set(
      [...source.matchAll(/^\s+(\w+): "/gm)].map(([, tag]) => statTagToDisplayName(tag)),
    );
    known.add(statTagToDisplayName("WeaponFireRateMod", true));

    expect(JA_RIVEN_STATS.filter((stat) => !known.has(stat.name))).toEqual([]);
  });

  it("spells every stat the way the game's Japanese dictionary does", () => {
    // The package blocks deep imports through "exports", so read the file beside its entry.
    const packageDir = path.dirname(require.resolve("warframe-public-export-plus"));
    const dictionary = fs
      .readFileSync(path.join(packageDir, "dict.ja.json"), "utf8")
      .replace(/<[^>]+>|\s/g, "");

    expect(JA_RIVEN_STATS.filter((stat) => !dictionary.includes(stat.ja))).toEqual([]);
  });
});
