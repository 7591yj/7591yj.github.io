type Ease = (p: number) => number;

interface Span {
  at?: number;
  duration: number;
  ease?: Ease;
}

const out = (ease: Ease) => (p: number) => 1 - ease(1 - p);
const inOut = (ease: Ease) => (p: number) =>
  p < 0.5 ? ease(p * 2) / 2 : 1 - ease((1 - p) * 2) / 2;

const cubic: Ease = (p) => p ** 3;
const quart: Ease = (p) => p ** 4;
const quint: Ease = (p) => p ** 5;
const expo: Ease = (p) => 2 ** (10 * (p - 1)) * p + p ** 6 * (1 - p);

export const cubicIn = cubic;
export const cubicOut = out(cubic);
export const quartIn = quart;
export const quartOut = out(quart);
export const cubicInOut = inOut(cubic);
export const quintInOut = inOut(quint);
export const expoOut = out(expo);
export const expoInOut = inOut(expo);

export type Timeline = ReturnType<typeof timeline>;

export function timeline(onUpdate: () => void, onComplete: () => void) {
  const steps: { at: number; end: number; run: (time: number) => void }[] = [];
  let frame = requestAnimationFrame(tick);
  let last = performance.now();
  let time = 0;

  function render() {
    for (const step of steps) if (time >= step.at) step.run(time);
    onUpdate();
  }

  function tick(now: number) {
    frame = requestAnimationFrame(tick);
    const elapsed = Math.max(0, now - last) / 1000;
    last = Math.max(now, last);
    time += elapsed > 0.5 ? 0.033 : elapsed;
    if (steps.some((step) => time < step.end)) render();
    else finish();
  }

  function kill() {
    cancelAnimationFrame(frame);
  }

  function finish() {
    kill();
    time = Infinity;
    render();
    onComplete();
  }

  const tl = {
    add(run: (p: number) => void, { at = 0, duration, ease = cubicOut }: Span) {
      const end = at + duration;
      let done = false;
      steps.push({
        at,
        end,
        run: (time) => {
          if (done) return;
          done = time >= end;
          run(done ? 1 : ease((time - at) / duration));
        },
      });
      return tl;
    },
    to<Key extends string>(
      target: Record<NoInfer<Key>, number>,
      values: Record<Key, number>,
      span: Span,
    ) {
      let from: typeof target | undefined;
      return tl.add((p) => {
        from ??= { ...target };
        for (const key in values)
          target[key] = from[key] + (values[key] - from[key]) * p;
      }, span);
    },
    finish,
    kill,
  };
  return tl;
}
