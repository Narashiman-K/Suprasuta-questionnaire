import assert from 'node:assert/strict';
import { test } from 'node:test';
import { triangles } from '../web/src/drawings.ts';

test('Sri Yantra: nine triangles, and every crossing of three lines is exact', () => {
  assert.equal(triangles.length, 9); assert.equal(triangles.filter((t) => t.apex < t.y).length, 5); assert.equal(triangles.filter((t) => t.apex > t.y).length, 4);
  const X = (i: number, k: number) => { const t = triangles[i - 1]; return (t.w * (triangles[k - 1].y - t.apex)) / (t.y - t.apex); }, end = (k: number) => triangles[k - 1].w;
  const pairs = [[X(1, 2), X(7, 2)], [X(1, 3), X(8, 3)], [X(2, 3), X(7, 3)], [X(6, 4), X(1, 4)], [end(4), X(8, 4)], [end(5), X(6, 5)], [X(1, 5), X(9, 5)], [end(6), X(2, 6)], [X(4, 6), X(9, 6)], [X(2, 7), X(9, 7)], [X(3, 7), X(8, 7)], [X(3, 8), X(9, 8)]];
  for (const [a, b] of pairs) assert.ok(Math.abs(a - b) < 1e-6, `${a} and ${b}`); // twelve on each side: the 24 marmas
  for (const k of [3, 7]) assert.ok(Math.abs(Math.hypot(end(k), triangles[k - 1].y) - 1) < 1e-6, 'the two largest triangles touch the circle');
});
