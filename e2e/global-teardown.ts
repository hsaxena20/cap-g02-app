import { existsSync, readFileSync, unlinkSync } from "node:fs";
import { SERVER_PID_PATH } from "./env";

export default async function globalTeardown() {
  if (!existsSync(SERVER_PID_PATH)) return;
  const pid = Number(readFileSync(SERVER_PID_PATH, "utf8").trim());
  if (Number.isFinite(pid) && pid > 0) {
    try {
      // Negative pid -- the whole detached process group, since `next
      // start` itself forks a child.
      process.kill(-pid, "SIGTERM");
    } catch {
      try {
        process.kill(pid, "SIGTERM");
      } catch {
        // already gone
      }
    }
  }
  unlinkSync(SERVER_PID_PATH);
}
