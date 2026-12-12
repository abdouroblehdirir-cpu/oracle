import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

const source = await readFile(new URL('../js/models.js', import.meta.url), 'utf8');
const context = vm.createContext({});
vm.runInContext(source, context);

const result = JSON.parse(vm.runInContext(`JSON.stringify((() => {
  const standings = [
    {id:'home', gp:24, gf:43, ga:21, pts:54},
    {id:'away', gp:24, gf:31, ga:29, pts:38},
    {id:'other', gp:24, gf:27, ga:33, pts:28}
  ];
  const match = {
    home:{id:'home', name:'Home FC', form:'WWDLW'},
    away:{id:'away', name:'Away FC', form:'DLWWD'},
    kickoff:'2026-12-20T15:00:00Z'
  };
  const prediction = predictMatch(match, standings, null);
  return {
    prediction,
    marketProbabilities: buildMarkets(prediction, match).map(market => market.p),
    missingTeam: predictMatch({...match, away:{id:'missing', name:'Missing FC'}}, standings, null)
  };
})())`, context));

const { prediction } = result;
assert.ok(prediction, 'valid standings should produce a forecast');
assert.equal(prediction.modelCount, 1100);
assert.equal(prediction.models.length, 1100);
assert.equal(Object.keys(prediction.paradigms).length, 10);
assert.equal(result.missingTeam, null, 'missing teams must not receive estimates');

const familyCounts = Object.groupBy(prediction.models, model => model.family);
assert.deepEqual(
  Object.fromEntries(Object.entries(familyCounts).map(([family, models]) => [family, models.length])),
  {POI:220, DC:180, ELO:120, NB:140, FORM:180, BAY:160, BVP:30, SKM:20, NRM:20, DBT:30}
);

const matrix = prediction.matrix;
assert.equal(matrix.length, 10);
assert.ok(matrix.every(row => row.length === 10 && row.every(Number.isFinite)));
const matrixTotal = matrix.flat().reduce((sum, probability) => sum + probability, 0);
assert.ok(Math.abs(matrixTotal - 1) < 1e-10, 'score matrix must sum to one');

const probabilities = {...prediction.x12, ...prediction.totals};
for (const [label, probability] of Object.entries(probabilities)) {
  if (typeof probability !== 'number') continue;
  assert.ok(Number.isFinite(probability) && probability >= 0 && probability <= 1, `${label} must be a probability`);
}
assert.ok(Math.abs(prediction.x12.h + prediction.x12.d + prediction.x12.a - 1) < 1e-10);
for (const [over, under] of [['o05','u05'],['o15','u15'],['o25','u25'],['o35','u35'],['o45','u45']]) {
  assert.ok(Math.abs(prediction.totals[over] + prediction.totals[under] - 1) < 1e-10, `${over}/${under} must be complements`);
}
assert.ok(result.marketProbabilities.length > 0);
assert.ok(result.marketProbabilities.every(probability => Number.isFinite(probability) && probability >= 0 && probability <= 1));

console.log('PASS Prediction engine: 1,100 settings, 10 families, valid score matrix and market probabilities');
