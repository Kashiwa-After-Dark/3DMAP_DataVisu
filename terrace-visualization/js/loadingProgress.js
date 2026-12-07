/** ファイル概要: テラス起動時の各工程の配分と全体の進捗を計算する。 */
export const LOAD_WEIGHTS = Object.freeze({
  startup: 4, download: 23, decode: 17, layers: 13, records: 18, details: 20, draw: 5,
});

export function createLoadingProgress(weights = LOAD_WEIGHTS) {
  const stages = new Map(Object.keys(weights).map((stage) => [stage, 0]));
  return (stage, fraction) => {
    const progress = Math.max(stages.get(stage), Math.min(1, Math.max(0, fraction)));
    stages.set(stage, progress);
    const overall = [...stages].reduce((sum, [key, value]) => sum + value * weights[key], 0);
    return { percent: Math.floor(progress * 100 + 1e-8), overall: Math.floor(overall + 1e-8) };
  };
}
