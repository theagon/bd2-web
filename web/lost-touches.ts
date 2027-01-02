export type TouchPosition = { x: number; y: number }

const matchDistance = 48

export function lostTouchIds<T extends TouchPosition>(
  tracked: ReadonlyArray<readonly [number, T]>,
  touches: ArrayLike<{ clientX: number; clientY: number }>,
  maxDistance = matchDistance,
): number[] {
  if (!tracked.length) return []
  if (!touches.length) return tracked.map(([id]) => id)
  const pairs: { id: number; slot: number; distance: number }[] = []
  for (let slot = 0; slot < touches.length; slot++) {
    const touch = touches[slot]
    for (const [id, point] of tracked) {
      const distance = Math.hypot(point.x - touch.clientX, point.y - touch.clientY)
      if (distance <= maxDistance) pairs.push({ id, slot, distance })
    }
  }
  pairs.sort((a, b) => a.distance - b.distance)
  const kept = new Set<number>()
  const taken = new Set<number>()
  for (const pair of pairs) {
    if (kept.has(pair.id) || taken.has(pair.slot)) continue
    kept.add(pair.id)
    taken.add(pair.slot)
  }
  return tracked.filter(([id]) => !kept.has(id)).map(([id]) => id)
}
