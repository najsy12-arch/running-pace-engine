// Runs every synthetic scenario. Run with: node --test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cases } from './scenarios.mjs';
import { createStatusTracker } from './status.mjs';
import { createFollowEngine } from './follow.mjs';

const EPS = 1e-6;

for (const c of cases) {
  test(`[${c.engine}] ${c.name}`, () => {
    const engine = c.engine === 'status' ? createStatusTracker(c.settings) : createFollowEngine(c.settings);
    const got = [];
    let last = null;
    for (const raw of c.steps) {
      const { op, ...input } = raw;
      last = op === 'rebase' ? engine.rebase(input) : engine.step(input);
      for (const e of last.events) {
        assert.equal(e.t, input.t, 'event t must equal the step t');
        if (c.engine === 'follow') assert.ok(Math.abs(e.gapM - last.gapM) < EPS, 'event gapM must equal output gapM');
        got.push({ t: e.t, type: e.type });
      }
    }
    assert.deepEqual(got, c.expectEvents);
    for (const [k, v] of Object.entries(c.expectFinal)) {
      if (typeof v === 'number') {
        assert.ok(Math.abs(last[k] - v) < EPS, `final ${k}: expected ${v}, got ${last[k]}`);
      } else {
        assert.equal(last[k], v, `final ${k}`);
      }
    }
  });
}
