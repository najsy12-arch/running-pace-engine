# Running Pace Engine 명세

이 폴더에는 두 개의 순수 모듈이 있습니다.

- `status.mjs`: 달리기 / 걷기 / 멈춤 판정과 자동 일시정지.
- `follow.mjs`: 페이스메이커 따라가기 엔진.

두 모듈 모두 시계를 읽지 않습니다. 시간은 입력의 `t`(초)로만 들어옵니다. 같은 입력을 넣으면 항상 같은 결과가 나옵니다. 외부 의존성은 없습니다.

`scenarios.mjs`는 재현 가능한 합성 시나리오를 제공합니다. 실제 운동 기록은 필요하지 않습니다.

## 공통 규칙: "N초 유지"의 뜻

조건이 처음 참이 된 샘플의 시각을 `T0`라고 합니다. 그 뒤 모든 샘플에서 조건이 계속 참이고, `t - T0 >= N`이 되는 첫 샘플에서 변화가 일어납니다.

예: 유지 시간이 3초이고 `t=10`에 처음 벗어났다면 `t=13`에 바뀝니다. 중간에 한 번이라도 조건이 깨지면 처음부터 다시 셉니다.

샘플 개수가 아니라 `t`의 차이로 셉니다. 그래서 샘플이 하나 빠져도 결과가 흔들리지 않습니다.

## 1. status.mjs

### 사용법

```js
import { createStatusTracker } from './status.mjs';
const tracker = createStatusTracker({ autoPause: true });
const out = tracker.step({ t: 12, cadenceSpm: 168, speedMps: 2.9 });
```

### 입력

`step(sample)`을 1초에 한 번 호출합니다.

| 필드 | 뜻 |
|---|---|
| `t` | 시각(초) |
| `cadenceSpm` | 케이던스(분당 걸음 수) |
| `speedMps` | 속도(m/s) |

### 출력

| 필드 | 뜻 |
|---|---|
| `status` | `'running'`, `'walking'`, `'stopped'` 중 하나 |
| `paused` | 자동 일시정지 중이면 `true` |
| `events` | 이번 샘플에서 생긴 이벤트 목록. 각 항목은 `{ type, t }` |

### 설정과 기본값

| 설정 | 기본값 | 뜻 |
|---|---|---|
| `runCadenceSpm` | 150 | 케이던스가 이 값 이상이면 달리기 |
| `runSpeedMps` | 2.0 | 속도가 이 값 이상이면 달리기 |
| `walkCadenceSpm` | 60 | 케이던스가 이 값 이상이고 달리기가 아니면 걷기 |
| `stopCadenceSpm` | 30 | 멈춤은 케이던스가 이 값 미만이어야 함 |
| `stopSpeedMps` | 0.5 | 멈춤은 속도가 이 값 미만이어야 함 |
| `holdSec` | 5 | 새 상태가 유지되어야 하는 시간 |
| `autoPause` | true | 자동 일시정지 사용 여부 |
| `pauseCadenceSpm` | 30 | 케이던스가 이 값 미만이면 "걸음 없음" |
| `pauseSec` | 5 | 걸음 없음이 이 시간 이어지면 일시정지 |
| `resumeCadenceSpm` | 60 | 케이던스가 이 값 이상이면 "걸음 돌아옴" |
| `resumeSec` | 3 | 걸음 돌아옴이 이 시간 이어지면 재개 |

### 샘플 하나의 분류

위에서부터 차례로 확인합니다.

1. 케이던스 >= 150 또는 속도 >= 2.0 이면 달리기.
2. 아니고 케이던스 >= 60 이면 걷기. (이때 속도는 이미 2.0 미만입니다.)
3. 아니고 케이던스 < 30 이고 속도 < 0.5 이면 멈춤.
4. 그 밖은 "불분명"입니다. 예: 케이던스 45. 불분명한 샘플은 현재 상태를 유지시키고, 유지 시간 세기를 처음으로 되돌립니다.

### 상태 변경(히스테리시스)

- 시작 상태는 `stopped`입니다.
- 분류 결과가 현재 상태와 다르면 후보가 됩니다.
- 같은 후보가 5초 유지되면 상태가 바뀌고 이벤트가 나옵니다.
- 후보가 바뀌거나, 현재 상태와 같은 샘플이나 불분명한 샘플이 오면 다시 셉니다.
- 그래서 GPS 속도가 몇 초 튀어도 상태가 바뀌지 않습니다.

