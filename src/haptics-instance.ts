import type { HapticInput, WebHaptics } from "web-haptics";

let haptics: Promise<WebHaptics | undefined> | undefined;

export function loadHaptics() {
  haptics ??= import("web-haptics").then(
    ({ WebHaptics }) => new WebHaptics(),
    () => (haptics = undefined),
  );
}

addEventListener(
  "pointerdown",
  ({ pointerType }) => {
    if (pointerType !== "mouse") loadHaptics();
  },
  { capture: true },
);

export async function triggerHaptic(pattern: HapticInput) {
  try {
    await (await haptics)?.trigger(pattern);
  } catch (error) {
    if (import.meta.env.DEV) console.warn({ error });
  }
}
