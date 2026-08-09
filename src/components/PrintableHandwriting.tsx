import type { InkPoint, InkStroke } from './HandwritingCanvas'

interface PrintableHandwritingProps {
  strokes: InkStroke[]
  aspect?: number
}

const INK = '#152b36'
const VIEWBOX_WIDTH = 1000

function clamp(value: number, minimum: number, maximum: number) {
  return Math.min(maximum, Math.max(minimum, value))
}

function safeAspect(aspect: number | undefined) {
  return typeof aspect === 'number' && Number.isFinite(aspect) && aspect > 0 ? aspect : 1
}

function printablePoint(point: InkPoint, height: number) {
  return {
    x: clamp(Number.isFinite(point.x) ? point.x : 0, 0, 1) * VIEWBOX_WIDTH,
    y: clamp(Number.isFinite(point.y) ? point.y : 0, 0, 1) * height,
    pressure: clamp(Number.isFinite(point.pressure) ? point.pressure : 0.45, 0, 1),
  }
}

function lineWidth(pressure: number) {
  return 2.6 + pressure * 3.3
}

function dotRadius(pressure: number) {
  return 2.1 + pressure * 1.9
}

/**
 * A vector-only copy of the saved ink for print/PDF output. The interactive
 * canvas remains the screen renderer; this SVG avoids freezing its pixels into
 * the PDF when the letter is enlarged to an A4 page.
 */
export function PrintableHandwriting({ strokes, aspect }: PrintableHandwritingProps) {
  const drawingAspect = safeAspect(aspect)
  const viewBoxHeight = VIEWBOX_WIDTH / drawingAspect

  return (
    <svg
      className="printable-handwriting print-only"
      viewBox={`0 0 ${VIEWBOX_WIDTH} ${viewBoxHeight}`}
      preserveAspectRatio="xMidYMid meet"
      aria-hidden="true"
      focusable="false"
      xmlns="http://www.w3.org/2000/svg"
    >
      {strokes.map((stroke, strokeIndex) => {
        const points = stroke.points.map((point) => printablePoint(point, viewBoxHeight))
        if (points.length === 0) return null

        if (points.length === 1) {
          const point = points[0]
          return (
            <circle
              key={`stroke-${strokeIndex}`}
              cx={point.x}
              cy={point.y}
              r={dotRadius(point.pressure)}
              fill={INK}
            />
          )
        }

        return (
          <g key={`stroke-${strokeIndex}`} fill={INK} stroke={INK} strokeLinecap="round">
            {points.slice(1).map((point, pointIndex) => {
              const previous = points[pointIndex]
              const pressure = (previous.pressure + point.pressure) / 2
              const isDot = previous.x === point.x && previous.y === point.y

              return isDot ? (
                <circle
                  key={`segment-${pointIndex}`}
                  cx={point.x}
                  cy={point.y}
                  r={dotRadius(pressure)}
                  stroke="none"
                />
              ) : (
                <line
                  key={`segment-${pointIndex}`}
                  x1={previous.x}
                  y1={previous.y}
                  x2={point.x}
                  y2={point.y}
                  strokeWidth={lineWidth(pressure)}
                />
              )
            })}
          </g>
        )
      })}
    </svg>
  )
}
