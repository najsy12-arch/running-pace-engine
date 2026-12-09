// @ts-check
/**
 * Run / walk / stop classifier with auto-pause.
 * Pure and deterministic. No clocks. Time comes in through sample.t.
 * See spec.md for the rules.
 */

/**
 * @typedef {Object} StatusSettings
 * @property {number} runCadenceSpm   running when cadence >= this (default 150)
 * @property {number} runSpeedMps     running when speed >= this (default 2.0)
 * @property {number} walkCadenceSpm  walking when cadence >= this and not running (default 60)
 * @property {number} stopCadenceSpm  stopped needs cadence < this (default 30)
 * @property {number} stopSpeedMps    stopped needs speed < this (default 0.5)
 * @property {number} holdSec         a new status must hold this long (default 5)
 * @property {boolean} autoPause      enable auto-pause (default true)
 * @property {number} pauseCadenceSpm "no steps" means cadence < this (default 30)
 * @property {number} pauseSec        no steps for this long -> pause (default 5)
 * @property {number} resumeCadenceSpm steps are back when cadence >= this (default 60)
 * @property {number} resumeSec       steps back for this long -> resume (default 3)
 */

/** @typedef {{ t: number, cadenceSpm: number, speedMps: number }} StatusSample */
/** @typedef {'running'|'walking'|'stopped'} Status */
/** @typedef {{ type: 'started_walking'|'started_running'|'stopped'|'auto_paused'|'auto_resumed', t: number }} StatusEvent */
/** @typedef {{ status: Status, paused: boolean, events: StatusEvent[] }} StatusOutput */

/** @type {StatusSettings} */
export const STATUS_DEFAULTS = Object.freeze({
  runCadenceSpm: 150,
  runSpeedMps: 2.0,
  walkCadenceSpm: 60,
  stopCadenceSpm: 30,
  stopSpeedMps: 0.5,
  holdSec: 5,
  autoPause: true,
  pauseCadenceSpm: 30,
  pauseSec: 5,
  resumeCadenceSpm: 60,
  resumeSec: 3,
});

const STATUS_EVENT = /** @type {const} */ ({
  running: 'started_running',
  walking: 'started_walking',
  stopped: 'stopped',
});

/**
 * @param {Partial<StatusSettings>} [settings]
 * @returns {{ step(sample: StatusSample): StatusOutput }}
 */
export function createStatusTracker(settings = {}) {
  /** @type {StatusSettings} */
  const s = { ...STATUS_DEFAULTS, ...settings };
  /** @type {Status} */
  let status = 'stopped';
  let paused = false;
  /** @type {Status|null} */
  let cand = null;
  let candT = 0;
  /** @type {number|null} */
  let lowSince = null;
  /** @type {number|null} */
  let highSince = null;

  /**
   * Raw class of one sample. null means "unclear": keep the current status.
   * @param {number} c @param {number} v @returns {Status|null}
   */
  function classify(c, v) {
    if (c >= s.runCadenceSpm || v >= s.runSpeedMps) return 'running';
    if (c >= s.walkCadenceSpm) return 'walking';
    if (c < s.stopCadenceSpm && v < s.stopSpeedMps) return 'stopped';
    return null;
  }

  return {
    step(sample) {
      const { t, cadenceSpm: c, speedMps: v } = sample;
      /** @type {StatusEvent[]} */
      const events = [];

      // 1) status with hysteresis
      const raw = classify(c, v);
      if (raw === null || raw === status) {
        cand = null;
      } else {
        if (cand !== raw) {
          cand = raw;
          candT = t;
        }
        if (t - candT >= s.holdSec) {
          status = raw;
          cand = null;
          events.push({ type: STATUS_EVENT[raw], t });
        }
      }

      // 2) auto-pause (status event first, pause event second)
      if (s.autoPause) {
        if (!paused) {
          if (c < s.pauseCadenceSpm) {
            if (lowSince === null) lowSince = t;
            if (t - lowSince >= s.pauseSec) {
              paused = true;
              lowSince = null;
              highSince = null;
              events.push({ type: 'auto_paused', t });
            }
          } else {
            lowSince = null;
          }
        } else if (c >= s.resumeCadenceSpm) {
          if (highSince === null) highSince = t;
          if (t - highSince >= s.resumeSec) {
            paused = false;
            lowSince = null;
            highSince = null;
            events.push({ type: 'auto_resumed', t });
          }
        } else {
          highSince = null;
        }
      }

      return { status, paused, events };
    },
  };
}
