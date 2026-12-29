export const CAMPAIGN_LEVELS = Object.freeze([
  Object.freeze({
    id: 1,
    name: 'Rajiv Chowk Warmup',
    station: 'Rajiv Chowk',
    theme: 'rajiv',
    objective: Object.freeze({ type: 'distance', target: 350, label: 'Reach 350 m' }),
    run: Object.freeze({
      speedStart: 12.5, speedMax: 17.5, speedAccel: 0.1,
      easyOnlyUntil: 24, mediumRampEnd: 36, hardRampStart: 60, hardRampEnd: 90, hardShare: 0.35,
      spawnLead: 4.6, firstPatternAt: 1.8,
      enableNewObstacles: false,
      powerupsEnabled: true,
    }),
  }),
  Object.freeze({
    id: 2,
    name: 'Kashmere Gate Collect',
    station: 'Kashmere Gate',
    theme: 'kashmere',
    objective: Object.freeze({ type: 'tokens', target: 12, label: 'Collect 12 tokens' }),
    run: Object.freeze({
      speedStart: 13, speedMax: 19.5, speedAccel: 0.12,
      easyOnlyUntil: 20, mediumRampEnd: 32, hardRampStart: 48, hardRampEnd: 75, hardShare: 0.5,
      spawnLead: 4.6, firstPatternAt: 1.7,
      enableNewObstacles: true,
      powerupsEnabled: true,
    }),
  }),
  Object.freeze({
    id: 3,
    name: 'Hauz Khas Hustle',
    station: 'Hauz Khas',
    theme: 'hauz',
    objective: Object.freeze({ type: 'score', target: 500, label: 'Score 500 points' }),
    run: Object.freeze({
      speedStart: 13.5, speedMax: 21.5, speedAccel: 0.14,
      easyOnlyUntil: 16, mediumRampEnd: 28, hardRampStart: 40, hardRampEnd: 64, hardShare: 0.65,
      spawnLead: 4.7, firstPatternAt: 1.62,
      enableNewObstacles: true,
      powerupsEnabled: true,
    }),
  }),
  Object.freeze({
    id: 4,
    name: 'Central Secretariat Sprint',
    station: 'Central Secretariat',
    theme: 'central',
    objective: Object.freeze({ type: 'survive', target: 55, label: 'Survive 55 seconds' }),
    run: Object.freeze({
      speedStart: 14.5, speedMax: 23, speedAccel: 0.16,
      easyOnlyUntil: 12, mediumRampEnd: 24, hardRampStart: 34, hardRampEnd: 56, hardShare: 0.75,
      spawnLead: 4.8, firstPatternAt: 1.5,
      enableNewObstacles: true,
      powerupsEnabled: true,
    }),
  }),
  Object.freeze({
    id: 5,
    name: 'New Delhi Express',
    station: 'New Delhi',
    theme: 'newdelhi',
    objective: Object.freeze({ type: 'distance', target: 900, label: 'Reach 900 m' }),
    run: Object.freeze({
      speedStart: 15.5, speedMax: 25.5, speedAccel: 0.18,
      easyOnlyUntil: 10, mediumRampEnd: 20, hardRampStart: 30, hardRampEnd: 50, hardShare: 0.85,
      spawnLead: 4.9, firstPatternAt: 1.4,
      enableNewObstacles: true,
      powerupsEnabled: true,
    }),
  }),
]);

export function getLevelById(id) {
  return CAMPAIGN_LEVELS.find((level) => level.id === id) || null;
}

export function objectiveProgress(run, objective) {
  if (!objective) return 0;
  if (objective.type === 'distance') return Math.floor(run.distance);
  if (objective.type === 'tokens') return run.tokensCollected;
  if (objective.type === 'score') return run.score;
  if (objective.type === 'survive') return Math.floor(run.elapsed);
  return 0;
}

export function objectiveMet(run, objective) {
  if (!objective) return false;
  return objectiveProgress(run, objective) >= objective.target;
}

export function objectiveText(objective) {
  if (!objective) return '';
  return objective.label;
}
