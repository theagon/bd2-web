const COLOR_TAG = /<0x([0-9a-fA-F]{1,6})>/g

export const UI_FONT = 'Aileron'

export type TextAlign = 'left' | 'center' | 'right'

export interface TextOptions {
  family?: string
  size: number
  color?: string
  shadow?: number
  shadowColor?: string
  align?: TextAlign
  lineHeight?: number
  bold?: boolean
  maxWidth?: number
}

interface Run {
  text: string
  color: string
}

function parseRuns(text: string, defaultColor: string): Run[] {
  const runs: Run[] = []
  let color = defaultColor
  let last = 0
  for (const match of text.matchAll(COLOR_TAG)) {
    const index = match.index ?? 0
    if (index > last) runs.push({ text: text.slice(last, index), color })
    color = '#' + match[1].padStart(6, '0')
    last = index + match[0].length
  }
  if (last < text.length) runs.push({ text: text.slice(last), color })
  return runs
}

export function drawText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  options: TextOptions,
) {
  const {
    family = UI_FONT,
    size,
    color = '#ffffff',
    shadow = 1,
    shadowColor = '#000000',
    align = 'left',
    bold = false,
  } = options
  ctx.save()
  ctx.font = `${bold ? 'bold ' : ''}${size}px "${family}", Arial, sans-serif`
  ctx.textBaseline = 'alphabetic'
  const lineHeight = options.lineHeight ?? Math.round(size * 1.18)
  const lines = text.split('\n')
  lines.forEach((line, lineIndex) => {
    const runs = parseRuns(line, color)
    let width = 0
    for (const run of runs) width += ctx.measureText(run.text).width
    const rounded = Math.round(width)
    let cursor = align === 'center' ? Math.trunc(x - rounded / 2) : align === 'right' ? Math.trunc(x - rounded) : x
    const baseline = Math.round(y + lineIndex * lineHeight)
    ctx.textAlign = 'left'
    if (shadow) {
      ctx.fillStyle = shadowColor
      let sx = cursor + shadow
      for (const run of runs) {
        ctx.fillText(run.text, sx, baseline + shadow)
        sx += ctx.measureText(run.text).width
      }
    }
    for (const run of runs) {
      ctx.fillStyle = run.color
      ctx.fillText(run.text, cursor, baseline)
      cursor += ctx.measureText(run.text).width
    }
  })
  ctx.restore()
}

export function measureText(ctx: CanvasRenderingContext2D, text: string, size: number, family = UI_FONT, bold = false) {
  ctx.save()
  ctx.font = `${bold ? 'bold ' : ''}${size}px "${family}", Arial, sans-serif`
  const width = ctx.measureText(text).width
  ctx.restore()
  return Math.round(width)
}

export function centered(width: number) {
  return Math.trunc((800 - Math.round(width)) / 2)
}

export function formatText(template: string, ...values: (string | number)[]) {
  let index = 0
  return template.replace(/%[sd]/g, () => String(values[index++] ?? ''))
}

export function stripColorTags(text: string) {
  return text.replace(COLOR_TAG, '')
}

export function drawSheetFrame(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement | null,
  frameWidth: number,
  frameHeight: number,
  x: number,
  y: number,
  options: { frame?: number; columns?: number; flipX?: boolean } = {},
) {
  if (!img) return
  const columns = options.columns ?? 10
  const frame = options.frame ?? 0
  const sx = (frame % columns) * frameWidth
  const sy = Math.floor(frame / columns) * frameHeight
  ctx.save()
  if (options.flipX) {
    ctx.translate(x + frameWidth, y)
    ctx.scale(-1, 1)
    ctx.drawImage(img, sx, sy, frameWidth, frameHeight, 0, 0, frameWidth, frameHeight)
  } else {
    ctx.drawImage(img, sx, sy, frameWidth, frameHeight, x, y, frameWidth, frameHeight)
  }
  ctx.restore()
}

export function drawPointer(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size = 14,
  direction: 'left' | 'right' | 'up' | 'down' = 'right',
  color = '#ffdd66',
) {
  ctx.save()
  ctx.translate(x, y)
  if (direction === 'left') ctx.rotate(Math.PI)
  if (direction === 'up') ctx.rotate(-Math.PI / 2)
  if (direction === 'down') ctx.rotate(Math.PI / 2)
  ctx.beginPath()
  ctx.moveTo(-size / 2, -size / 2)
  ctx.lineTo(size / 2, 0)
  ctx.lineTo(-size / 2, size / 2)
  ctx.closePath()
  ctx.fillStyle = '#000000'
  ctx.fill()
  ctx.translate(1, 1)
  ctx.beginPath()
  ctx.moveTo(-size / 2, -size / 2)
  ctx.lineTo(size / 2, 0)
  ctx.lineTo(-size / 2, size / 2)
  ctx.closePath()
  ctx.fillStyle = color
  ctx.fill()
  ctx.restore()
}
