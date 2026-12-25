import type { Room } from './world'

const TOUCH_RANGE = 32
const BOB_PERIOD = 20

export type RoomMessage = Room['messages'][number]

export function messageActive(message: RoomMessage) {
  return message.active !== false
}

export function resetMessages(rooms: Record<number, Room>) {
  for (const room of Object.values(rooms)) {
    for (const message of room.messages) {
      message.active = true
      message.text = message.text.replaceAll('\\n', '\n')
    }
  }
}

export function touchedMessage(messages: RoomMessage[], x: number, y: number) {
  return (
    messages.find(
      (message) =>
        messageActive(message) &&
        message.x - TOUCH_RANGE <= x &&
        x < message.x + TOUCH_RANGE &&
        message.y - TOUCH_RANGE <= y &&
        y < message.y + TOUCH_RANGE,
    ) ?? null
  )
}

export function triangleWave(counter: number, period = BOB_PERIOD) {
  if (period === 0) return 0
  const phase = counter % period
  return Math.trunc(counter / period) % 2 === 0 ? period - phase : phase
}

export const MESSAGE_BOB_PERIOD = BOB_PERIOD
