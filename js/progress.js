export const PROGRESS_KEY = 'metroDash.campaign.v1';

function defaultProgress() {
  return { version: 1, unlocked: 1, completed: [], bestScores: {} };
}

function normalizeProgress(raw) {
  const base = defaultProgress();
  if (!raw || typeof raw !== 'object') return base;
  const unlocked = Number(raw.unlocked);
  base.unlocked = (Number.isInteger(unlocked) && unlocked >= 1 && unlocked <= 5) ? unlocked : 1;

  if (Array.isArray(raw.completed)) {
    for (const v of raw.completed) {
      const n = Number(v);
      if (Number.isInteger(n) && n >= 1 && n <= 5 && !base.completed.includes(n)) base.completed.push(n);
    }
    base.completed.sort((a, b) => a - b);
  }

  const bs = raw.bestScores && typeof raw.bestScores === 'object' ? raw.bestScores : {};
  for (const key of Object.keys(bs)) {
    const id = Number(key);
    const score = Number(bs[key]);
    if (Number.isInteger(id) && id >= 1 && id <= 5 && Number.isFinite(score) && score > 0) {
      base.bestScores[String(id)] = Math.floor(score);
    }
  }

  // Completed levels imply unlock of next level (at least).
  for (const id of base.completed) {
    if (id >= base.unlocked && id < 5) base.unlocked = Math.max(base.unlocked, id + 1);
  }
  if (base.unlocked > 5) base.unlocked = 5;
  return base;
}

export function loadProgress(storage = globalThis.localStorage) {
  try {
    const raw = storage.getItem(PROGRESS_KEY);
    if (!raw) return defaultProgress();
    return normalizeProgress(JSON.parse(raw));
  } catch {
    return defaultProgress();
  }
}

export function saveProgress(progress, storage = globalThis.localStorage) {
  try {
    storage.setItem(PROGRESS_KEY, JSON.stringify(normalizeProgress(progress)));
    return true;
  } catch {
    return false;
  }
}

export function isLevelUnlocked(progress, levelId) {
  return Number(levelId) <= (progress?.unlocked || 1);
}

export function isLevelCompleted(progress, levelId) {
  return Array.isArray(progress?.completed) && progress.completed.includes(Number(levelId));
}

export function bestScoreForLevel(progress, levelId) {
  const v = progress?.bestScores?.[String(levelId)];
  return Number.isFinite(v) && v > 0 ? Math.floor(v) : 0;
}

export function recordLevelBest(progress, levelId, score = 0) {
  const next = normalizeProgress(progress);
  const id = Math.min(5, Math.max(1, Number(levelId) || 1));
  const prev = bestScoreForLevel(next, id);
  const s = Math.floor(Number(score) || 0);
  if (s > prev) next.bestScores[String(id)] = s;
  return normalizeProgress(next);
}

export function markLevelComplete(progress, levelId, score = 0) {
  const next = normalizeProgress(progress);
  const id = Math.min(5, Math.max(1, Number(levelId) || 1));
  if (!next.completed.includes(id)) next.completed.push(id);
  next.completed.sort((a, b) => a - b);
  if (id < 5) next.unlocked = Math.max(next.unlocked, id + 1);
  const prev = bestScoreForLevel(next, id);
  const s = Math.floor(Number(score) || 0);
  if (s > prev) next.bestScores[String(id)] = s;
  return normalizeProgress(next);
}

export function resetProgress(storage = globalThis.localStorage) {
  const fresh = defaultProgress();
  try {
    storage.removeItem(PROGRESS_KEY);
  } catch {
    // ignore
  }
  return fresh;
}
