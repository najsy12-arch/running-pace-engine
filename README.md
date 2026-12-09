# Running Pace Engine

Two deterministic, dependency-free JavaScript modules for running apps: classify samples as running, walking, or stopped; track a runner's gap from a human or virtual pacer. The engine does not acquire GPS, use system time, store activity records, or call a backend.

```js
import { createStatusTracker, createFollowEngine } from './index.mjs';

const activity = createStatusTracker({ autoPause: true });
activity.step({ t: 0, cadenceSpm: 168, speedMps: 2.9 });
const status = activity.step({ t: 5, cadenceSpm: 168, speedMps: 2.9 });
// { status: 'running', paused: false, events: [{ type: 'started_running', t: 5 }] }

const pacer = createFollowEngine({ level: 'quiet' });
const target = { kind: 'robot', paceSecPerKm: 400, startedAtT: 0 };
const gap = pacer.step({ t: 60, myDistanceM: 140, paused: false, target });
// gap.gapM === -10: you are 10 m behind a 6:40/km virtual pacer.
```

Pass samples in nondecreasing order, using seconds from a common origin and finite values in the units shown. Use a positive, nonzero pace in seconds per kilometer. Create one tracker per activity and one follow engine per pacer. The optional automatic pause is cadence-based, so disable it when a trusted cadence signal is unavailable. See [the specification](spec.md) for settings and event types.

## Tests

Run `npm test` or `node --test` in the repository root with Node.js 18+. No installation required. The suite covers GPS speed glitches, auto-pause, stale pacer data, and rejoining using 24 synthetic scenarios.

## 한국어

케이던스와 속도를 받아 달리기·걷기·정지를 판정하고, 가상 또는 사람 페이스메이커와의 거리 차이를 계산합니다. 실제 위치·운동 기록을 수집하지 않으며 앱 화면이나 서버 없이 동작합니다. 자세한 규칙은 [명세](spec.md)에서 볼 수 있어요.

Published source preview. No reuse license has been selected.
