import type { AutonomyService } from "./types";

export const autonomyService: AutonomyService = {
  canAutoSend(dial, action) {
    if (!dial) return false;
    const value = dial[action];
    return value === true;
  },
};