### 자동 일시정지

`autoPause`가 `true`일 때만 동작합니다. 상태 판정과는 따로 셉니다.

- 일시정지가 아닐 때: 케이던스 < 30 이 5초 유지되면 `paused = true`, 이벤트 `auto_paused`.
- 일시정지 중일 때: 케이던스 >= 60 이 3초 유지되면 `paused = false`, 이벤트 `auto_resumed`.
- 속도는 보지 않습니다. 케이던스만 봅니다.

### 이벤트 목록

| type | 언제 |
|---|---|
| `started_running` | 상태가 달리기로 바뀜 |
| `started_walking` | 상태가 걷기로 바뀜 |
| `stopped` | 상태가 멈춤으로 바뀜 |
| `auto_paused` | 자동 일시정지 시작 |
| `auto_resumed` | 자동 일시정지 해제 |

같은 샘플에서 두 이벤트가 함께 나오면 상태 이벤트가 먼저, 일시정지 이벤트가 나중입니다.

## 2. follow.mjs

### 사용법

```js
import { createFollowEngine } from './follow.mjs';
const engine = createFollowEngine({ level: 'normal' });
engine.rebase(input);          // 늦게 합류했을 때 한 번
const out = engine.step(input); // 1초에 한 번
```

### 입력

| 필드 | 뜻 |
|---|---|
| `t` | 시각(초) |
| `myDistanceM` | 내가 달린 거리(m) |
| `paused` | 내가 일시정지 중이면 `true` |
| `target` | 따라갈 대상. 아래 두 종류 중 하나 |

로봇 대상: `{ kind: 'robot', paceSecPerKm, startedAtT }`

사람 대상: `{ kind: 'human', lastDistanceM, lastSpeedMps, lastT, paused, robotPaceSecPerKm }`

### 출력

| 필드 | 뜻 |
|---|---|
| `gapM` | 간격(m). 양수면 내가 앞, 음수면 내가 뒤 |
| `zone` | `'in'`, `'behind'`, `'ahead'`, `'lost'` 중 하나 |
| `events` | 이번 호출에서 생긴 이벤트 목록. 각 항목은 `{ type, t, gapM }` |
| `targetStale` | 사람 대상의 데이터가 오래되었으면 `true` |

### 설정과 기본값

| 설정 | 기본값 | 뜻 |
|---|---|---|
| `packOutM` | 20 | 간격의 절댓값이 이 값보다 크면 무리에서 벗어남 |
| `packInM` | 15 | 간격의 절댓값이 이 값보다 작으면 무리로 돌아옴 |
| `holdSec` | 3 | 경계를 넘은 상태가 유지되어야 하는 시간 |
| `lostM` | 200 | 간격이 -200 보다 작으면 놓침 |
| `lostRecoverM` | 180 | 간격이 -180 보다 크면 놓침에서 벗어남 |
| `staleSec` | 20 | 사람 데이터가 이 시간보다 오래되면 오래된 것으로 봄 |
| `level` | `'normal'` | `'quiet'`, `'normal'`, `'detailed'` |
| `remindSec` | null | 다시 알림 주기. null이면 60초, `detailed`는 30초. `quiet`는 알림 없음 |

### 대상 거리 계산

로봇: `(t - startedAtT) * 1000 / paceSecPerKm`

사람(정상): `lastDistanceM + lastSpeedMps * (t - lastT)`

사람(오래됨): `t - lastT > 20` 이면 오래된 것입니다. 20초 지점까지는 사람의 마지막 속도로 예측하고, 그 뒤는 로봇 페이스로 이어 갑니다.

`lastDistanceM + lastSpeedMps * 20 + (t - lastT - 20) * 1000 / robotPaceSecPerKm`

이때 `targetStale`은 `true`입니다. 새 데이터가 오면 바로 실제 값을 따릅니다. 그래서 간격이 한 번에 달라질 수 있습니다.

사람(일시정지): `target.paused`가 `true`가 된 첫 호출에서 그때의 예측 거리를 기준점으로 잡습니다. 일시정지 동안 대상 거리는 `기준 거리 + (t - 기준 시각) * 로봇 속도`입니다. 페이스메이커가 멈춰도 가상의 페이서가 계속 달립니다. 페이스메이커가 다시 달리면 대상 거리는 끊기지 않고 이어집니다. 즉 가상 페이서가 가 있던 자리에서 사람의 실제 속도로 계속 갑니다. 엔진은 이를 위해 내부 보정값(`shift`)을 사람 대상 거리에 더합니다. 일시정지만으로는 `targetStale`이 `true`가 되지 않습니다.

