import { BOOT, CONFIRM, KEYPRESS, PING, SWITCH, TICK } from "../../../haptics";

export const PATTERNS = [
  { name: "KEYPRESS", pulses: KEYPRESS },
  { name: "SWITCH", pulses: SWITCH },
  { name: "BOOT", pulses: BOOT },
  { name: "PING", pulses: PING },
  { name: "CONFIRM", pulses: CONFIRM },
  { name: "TICK", pulses: TICK },
];
