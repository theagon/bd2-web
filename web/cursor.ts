export const CURSOR_FRAME_DELAY = 70
const TICK_MS = 16

export function cursorFrame(
  elapsedMs: number,
  idleTicks: number,
  frames: number,
  firstFrameDelay = CURSOR_FRAME_DELAY,
) {
  const idleMs = idleTicks * TICK_MS
  if (elapsedMs < idleMs) return 0
  const cycle = firstFrameDelay + (frames - 1) * CURSOR_FRAME_DELAY
  const phase = (elapsedMs - idleMs) % cycle
  if (phase < firstFrameDelay) return 0
  return 1 + Math.floor((phase - firstFrameDelay) / CURSOR_FRAME_DELAY)
}