### 간격과 rebase

`gapM = (myDistanceM + offset) - 대상 거리`

- `offset`의 시작값은 0입니다.
- `rebase(input)`은 간격이 0이 되도록 `offset`을 다시 잡습니다. 구역은 `in`으로 돌아가고 유지 시간 세기도 지웁니다. 이벤트는 내지 않습니다. 반환값은 `step`과 같은 모양입니다.
- 늦게 합류할 때 앱이 `rebase`를 한 번 부릅니다.

### 내가 일시정지했을 때

- `input.paused`가 `true`인 동안에는 이벤트가 없습니다. 구역도 그대로 둡니다. `gapM`은 계속 계산해서 돌려줍니다.
- `paused`가 `true`에서 `false`로 바뀐 첫 호출에서 자동으로 rebase 합니다. 그 호출의 결과는 `gapM = 0`, `zone = 'in'`, 이벤트 없음입니다.

### 구역 규칙

현재 구역에서 "가고 싶은 구역"을 정합니다. 가고 싶은 구역이 현재와 다르고 3초 유지되면 구역이 바뀌고 이벤트가 나옵니다.

| 현재 구역 | 조건 | 가고 싶은 구역 |
|---|---|---|
| `in` | 간격 < -200 | `lost` |
| `in` | 간격 > 20 | `ahead` |
| `in` | 간격 < -20 | `behind` |
| `behind`, `ahead` | 간격 < -200 | `lost` |
| `behind`, `ahead` | 간격의 절댓값 < 15 | `in` |
| `behind`, `ahead` | 간격 > 20 | `ahead` |
| `behind`, `ahead` | 간격 < -20 | `behind` |
| `lost` | 간격 > -180 | `behind` |

표에 없는 경우는 현재 구역을 유지합니다. 위 줄이 먼저입니다.

- 벗어나는 기준(20 m)과 돌아오는 기준(15 m)이 달라서 경계에서 깜빡이지 않습니다.
- `lost`에서는 항상 `behind`로 먼저 나옵니다. 그 뒤에 보통 규칙이 이어집니다.
- `in`에서 간격이 갑자기 -200 아래로 가면 `enter_behind` 없이 `lost`만 나옵니다.

### 이벤트 목록

| type | 언제 |
|---|---|
| `enter_behind` | 구역이 `behind`로 바뀜 (`lost`에서 나올 때 포함) |
| `enter_ahead` | 구역이 `ahead`로 바뀜 |
| `back_in` | 구역이 `in`으로 바뀜 |
| `lost` | 구역이 `lost`로 바뀜 |
| `remind` | 무리 밖(`in`이 아님)에 있는 동안 주기적으로 |

`remind` 규칙: 마지막 구역 이벤트나 마지막 `remind`로부터 `remindSec` 이상 지나면 나옵니다. 구역 이벤트가 나온 호출에서는 같이 나오지 않습니다. 기본 60초, `detailed`는 30초, `quiet`는 없음입니다.

## 3. 합성 시나리오 형식

배열입니다. 각 항목은 다음과 같습니다.

```json
{
  "name": "이름",
  "engine": "status 또는 follow",
  "settings": {},
  "steps": [ { "t": 0, "...": "입력 객체" } ],
  "expectEvents": [ { "t": 13, "type": "enter_behind" } ],
  "expectFinal": { "zone": "in", "gapM": 0, "targetStale": false }
}
```

- `steps`를 순서대로 `step()`에 넣습니다.
- follow 케이스에서 `"op": "rebase"`가 있는 항목은 `step()` 대신 `rebase()`를 부릅니다. `op` 필드는 입력에서 뺍니다.
- 모든 호출에서 나온 이벤트를 순서대로 모읍니다. `{ t, type }`만 비교합니다. `expectEvents`와 정확히 같아야 합니다.
- `expectFinal`의 각 키를 마지막 출력과 비교합니다. 숫자는 오차 0.000001 안에서 같으면 통과입니다.
- `scenarios.mjs`에서 합성 입력을 생성하며, 기대값은 이 명세의 규칙에서 손으로 계산한 값입니다.

## 4. 테스트 실행 방법

Node.js 18 이상이 필요합니다. 설치할 패키지는 없습니다.

```sh
node --test
```

모든 테스트가 `pass`로 나와야 합니다.
