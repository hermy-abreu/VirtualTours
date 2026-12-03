import assert from 'node:assert/strict';
import test from 'node:test';
import { adjacentVideoPoint, generateVideoPoints, normalizeVideoPoints } from '../src/video-points.js';

test('genera puntos en orden y conserva un límite para vídeos largos', () => {
  assert.deepEqual(generateVideoPoints(23), [0, 10, 20]);
  assert.deepEqual(generateVideoPoints(0), []);
  assert(generateVideoPoints(36000).length <= 200);
  assert.deepEqual(normalizeVideoPoints([12.006, 0, 12.01, -1, NaN, '2']), [0, 12.01]);
});

test('avanza y retrocede sin volver al punto actual', () => {
  const points = [0, 10, 20];
  assert.equal(adjacentVideoPoint(points, 9.99, 1), 20);
  assert.equal(adjacentVideoPoint(points, 10.01, -1), 0);
  assert.equal(adjacentVideoPoint(points, 20, 1), undefined);
});
