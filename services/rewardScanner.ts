import fs from "node:fs";
import { withScope } from "./logger";
import { createEraOcr, createRewardOcrRunner } from "./rewardScannerOcr";
import { recognizeRewardStripOnnx, rewardOcrOnnxAvailable } from "./rewardOcrOnnx";
import { SCANNER_TUNING } from "./rewardScannerSupport";
import { detectRelicSelectionEra as detectRelicSelectionEraWithOcr } from "./rewardScannerEra";
import {
  resetFrameDedup,
  runRewardScanPipeline,
  type PreCaptureResult,
  type RewardScanSettings,
} from "./rewardScannerPipeline";
import type { SortedItem } from "./rewardScannerMatch";
import { getGameLocale } from "./gameLocale";
import { localizedNameFields } from "./itemDatabase";
import { fallbackJaRewardNames, toJaRewardEntry, type JaRewardEntry } from "./rewardScanTextJa";
import type { RewardReader } from "./rewardScannerSlotScan";
import { REFERENCE_WARFRAME_UI_SCALE } from "../config/runtime/overlaySettings";

export { captureSourceMeta } from "./screenCapture";
export { resetFrameDedup };

const log = withScope("rewardScanner");

const REWARD_SCAN_SETTINGS: RewardScanSettings = Object.freeze({
  cropPreset: "balanced",
  ocrPasses: 2,
  matchThreshold: 0.74,
  ocrTimeoutMs: 15_000,
});

const { runOCR, runOCRBuffer, runOCRStructuredBuffer } = createRewardOcrRunner({
  log,
  getRequestedEngine: () => "windows",
  ocrScriptPath: SCANNER_TUNING.paths.ocrScript,
  engineWindows: "windows",
});

let relicItems: SortedItem[] = [];
let sortedItems: SortedItem[] = [];

let japaneseRewards: JaRewardEntry<SortedItem>[] | null = null;

export function setRelicItems(items: SortedItem[]): void {
  relicItems = Array.isArray(items) ? items : [];
  sortedItems = [...relicItems].sort((a, b) => b.name.length - a.name.length);
  japaneseRewards = null;
  log.info(`[RewardScanner] Item list updated: ${relicItems.length} items`);
}

/**
 * The rewards under the names a Japanese client shows, or undefined while the game is not
 * Japanese. A reward the name table lacks (a Prime newer than it) is named from its English.
 */
function getJapaneseRewards(): JaRewardEntry<SortedItem>[] | undefined {
  if (getGameLocale() !== "ja") return undefined;
  if (japaneseRewards) return japaneseRewards;

  let localizedCount = 0;
  const entries = relicItems.flatMap((item) => {
    const uniqueName = typeof item.uniqueName === "string" ? item.uniqueName : null;
    const localized = localizedNameFields(uniqueName, item.name).displayName;
    if (localized) localizedCount++;
    const names = localized ? [localized] : fallbackJaRewardNames(item.name);
    return names.map((jaName) => toJaRewardEntry(item, jaName, item.name));
  });
  // Nothing localized means the item database was not ready yet; build again next scan.
  if (localizedCount > 0) {
    japaneseRewards = entries;
    log.info(
      `[RewardScanner] Japanese reward names: ${entries.length} (${localizedCount} localized)`,
    );
  }
  return entries;
}

const eraOcr = createEraOcr({
  runOCR,
  runOCRBuffer,
  recognizeStrip: recognizeRewardStripOnnx,
  stripAvailable: rewardOcrOnnxAvailable,
  readFile: (imagePath) => fs.readFileSync(imagePath),
});

export function detectRelicSelectionEra(
  options: { timeoutMs?: number; preferredDisplayId?: string | null; labelOnly?: boolean } = {},
): ReturnType<typeof detectRelicSelectionEraWithOcr> {
  return detectRelicSelectionEraWithOcr(options, eraOcr, REWARD_SCAN_SETTINGS);
}

export async function scanRewardsDetailed(
  preCapture?: PreCaptureResult | null,
  scanOptions?: { reader?: RewardReader; warframeUiScale?: number },
): Promise<{
  items: SortedItem[];
  meta: Record<string, unknown>;
} | null> {
  if (sortedItems.length === 0) {
    log.warn("[RewardScanner] No relic items loaded - call setRelicItems() first");
    return null;
  }

  return runRewardScanPipeline({
    preCapture,
    sortedItems,
    settings: {
      ...REWARD_SCAN_SETTINGS,
      warframeUiScale: scanOptions?.warframeUiScale ?? REFERENCE_WARFRAME_UI_SCALE,
    },
    runOCRStructuredBuffer,
    // Windows OCR does not exist off-Windows; pin the cross-platform onnx reader.
    reader: process.platform === "win32" ? scanOptions?.reader : "onnx",
    japaneseRewards: process.platform === "win32" ? getJapaneseRewards() : undefined,
  });
}
