import { WebHaptics } from "web-haptics";

const KEY = "web-haptics:sound-fallback";

const storedSound = () => {
  try {
    return localStorage.getItem(KEY) === "on";
  } catch {
    return false;
  }
};

export const soundOnLoad = storedSound();
export const haptics = new WebHaptics({ debug: soundOnLoad });

export function setSound(on: boolean) {
  haptics.setDebug(on);
  try {
    localStorage.setItem(KEY, on ? "on" : "off");
  } catch {
    return;
  }
}
