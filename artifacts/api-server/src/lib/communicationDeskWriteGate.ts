import { DeskError, deskEnabled } from "./communicationDeskPolicy";
import { PILOT_BLOCKER, requireVerifiedPilot } from "./sharedWorkspace/pilotRepository";

// Keep this closed until the pilot database target and its write path are
// explicitly verified. It is deliberately not configurable through env/request data.
const DESK_WRITES_ENABLED = false;

export type DeskWriteGate = Readonly<{ available: boolean; reason: string }>;

export function getDeskWriteGate(): DeskWriteGate {
  if (!deskEnabled()) {
    return { available: false, reason: "Çalışma masası yalnız güvenli geliştirme önizlemesinde açık." };
  }

  try {
    requireVerifiedPilot();
  } catch (error) {
    return {
      available: false,
      reason: error instanceof DeskError ? error.message : PILOT_BLOCKER,
    };
  }

  if (!DESK_WRITES_ENABLED) {
    return { available: false, reason: PILOT_BLOCKER };
  }

  return { available: true, reason: "" };
}

export function assertDeskWriteGate(): void {
  const gate = getDeskWriteGate();
  if (!gate.available) throw new DeskError(503, gate.reason || PILOT_BLOCKER);
}
