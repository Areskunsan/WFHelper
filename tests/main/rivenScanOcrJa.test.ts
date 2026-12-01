import { describe, expect, it } from "vitest";

import { bestJapaneseRead } from "../../ipc/overlay/rivenScanOcrJa";
import { parseRivenStatsJa } from "../../ipc/overlay/rivenScanTextJa";

const read = (text: string) => ({ text, stats: parseRivenStatsJa(text) });

describe("choosing between Japanese OCR scales", () => {
  it("takes the scale that read more values", () => {
    const empty = read("");
    const full = read("+3.1 貫通距離 +54.4% リロード速度");

    expect(bestJapaneseRead([empty, full])).toBe(full);
    expect(bestJapaneseRead([full, empty])).toBe(full);
  });

  it("prefers a value over a stat that only has its name", () => {
    const unread = read("+54.3% ズーム 対コーパスダメージ:x0.");
    const valued = read("+54.3% ズーム 対コーパスダメージ:x1.37");

    expect(bestJapaneseRead([unread, valued])).toBe(valued);
  });

  it("keeps the first scale on a tie and has nothing to pick from no reads", () => {
    const first = read("+10% ズーム");

    expect(bestJapaneseRead([first, read("+12% ズーム")])).toBe(first);
    expect(bestJapaneseRead([])).toBeNull();
  });
});
