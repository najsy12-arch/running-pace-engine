// Synthetic test fixtures: no real runner data or location coordinates.
// Step sequences are generated from small profiles.
// Expectations (expectEvents, expectFinal) are HAND-WRITTEN from the rules in spec.md.
// They are not taken from the implementation output.
const cases = [];

/** Piecewise profile lookup: segs = [[fromT, value], ...] sorted by fromT. value may be a function of t. */
function at(segs, t) {
  let v = segs[0][1];
  for (const [from, val] of segs) if (t >= from) v = val;
  return typeof v === 'function' ? v(t) : v;
}
function range(a, b) {
  const out = [];
  for (let t = a; t <= b; t++) out.push(t);
  return out;
}

// ---------- follow: robot target, 400 s/km = 2.5 m/s, started at t=0 ----------
const ROBOT = { kind: 'robot', paceSecPerKm: 400, startedAtT: 0 };
const robotDist = (t) => 2.5 * t;

/** Steps where my distance = robot distance + wanted gap(t). */
function robotGapSteps(t0, t1, gapSegs) {
  return range(t0, t1).map((t) => ({ t, myDistanceM: robotDist(t) + at(gapSegs, t), paused: false, target: ROBOT }));
}
function followCase(name, settings, steps, expectEvents, expectFinal) {
  cases.push({ name, engine: 'follow', settings, steps, expectEvents, expectFinal });
}

// Gap flips between -21 and -19 every second. Never holds 3 s outside. No event.
followCase(
  'flicker at pack boundary from inside: no events',
  {},
  robotGapSteps(0, 60, [[0, 0], [10, (t) => (t % 2 === 0 ? -21 : -19)], [41, 0]]),
  [],
  { zone: 'in', gapM: 0, targetStale: false },
);

// Out at -25 from t=10 (held 3 s at t=13). Then flips between -21 and -16: never inside 15 m. One enter only.
followCase(
  'flicker while behind: no duplicate enter_behind',
  {},
  robotGapSteps(0, 50, [[0, 0], [10, -25], [20, (t) => (t % 2 === 0 ? -21 : -16)], [41, -10]]),
  [{ t: 13, type: 'enter_behind' }, { t: 44, type: 'back_in' }],
  { zone: 'in', gapM: -10, targetStale: false },
);

followCase(
  'fall behind then return',
  {},
  robotGapSteps(0, 40, [[0, 0], [10, -30], [30, 0]]),
  [{ t: 13, type: 'enter_behind' }, { t: 33, type: 'back_in' }],
  { zone: 'in', gapM: 0, targetStale: false },
);

followCase(
  'get ahead then return',
  {},
  robotGapSteps(0, 40, [[0, 0], [10, 30], [30, 5]]),
  [{ t: 13, type: 'enter_ahead' }, { t: 33, type: 'back_in' }],
  { zone: 'in', gapM: 5, targetStale: false },
);

// Behind at -30 from t=10. I pause t=20..39 (distance frozen at 17.5 m). Resume at t=40 at robot speed.
// Rule: no events while paused. Resume rebases to gap 0 and zone in, with no event.
{
  const frozen = robotDist(19) - 30; // 17.5
  const steps = [
    ...robotGapSteps(0, 19, [[0, 0], [10, -30]]),
    ...range(20, 39).map((t) => ({ t, myDistanceM: frozen, paused: true, target: ROBOT })),
    ...range(40, 50).map((t) => ({ t, myDistanceM: frozen + 2.5 * (t - 40), paused: false, target: ROBOT })),
  ];
  followCase('pause then resume rebases to gap 0', {}, steps, [{ t: 13, type: 'enter_behind' }], {
    zone: 'in',
    gapM: 0,
    targetStale: false,
  });
}

// Same, but the case ends while paused: zone is frozen at behind, gap keeps being reported.
// At t=30: my 17.5 m, robot 75 m, gap -57.5.
{
  const frozen = robotDist(19) - 30;
  const steps = [
    ...robotGapSteps(0, 19, [[0, 0], [10, -30]]),
    ...range(20, 30).map((t) => ({ t, myDistanceM: frozen, paused: true, target: ROBOT })),
  ];
  followCase('paused: zone frozen and no events', {}, steps, [{ t: 13, type: 'enter_behind' }], {
    zone: 'behind',
    gapM: -57.5,
    targetStale: false,
  });
}

// Robot started at t=0. I join at t=100 with 0 m (robot is at 250 m). rebase first, then run at robot speed.
// From t=120 I am 30 m short: enter_behind at t=123.
{
  const mine = (t) => 2.5 * (t - 100) + (t >= 120 ? -30 : 0);
  const steps = [
    { op: 'rebase', t: 100, myDistanceM: 0, paused: false, target: ROBOT },
    ...range(100, 130).map((t) => ({ t, myDistanceM: mine(t), paused: false, target: ROBOT })),
  ];
  followCase('late join rebase', {}, steps, [{ t: 123, type: 'enter_behind' }], {
    zone: 'behind',
    gapM: -30,
    targetStale: false,
  });
}

