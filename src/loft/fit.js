import { inferHull } from './index.js'
import landmarks from './landmarks.js'

const count = 128

function sideError(sections, { x0, x1, water, rail, bottom }, aspect) {
  const unit = aspect / (x1 - x0)
  let sum = 0
  for (let i = 0; i < 7; i++) {
    const { rise, keel } = sections[8 * (i + 1)]
    sum += (rise - (water - rail[i]) * unit) ** 2
    sum += (keel - (bottom[i] - water) * unit) ** 2
  }
  return sum / 14
}

// Orthographic projection of the bare loft. Each measured height gets the
// widest point along the entire hull, not a guessed midship section.
export function envelope(sections, y) {
  let width = 0
  for (const s of sections) {
    const t = (y + s.keel) / (s.rise + s.keel)
    if (t < 0 || t > 1) continue
    const z = t >= .57
      ? s.belly + (s.width - s.belly) * ((t - .57) / .43) ** 1.5
      : s.belly * Math.sin(t / .57 * Math.PI / 2) ** (1.35 - s.fullness)
    width = Math.max(width, z)
  }
  return width
}

function endError(sections, rows, keel) {
  const beam = Math.max(...rows.map(([, left, right]) => right - left))
  const base = -Math.max(...sections.map(s => s.keel))
  let sum = 0
  for (const [y, left, right] of rows) {
    const projection = envelope(sections, base + (keel - y) / beam)
    sum += (projection - (right - left) / beam) ** 2
  }
  return sum / rows.length
}

function measure(sections, marks, aspect, mode) {
  const side = sideError(sections, marks.side, aspect)
  if (mode === 'single') return { loss: side }
  const front = endError(sections, marks.front, marks.keel)
  const back = endError(sections, marks.back, marks.keel)
  const loss = (side + front + back) / 3
  return {
    loss, sideRMSE: Math.sqrt(side), frontRMSE: Math.sqrt(front), backRMSE: Math.sqrt(back),
    combinedRMSE: Math.sqrt(loss)
  }
}

/**
 * Fit an original, annotated drawing of the selected family by searching a
 * deterministic set of fresh CVAE samples. Seed also controls other ship parts,
 * so the winning hull seed is returned separately, without mutating options.
 */
export async function fitHull(options, mode) {
  if (!['single', 'multi'].includes(mode)) throw new TypeError('Expected single or multi')
  const start = performance.now()
  const marks = landmarks[options.type]
  const aspect = options.length / options.beam
  let best
  for (let i = 0; i < count; i += 8) {
    const batch = await Promise.all(Array.from({ length: 8 }, async (_, j) => {
      const seed = (options.seed + Math.imul(i + j, 0x9e3779b9)) >>> 0
      const result = await inferHull({ ...options, seed })
      const { loss } = measure(result.sections, marks, aspect, mode)
      return { seed, loss, result }
    }))
    for (const sample of batch) {
      if (!best || sample.loss < best.loss) best = sample
    }
  }
  // Compute all diagnostics *after* selection, even in the side-only control.
  const { sections, backend } = best.result
  const { loss, ...metrics } = measure(sections, marks, aspect, 'multi')
  const fit = { mode, count, seed: best.seed, ...metrics }
  return { sections, backend, fit, ms: performance.now() - start }
}
