export const CURSOR_FRAME_DELAY = 70
const TICK_MS = 16

export function cursorFrame(elapsedMs: number, idleTicks: number, frames: number) {
  const idleMs = idleTicks * TICK_MS
  if (elapsedMs < idleMs) return 0
  return Math.floor((elapsedMs - idleMs) / CURSOR_FRAME_DELAY) % frames
}