// lost: -30 at t=10 (enter 13), -250 at t=20 (lost 23), -190 at t=40 (still lost, needs > -180),
// -100 at t=50 (enter_behind 53), 0 at t=60 (back_in 63).
followCase(
  'lost then recover',
  {},
  robotGapSteps(0, 70, [[0, 0], [10, -30], [20, -250], [40, -190], [50, -100], [60, 0]]),
  [
    { t: 13, type: 'enter_behind' },
    { t: 23, type: 'lost' },
    { t: 53, type: 'enter_behind' },
    { t: 63, type: 'back_in' },
  ],
  { zone: 'in', gapM: 0, targetStale: false },
);

// Straight from in to lost: only one event.
followCase(
  'jump from in straight to lost',
  {},
  robotGapSteps(0, 20, [[0, 0], [10, -250]]),
  [{ t: 13, type: 'lost' }],
  { zone: 'lost', gapM: -250, targetStale: false },
);

// Reminders: behind from t=13 to the end (t=140).
const remindSteps = robotGapSteps(0, 140, [[0, 0], [10, -30]]);
followCase(
  'remind every 60 s (normal)',
  {},
  remindSteps,
  [{ t: 13, type: 'enter_behind' }, { t: 73, type: 'remind' }, { t: 133, type: 'remind' }],
  { zone: 'behind', gapM: -30, targetStale: false },
);
followCase(
  'remind every 30 s (detailed)',
  { level: 'detailed' },
  remindSteps,
  [
    { t: 13, type: 'enter_behind' },
    { t: 43, type: 'remind' },
    { t: 73, type: 'remind' },
    { t: 103, type: 'remind' },
    { t: 133, type: 'remind' },
  ],
  { zone: 'behind', gapM: -30, targetStale: false },
);
followCase('no remind (quiet)', { level: 'quiet' }, remindSteps, [{ t: 13, type: 'enter_behind' }], {
  zone: 'behind',
  gapM: -30,
  targetStale: false,
});

// ---------- follow: human target ----------
// Human runs 2.5 m/s. Fallback robot pace 500 s/km = 2 m/s. I run 2.5 m/s all the time.
// Data stops after t=29 (last: 72.5 m at t=29). Fresh until t=49 (age 20). Stale from t=50.
// Stale target = 72.5 + 2.5*20 + 2*(t-49). At t=79: 122.5 + 60 = 182.5. Me: 197.5. Gap +15 (inside 20).
function humanStaleSteps(t1) {
  return range(0, t1).map((t) => {
    const lastT = t <= 29 ? t : t <= 79 ? 29 : t;
    // After recovery (t>=80) the human turns out to be 40 m further than "2.5 * t".
    const lastDistanceM = t >= 80 ? 2.5 * t + 40 : 2.5 * lastT;
    return {
      t,
      myDistanceM: 2.5 * t,
      paused: false,
      target: { kind: 'human', lastDistanceM, lastSpeedMps: 2.5, lastT, paused: false, robotPaceSecPerKm: 500 },
    };
  });
}
followCase('human target goes stale: continue at robot pace', {}, humanStaleSteps(79), [], {
  zone: 'in',
  gapM: 15,
  targetStale: true,
});
// Recovery at t=80: real data wins at once. Gap = -40. enter_behind at t=83.
followCase('human target stale then recovers', {}, humanStaleSteps(90), [{ t: 83, type: 'enter_behind' }], {
  zone: 'behind',
  gapM: -40,
  targetStale: false,
});

// Human pacemaker pauses at t=30 (75 m) until t=59 and keeps sending data.
// Target continues from 75 m at 2 m/s. I run 2 m/s during that time: gap 0.
// Human resumes at t=60 from 75 m at 2.5 m/s. Pause time must not count: the target keeps going from 135 m.
// I run 2.5 m/s from 135 m: gap stays 0. No events.
{
  const steps = range(0, 80).map((t) => {
    const hPaused = t >= 30 && t <= 59;
    const hDist = t < 30 ? 2.5 * t : t <= 59 ? 75 : 75 + 2.5 * (t - 60);
    const mine = t < 30 ? 2.5 * t : t <= 60 ? 75 + 2 * (t - 30) : 135 + 2.5 * (t - 60);
    return {
      t,
      myDistanceM: mine,
      paused: false,
      target: {
        kind: 'human',
        lastDistanceM: hDist,
        lastSpeedMps: hPaused ? 0 : 2.5,
        lastT: t,
        paused: hPaused,
        robotPaceSecPerKm: 500,
      },
    };
  });
  followCase('human pacemaker pauses then resumes', {}, steps, [], { zone: 'in', gapM: 0, targetStale: false });

  // Same pause, but I stop too (stay at 75 m). At t=50 the target is at 75 + 2*20 = 115. Gap -40.
  // Crossed -20 at t=41 (gap -22). enter_behind at t=44.
  const steps2 = steps.slice(0, 51).map((st) => (st.t >= 30 ? { ...st, myDistanceM: 75 } : st));
  followCase('human pacemaker pauses and I stop: I fall behind the virtual pacer', {}, steps2, [
    { t: 44, type: 'enter_behind' },
  ], { zone: 'behind', gapM: -40, targetStale: false });
}

