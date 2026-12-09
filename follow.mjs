// @ts-check
/**
 * Pacemaker "follow" engine.
 * Pure and deterministic. No clocks. Time comes in through input.t.
 * See spec.md for the rules.
 */

/**
 * @typedef {Object} FollowSettings
 * @property {number} packOutM      leave the pack when |gap| > this (default 20)
 * @property {number} packInM       come back when |gap| < this (default 15)
 * @property {number} holdSec       a boundary crossing must hold this long (default 3)
 * @property {number} lostM         lost when gap < -this (default 200)
 * @property {number} lostRecoverM  leave lost when gap > -this (default 180)
 * @property {number} staleSec      human data older than this is stale (default 20)
 * @property {'quiet'|'normal'|'detailed'} level  voice level (default 'normal')
 * @property {number|null} remindSec  reminder period. null = 60, or 30 for 'detailed'. Never for 'quiet'.
 */

/** @typedef {{ kind: 'robot', paceSecPerKm: number, startedAtT: number }} RobotTarget */
/** @typedef {{ kind: 'human', lastDistanceM: number, lastSpeedMps: number, lastT: number, paused: boolean, robotPaceSecPerKm: number }} HumanTarget */
/** @typedef {{ t: number, myDistanceM: number, paused: boolean, target: RobotTarget|HumanTarget }} FollowInput */
/** @typedef {'in'|'behind'|'ahead'|'lost'} Zone */
/** @typedef {{ type: 'enter_behind'|'enter_ahead'|'back_in'|'lost'|'remind', t: number, gapM: number }} FollowEvent */
/** @typedef {{ gapM: number, zone: Zone, events: FollowEvent[], targetStale: boolean }} FollowOutput */

/** @type {FollowSettings} */
export const FOLLOW_DEFAULTS = Object.freeze({
  packOutM: 20,
  packInM: 15,
  holdSec: 3,
  lostM: 200,
  lostRecoverM: 180,
  staleSec: 20,
  level: 'normal',
  remindSec: null,
});

const ZONE_EVENT = /** @type {const} */ ({
  in: 'back_in',
  behind: 'enter_behind',
  ahead: 'enter_ahead',
  lost: 'lost',
});

/**
 * @param {Partial<FollowSettings>} [settings]
 * @returns {{ step(input: FollowInput): FollowOutput, rebase(input: FollowInput): FollowOutput }}
 */
export function createFollowEngine(settings = {}) {
  /** @type {FollowSettings} */
  const s = { ...FOLLOW_DEFAULTS, ...settings };
  const remindSec =
    s.level === 'quiet' ? Infinity : s.remindSec != null ? s.remindSec : s.level === 'detailed' ? 30 : 60;

  let offset = 0;
  /** @type {Zone} */
  let zone = 'in';
  /** @type {Zone|null} */
  let cand = null;
  let candT = 0;
  let lastEventT = 0;
  let wasPaused = false;
  /** Anchor used while a human target is paused. @type {{ dist: number, t: number }|null} */
  let fb = null;
  /** Shift added to a human target so its pause time does not count. */
  let shift = 0;

  /**
   * @param {number} t @param {RobotTarget|HumanTarget} target
   * @returns {{ dist: number, stale: boolean }}
   */
  function targetInfo(t, target) {
    if (target.kind === 'robot') {
      return { dist: ((t - target.startedAtT) * 1000) / target.paceSecPerKm, stale: false };
    }
    const robotSpeed = 1000 / target.robotPaceSecPerKm;
    const age = t - target.lastT;
    const stale = age > s.staleSec;
    const raw = stale
      ? target.lastDistanceM + target.lastSpeedMps * s.staleSec + (age - s.staleSec) * robotSpeed
      : target.lastDistanceM + target.lastSpeedMps * age;
    if (target.paused) {
      if (fb === null) fb = { dist: raw + shift, t };
      return { dist: fb.dist + (t - fb.t) * robotSpeed, stale };
    }
    if (fb !== null) {
      shift = fb.dist + (t - fb.t) * robotSpeed - raw;
      fb = null;
    }
    return { dist: raw + shift, stale };
  }

  /** @param {Zone} z @param {number} gap @returns {Zone} */
  function wanted(z, gap) {
    if (z === 'lost') return gap > -s.lostRecoverM ? 'behind' : 'lost';
    if (gap < -s.lostM) return 'lost';
    if (z === 'in') {
      if (gap > s.packOutM) return 'ahead';
      if (gap < -s.packOutM) return 'behind';
      return 'in';
    }
    if (Math.abs(gap) < s.packInM) return 'in';
    if (gap > s.packOutM) return 'ahead';
    if (gap < -s.packOutM) return 'behind';
    return z;
  }

  /** @param {number} my @param {number} targetDist */
  function doRebase(my, targetDist) {
    offset = targetDist - my;
    zone = 'in';
    cand = null;
  }

  return {
    rebase(input) {
      const ti = targetInfo(input.t, input.target);
      doRebase(input.myDistanceM, ti.dist);
      wasPaused = input.paused;
      return { gapM: 0, zone, events: [], targetStale: ti.stale };
    },

    step(input) {
      const { t, myDistanceM } = input;
      const ti = targetInfo(t, input.target);

      if (input.paused) {
        wasPaused = true;
        cand = null;
        return { gapM: myDistanceM + offset - ti.dist, zone, events: [], targetStale: ti.stale };
      }
      if (wasPaused) {
        wasPaused = false;
        doRebase(myDistanceM, ti.dist);
        return { gapM: 0, zone, events: [], targetStale: ti.stale };
      }

      const gapM = myDistanceM + offset - ti.dist;
      /** @type {FollowEvent[]} */
      const events = [];

      const want = wanted(zone, gapM);
      if (want === zone) {
        cand = null;
      } else {
        if (cand !== want) {
          cand = want;
          candT = t;
        }
        if (t - candT >= s.holdSec) {
          zone = want;
          cand = null;
          lastEventT = t;
          events.push({ type: ZONE_EVENT[want], t, gapM });
        }
      }

      if (zone !== 'in' && events.length === 0 && t - lastEventT >= remindSec) {
        lastEventT = t;
        events.push({ type: 'remind', t, gapM });
      }

      return { gapM, zone, events, targetStale: ti.stale };
    },
  };
}
