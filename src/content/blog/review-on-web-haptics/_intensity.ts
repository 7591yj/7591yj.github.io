const PWM_CYCLE = 100;
const TOGGLE_MIN = 10;
const TOGGLE_MAX = 90;

export const WINDOW_MS = 300;

const pct = (ms: number) => `${(ms / WINDOW_MS) * 100}%`;

export function describeIntensity(intensity: number) {
  const on = intensity * PWM_CYCLE;
  const off = (1 - intensity) * PWM_CYCLE;
  const interval = TOGGLE_MIN + (1 - intensity) * TOGGLE_MAX;

  let bars = "";
  for (let t = 0; on > 0 && t < WINDOW_MS; t += PWM_CYCLE)
    bars += `<span class="intensity-track__bar" style="left:${pct(t)};width:${pct(on)}"></span>`;

  let ticks = "";
  for (let t = 0; t <= WINDOW_MS; t += interval)
    ticks += `<span class="intensity-track__tick" style="left:${pct(t)}"></span>`;

  return {
    value: intensity.toFixed(2),
    on: on.toFixed(0),
    off: off.toFixed(0),
    interval: interval.toFixed(0),
    bars,
    ticks,
  };
}