// ---------- status ----------
const RUN = { cadenceSpm: 170, speedMps: 3.0 };
const WALK = { cadenceSpm: 110, speedMps: 1.4 };
const STAND = { cadenceSpm: 0, speedMps: 0 };
function statusSteps(t0, t1, segs) {
  return range(t0, t1).map((t) => ({ t, ...at(segs, t) }));
}
function statusCase(name, settings, steps, expectEvents, expectFinal) {
  cases.push({ name, engine: 'status', settings, steps, expectEvents, expectFinal });
}

// Start status is stopped. A new class first seen at T changes the status at T+5.
statusCase(
  'run -> walk -> run',
  {},
  statusSteps(0, 89, [[0, RUN], [30, WALK], [60, RUN]]),
  [
    { t: 5, type: 'started_running' },
    { t: 35, type: 'started_walking' },
    { t: 65, type: 'started_running' },
  ],
  { status: 'running', paused: false },
);

// Walking. GPS speed spikes to 2.5 m/s for 3 s (t=20..22) and 4 s (t=30..33), drops to 0 for 10 s (t=40..49).
// No spike holds 5 s. Cadence 110 keeps the class at walking when speed is 0.
statusCase(
  'GPS jitter while walking must not change status',
  {},
  statusSteps(0, 60, [
    [0, WALK],
    [20, { cadenceSpm: 110, speedMps: 2.5 }],
    [23, WALK],
    [30, { cadenceSpm: 110, speedMps: 2.5 }],
    [34, WALK],
    [40, { cadenceSpm: 110, speedMps: 0 }],
    [50, WALK],
  ]),
  [{ t: 5, type: 'started_walking' }],
  { status: 'walking', paused: false },
);

// Running in a tunnel: GPS speed 0 for 16 s, cadence still 170. Running by cadence.
statusCase(
  'GPS dropout while running must not change status',
  {},
  statusSteps(0, 50, [[0, RUN], [20, { cadenceSpm: 170, speedMps: 0 }], [36, RUN]]),
  [{ t: 5, type: 'started_running' }],
  { status: 'running', paused: false },
);

// Stand still from t=20: stopped at 25 and auto_paused at 25 (status event first).
// Run again from t=40: auto_resumed at 43 (3 s), started_running at 45 (5 s).
const pauseSteps = statusSteps(0, 59, [[0, RUN], [20, STAND], [40, RUN]]);
statusCase(
  'auto-pause and auto-resume',
  {},
  pauseSteps,
  [
    { t: 5, type: 'started_running' },
    { t: 25, type: 'stopped' },
    { t: 25, type: 'auto_paused' },
    { t: 43, type: 'auto_resumed' },
    { t: 45, type: 'started_running' },
  ],
  { status: 'running', paused: false },
);
statusCase('still paused while standing', {}, pauseSteps.slice(0, 40), [
  { t: 5, type: 'started_running' },
  { t: 25, type: 'stopped' },
  { t: 25, type: 'auto_paused' },
], { status: 'stopped', paused: true });
statusCase(
  'autoPause off: status changes only',
  { autoPause: false },
  pauseSteps,
  [
    { t: 5, type: 'started_running' },
    { t: 25, type: 'stopped' },
    { t: 45, type: 'started_running' },
  ],
  { status: 'running', paused: false },
);

// 4 samples without steps (t=20..23). Not 5 s. No pause, no stop.
statusCase(
  'short stop does not pause',
  {},
  statusSteps(0, 40, [[0, RUN], [20, STAND], [24, RUN]]),
  [{ t: 5, type: 'started_running' }],
  { status: 'running', paused: false },
);

// Shuffle: cadence 45 and speed 0.8 fits no class. Status stays. Cadence >= 30, so no pause.
statusCase(
  'unclear sample (cadence 45) keeps the current status',
  {},
  statusSteps(0, 40, [[0, WALK], [20, { cadenceSpm: 45, speedMps: 0.8 }]]),
  [{ t: 5, type: 'started_walking' }],
  { status: 'walking', paused: false },
);

export { cases };
