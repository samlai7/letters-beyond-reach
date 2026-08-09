import { useEffect, useRef } from 'react'
import { useI18n } from '../i18n'

export interface InkPoint {
  x: number
  y: number
  pressure: number
  t: number
}

export interface InkStroke {
  points: InkPoint[]
}

interface HandwritingCanvasProps {
  strokes: InkStroke[]
  aspect?: number
  onChange?: (strokes: InkStroke[], aspect: number) => void
  readOnly?: boolean
  ariaLabel?: string
}

const INK = '#152b36'

interface DrawingRect {
  x: number
  y: number
  width: number
  height: number
}

function getDrawingRect(width: number, height: number, aspect: number): DrawingRect {
  const safeAspect = Number.isFinite(aspect) && aspect > 0 ? aspect : width / height
  const availableAspect = width / height
  if (availableAspect > safeAspect) {
    const drawingWidth = height * safeAspect
    return { x: (width - drawingWidth) / 2, y: 0, width: drawingWidth, height }
  }
  const drawingHeight = width / safeAspect
  return { x: 0, y: (height - drawingHeight) / 2, width, height: drawingHeight }
}

function drawStroke(
  context: CanvasRenderingContext2D,
  stroke: InkStroke,
  drawingRect: DrawingRect,
) {
  const points = stroke.points
  if (points.length === 0) return
  context.strokeStyle = INK
  context.fillStyle = INK
  context.lineCap = 'round'
  context.lineJoin = 'round'

  if (points.length === 1) {
    const point = points[0]
    const radius = 1.35 + point.pressure * 1.3
    context.beginPath()
    context.arc(
      drawingRect.x + point.x * drawingRect.width,
      drawingRect.y + point.y * drawingRect.height,
      radius,
      0,
      Math.PI * 2,
    )
    context.fill()
    return
  }

  for (let index = 1; index < points.length; index += 1) {
    const previous = points[index - 1]
    const point = points[index]
    context.lineWidth = 1.7 + ((previous.pressure + point.pressure) / 2) * 2.2
    context.beginPath()
    context.moveTo(
      drawingRect.x + previous.x * drawingRect.width,
      drawingRect.y + previous.y * drawingRect.height,
    )
    context.lineTo(
      drawingRect.x + point.x * drawingRect.width,
      drawingRect.y + point.y * drawingRect.height,
    )
    context.stroke()
  }
}

export function HandwritingCanvas({
  strokes,
  aspect = 1,
  onChange,
  readOnly = false,
  ariaLabel,
}: HandwritingCanvasProps) {
  const { t } = useI18n()
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const currentStroke = useRef<InkStroke | null>(null)
  const strokesRef = useRef(strokes)
  const aspectRef = useRef(aspect)
  const activeStrokeAspectRef = useRef(aspect)
  const redrawRef = useRef<() => void>(() => undefined)

  useEffect(() => {
    strokesRef.current = strokes
    aspectRef.current = aspect
  }, [aspect, strokes])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return

    const redraw = () => {
      const rect = canvas.getBoundingClientRect()
      const scale = Math.min(window.devicePixelRatio || 1, 2)
      const nextWidth = Math.max(1, Math.round(rect.width * scale))
      const nextHeight = Math.max(1, Math.round(rect.height * scale))
      if (canvas.width !== nextWidth || canvas.height !== nextHeight) {
        canvas.width = nextWidth
        canvas.height = nextHeight
      }
      const context = canvas.getContext('2d')
      if (!context) return
      context.setTransform(scale, 0, 0, scale, 0, 0)
      context.clearRect(0, 0, rect.width, rect.height)
      const current = currentStroke.current
      const drawingAspect = current
        ? activeStrokeAspectRef.current
        : aspectRef.current
      const drawingRect = getDrawingRect(rect.width, rect.height, drawingAspect)
      for (const stroke of strokesRef.current) drawStroke(context, stroke, drawingRect)
      if (current) drawStroke(context, current, drawingRect)
    }

    redrawRef.current = redraw
    redraw()
    const observer = new ResizeObserver(redraw)
    observer.observe(canvas)
    return () => observer.disconnect()
  }, [aspect, strokes])

  const pointFromEvent = (event: React.PointerEvent<HTMLCanvasElement>): InkPoint => {
    const rect = event.currentTarget.getBoundingClientRect()
    const drawingRect = getDrawingRect(rect.width, rect.height, activeStrokeAspectRef.current)
    return {
      x: Math.min(1, Math.max(0, (event.clientX - rect.left - drawingRect.x) / drawingRect.width)),
      y: Math.min(1, Math.max(0, (event.clientY - rect.top - drawingRect.y) / drawingRect.height)),
      pressure: event.pressure > 0 ? event.pressure : 0.45,
      t: Date.now(),
    }
  }

  const commitStroke = () => {
    const stroke = currentStroke.current
    if (!stroke || stroke.points.length === 0) return
    currentStroke.current = null
    onChange?.([...strokesRef.current, stroke], activeStrokeAspectRef.current)
  }

  return (
    <canvas
      ref={canvasRef}
      className={`handwriting-canvas${readOnly ? ' handwriting-canvas--readonly' : ''}`}
      role={readOnly ? 'img' : 'application'}
      aria-label={readOnly
        ? t('canvas.readonly')
        : t('canvas.instructions', { label: ariaLabel ?? t('canvas.label') })}
      aria-keyshortcuts={readOnly ? undefined : 'Control+Z Meta+Z'}
      tabIndex={readOnly ? -1 : 0}
      onPointerDown={(event) => {
        if (readOnly) return
        event.currentTarget.setPointerCapture(event.pointerId)
        const rect = event.currentTarget.getBoundingClientRect()
        activeStrokeAspectRef.current = strokesRef.current.length > 0
          ? aspectRef.current
          : rect.width / rect.height
        currentStroke.current = { points: [pointFromEvent(event)] }
        redrawRef.current()
      }}
      onPointerMove={(event) => {
        if (readOnly || !currentStroke.current) return
        currentStroke.current.points.push(pointFromEvent(event))
        redrawRef.current()
      }}
      onPointerUp={commitStroke}
      onPointerCancel={commitStroke}
      onKeyDown={(event) => {
        if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'z') {
          event.preventDefault()
          onChange?.(strokes.slice(0, -1), aspect)
        }
      }}
    />
  )
}
