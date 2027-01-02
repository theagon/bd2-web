import { solid } from './movement'
import type { Episode, Room } from './world'

export const WorldCell = {
  Exists: 1,
  WallLeft: 2,
  WallRight: 4,
  WallTop: 8,
  WallBottom: 16,
} as const

export interface MapRoom {
  column: number
  row: number
  walls: number
  visited: boolean
  key: boolean
  portal: boolean
  artifact: boolean
}

export type MapBorder = [number, number, number, number]

// From Border = left,top,right,bottom in each original episode ini.
const BORDERS: Record<string, MapBorder> = {
  forest2: [0, 0, 15, 15],
  forest: [5, 2, 32, 28],
  mines2: [0, 0, 15, 15],
  mines: [0, 0, 36, 26],
  castle2: [0, 0, 15, 15],
  castle: [47, 0, 70, 29],
  dark2: [0, 0, 26, 26],
  dark1: [1, 1, 32, 25],
  last1: [11, 0, 39, 22],
  last2: [0, 0, 28, 27],
  winter2: [0, 0, 26, 26],
  winter: [0, 4, 28, 27],
  bonus1: [0, 0, 36, 26],
  bonus2: [0, 0, 36, 26],
  new3: [5, 2, 32, 28],
  new4: [0, 0, 36, 26],
  new5_winter: [0, 0, 26, 21],
  new6_winter: [0, 0, 26, 21],
  mountain0: [0, 0, 36, 26],
  mountain1: [0, 0, 36, 26],
  '22-01-2004new1': [0, 0, 36, 26],
  '03-03-2004new2': [0, 0, 36, 26],
  '13-04-2004new3': [0, 0, 36, 26],
  '06-05-2004new4': [0, 0, 36, 26],
  '24-05-2004new5': [0, 0, 36, 26],
  '29-05-2004new6': [0, 0, 36, 26],
}

export function episodeBorder(episode: Episode): MapBorder {
  const known = BORDERS[episode.name.toLowerCase()]
  if (known) return [...known] as MapBorder
  let left = 80,
    top = 40,
    right = 0,
    bottom = 0
  for (const key in episode.rooms) {
    const id = Number(key)
    const column = id % 80
    const row = Math.floor(id / 80)
    left = Math.min(left, column)
    top = Math.min(top, row)
    right = Math.max(right, column + 1)
    bottom = Math.max(bottom, row + 1)
  }
  if (right <= left || bottom <= top) return [0, 0, 15, 15]
  return [left, top, right, bottom]
}

const OPENING_RUN = 4
const STAIRS = 'HL%h'

export class EpisodeMap {
  readonly border: MapBorder
  readonly cells: Uint8Array

  constructor(readonly episode: Episode) {
    this.border = episodeBorder(episode)
    this.cells = new Uint8Array(80 * 40)
    const [left, top, right, bottom] = this.border
    const at = (column: number, row: number) => episode.rooms[column + row * 80]

    const opening = (
      room: Room,
      cells: [number, number][],
      stairsCount: boolean,
    ) => {
      let run = 0
      for (const [row, column] of cells) {
        const cell = room.grid[row]?.[column] ?? '#'
        if (stairsCount && STAIRS.includes(cell)) return true
        if (!solid(cell)) {
          if (++run === OPENING_RUN) return true
        } else {
          run = 0
        }
      }
      return false
    }

    const columnCells = (column: number): [number, number][] =>
      Array.from({ length: 35 }, (_, row) => [row, column])
    const rowCells = (row: number): [number, number][] =>
      Array.from({ length: 50 }, (_, column) => [row, column])

    for (let row = top; row < bottom; row++) {
      for (let column = left; column < right; column++) {
        const room = at(column, row)
        if (!room) continue
        let flags = WorldCell.Exists | WorldCell.WallLeft
        if (column !== 0 && at(column - 1, row) && opening(room, columnCells(0), false))
          flags &= ~WorldCell.WallLeft
        flags |= WorldCell.WallRight
        if (at(column + 1, row) && opening(room, columnCells(49), false))
          flags &= ~WorldCell.WallRight
        flags |= WorldCell.WallTop
        if (row !== 0 && at(column, row - 1) && opening(room, rowCells(0), true))
          flags &= ~WorldCell.WallTop
        flags |= WorldCell.WallBottom
        if (at(column, row + 1) && opening(room, rowCells(34), true))
          flags &= ~WorldCell.WallBottom
        this.cells[row * 80 + column] = flags
      }
    }

    for (let row = top; row < bottom; row++) {
      for (let column = left; column < right; column++) {
        const index = row * 80 + column
        const flags = this.cells[index]
        if (
          (flags & WorldCell.Exists) !== 0 &&
          (flags & WorldCell.WallTop) === 0 &&
          at(column, row - 1) &&
          (this.cells[index - 80] & WorldCell.WallBottom) !== 0
        )
          this.cells[index] |= WorldCell.WallTop
      }
    }
  }

  at(column: number, row: number) {
    if (column < 0 || column >= 80 || row < 0 || row >= 40) return 0
    return this.cells[row * 80 + column]
  }
}
