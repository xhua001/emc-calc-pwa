import {
  AF_OFFSET_CORRECTION_DB, ISO_11452_2_DEFAULT_KIT, ISO_GSM_PULSE,
} from '../data/schwarzbeckAntennas'
import type { CableName } from '../data/rfReference'
import type { FieldProbeSpec } from '../data/fieldProbes'
import { antennaParameters } from './antenna'
import { DEFAULT_MARGIN_DB, finite, nonNegative, positive, SPEED_OF_LIGHT } from './constants'
import { immunityField, modulationPower, type Modulation } from './immunityModulation'
import { cableLoss } from './rfSelection'
import { vswr } from './vswr'
import { wavelength } from './wavelength'

export type Polarization = 'H' | 'V'
export type InterpolationMode = 'log' | 'linear'
export interface AntennaPoint {
  freqMHz: number
  afH: number
  afV?: number
  vswr?: number
  cableLossDb?: number
  antennaModel?: string
  maxPowerW?: number
}

export interface AntennaTableOptions {
  valueKind?: 'af' | 'gainDbi'
  freqUnit?: 'MHz' | 'GHz' | 'auto'
}

function validPoint(p: AntennaPoint) {
  return p && positive(p.freqMHz) && finite(p.afH) &&
    (p.afV === undefined || finite(p.afV)) &&
    (p.vswr === undefined || vswr('vswr', p.vswr) !== null) &&
    (p.cableLossDb === undefined || nonNegative(p.cableLossDb)) &&
    (p.antennaModel === undefined || (typeof p.antennaModel === 'string' && !!p.antennaModel.trim())) &&
    (p.maxPowerW === undefined || positive(p.maxPowerW))
}

const byFrequency = (a: AntennaPoint, b: AntennaPoint) => a.freqMHz - b.freqMHz
const decimal = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i

function splitRow(row: string) {
  // Excel 的空单元格必须占位。空格表头中把单位与所属列合并。
  const cells = /[,;\t]/.test(row)
    ? row.split(/[,;\t]/)
    : row.replace(/antenna\s+factor|(?:cable|system)\s+loss|standing\s+wave\s+ratio/gi, s => s.replace(/\s+/g, ''))
      .replace(/\b(af|gain|g)\s+([hv])\b/gi, '$1_$2')
      .replace(/\s+(?=[([]|[GMK]?Hz|dB)/gi, '').split(/\s+/)
  return cells.map(s => s.trim().replace(/^"(.*)"$/, '$1').trim())
}

export function parseAntennaTable(text: string, options: AntennaTableOptions = {}) {
  const warnings: string[] = []
  const rows = new Map<number, AntennaPoint>()
  const result = (error: string | null) => ({ points: [...rows.values()].sort(byFrequency), warnings, error })
  if (typeof text !== 'string' || !options ||
      ![undefined, 'af', 'gainDbi'].includes(options.valueKind) ||
      ![undefined, 'auto', 'MHz', 'GHz'].includes(options.freqUnit)) return result('天线表或导入选项无效')

  let unit = 'MHz'
  let gain = false
  let columns: string[] | undefined
  for (const [i, line] of text.split(/\r\n?|\n/).entries()) {
    const row = line.replace(/^[ \uFEFF]+| +$/g, '')
    if (!row.trim() || /^(#|\/\/|;|%|!)/.test(row.trimStart())) continue
    const cells = splitRow(row)
    if (/^(?:freq|频率|频点|f?[gmk]?hz|f\b|f[_(])/i.test(cells[0])) {
      unit = /ghz/i.test(row) ? 'GHz' : /mhz/i.test(row) || !/hz/i.test(row) ? 'MHz' : 'unsupported'
      gain = /增益|gain|dbi/i.test(row) || /^g(?:$|[-_ ]?[hv]\b)/i.test(cells[1] ?? '')
      columns = cells.map(s => s.toLowerCase().replace(/\s/g, ''))
      continue
    }
    const warn = (reason: string) => warnings.push('第 ' + (i + 1) + ' 行' + reason)
    const suffix = cells[0].match(/([gm]hz)$/i)?.[1]
    const freq = cells[0].replace(/\s*[gm]hz$/i, '')
    const freqUnit = options.freqUnit && options.freqUnit !== 'auto' ? options.freqUnit : suffix ?? unit
    const freqMHz = Number(freq) * (/ghz/i.test(freqUnit) ? 1000 : 1)
    const isGain = options.valueKind ? options.valueKind === 'gainDbi' : gain
    function toAf(cell: string) {
      if (!decimal.test(cell)) return null
      const v = Number(cell)
      if (!isGain) return antennaParameters('afDbPerM', v + AF_OFFSET_CORRECTION_DB, freqMHz) ? v : null
      const params = antennaParameters('dBi', v, freqMHz)
      return params ? params.afDbPerM - AF_OFFSET_CORRECTION_DB : null
    }
    if (freqUnit === 'unsupported') {
      warn('频率单位仅支持 MHz 或 GHz，已跳过')
      continue
    }
    if (!decimal.test(freq) || !positive(freqMHz) || cells.length < 2 || cells.length > 5) {
      warn('频率或列数无效，已跳过')
      continue
    }
    const swr = columns?.findIndex(s => /vswr|驻波|^swr|standingwaveratio/.test(s)) ?? -1
    const loss = columns?.findIndex(s => /loss|损耗|插损|线损|衰减/.test(s)) ?? -1
    const namedExtras = swr >= 0 || loss >= 0
    const hasV = swr !== 2 && loss !== 2
    const hValue = toAf(cells[1])
    const vValue = hasV && cells[2] ? toAf(cells[2]) : undefined
    const vswrCell = cells[namedExtras ? swr : 3]
    const lossCell = cells[namedExtras ? loss : 4]
    if (hValue === null || vValue === null || (vswrCell && !decimal.test(vswrCell)) ||
        (lossCell && !decimal.test(lossCell)) || (columns && cells.length > columns.length)) {
      warn('天线数据格式无效，已跳过')
      continue
    }
    const point: AntennaPoint = { freqMHz, afH: hValue }
    if (vValue !== undefined) point.afV = vValue
    if (vswrCell) point.vswr = Number(vswrCell)
    if (lossCell) point.cableLossDb = Number(lossCell)
    if (!validPoint(point)) {
      warn('驻波比或损耗无效，已跳过')
      continue
    }
    if (rows.has(freqMHz)) warn('频率重复，已使用最后一条有效数据')
    rows.set(freqMHz, point)
  }
  return result(rows.size ? null : '未找到有效的天线数据')
}

function sortedCurve(points: readonly AntennaPoint[]) {
  if (!Array.isArray(points) || !points.length) return null
  const sorted: AntennaPoint[] = []
  for (const p of points) {
    if (!validPoint(p)) return null
    const point: AntennaPoint = { freqMHz: p.freqMHz, afH: p.afH }
    for (const key of ['afV', 'vswr', 'cableLossDb', 'maxPowerW'] as const) {
      if (p[key] !== undefined) point[key] = p[key]
    }
    if (p.antennaModel !== undefined) point.antennaModel = p.antennaModel
    sorted.push(point)
  }
  sorted.sort(byFrequency)
  if (sorted.some((p, i) => i && p.freqMHz === sorted[i - 1].freqMHz)) return null
  return sorted
}

function sample(points: readonly AntennaPoint[], freqMHz: number, mode: InterpolationMode): AntennaPoint | null {
  let lo = 0
  let hi = points.length - 1
  if (freqMHz < points[lo].freqMHz || freqMHz > points[hi].freqMHz) return null
  while (lo <= hi) {
    const mid = Math.floor((lo + hi) / 2)
    const p = points[mid]
    if (p.freqMHz === freqMHz) return { ...p }
    if (freqMHz > p.freqMHz) lo = mid + 1
    else hi = mid - 1
  }
  const a = points[hi]
  const b = points[lo]
  // 拼接处两侧是独立的天线，不对型号或额定功率做插值。
  if (a.antennaModel !== b.antennaModel || a.maxPowerW !== b.maxPowerW) return null
  const axis = mode === 'log' ? Math.log10 : (f: number) => f
  const span = axis(b.freqMHz) - axis(a.freqMHz)
  if (!positive(span)) return null
  const t = (axis(freqMHz) - axis(a.freqMHz)) / span
  const mix = (x: number, y: number) => x * (1 - t) + y * t
  const point: AntennaPoint = { freqMHz, afH: mix(a.afH, b.afH) }
  for (const key of ['afV', 'vswr', 'cableLossDb'] as const) {
    if (a[key] !== undefined && b[key] !== undefined) point[key] = mix(a[key], b[key])
  }
  if (a.antennaModel !== undefined) point.antennaModel = a.antennaModel
  if (a.maxPowerW !== undefined) point.maxPowerW = a.maxPowerW
  return validPoint(point) ? point : null
}

// 雷达扫频共用一次校验和排序，禁止在证书频段外外推。
export function createCurveSampler(points: readonly AntennaPoint[], mode: InterpolationMode = 'log') {
  if (mode !== 'log' && mode !== 'linear') return null
  const sorted = sortedCurve(points)
  return sorted && ((freqMHz: number) => positive(freqMHz) ? sample(sorted, freqMHz, mode) : null)
}

export function interpolateCurve(points: readonly AntennaPoint[], freqMHz: number, mode: InterpolationMode = 'log') {
  return createCurveSampler(points, mode)?.(freqMHz) ?? null
}

interface Band { minMHz: number; maxMHz: number }
export interface AntennaSegment extends Band {
  antenna: {
    model: string
    points: readonly AntennaPoint[]
    maxPowerW?: number
    typicalNote?: string
  }
}

function validBand(b: Band) {
  return b && positive(b.minMHz, b.maxMHz) && b.minMHz <= b.maxMHz
}

export function buildSplicedAntennaPoints(segments: readonly AntennaSegment[], mode: InterpolationMode = 'log') {
  if (!Array.isArray(segments) || !segments.length || (mode !== 'log' && mode !== 'linear')) return null
  const points: AntennaPoint[] = []
  const spliceFreqsMHz: number[] = []
  const warnings: string[] = []
  for (const [i, segment] of segments.entries()) {
    if (!validBand(segment) || (i && segment.minMHz !== segments[i - 1].maxMHz)) return null
    const { antenna, minMHz, maxMHz } = segment
    if (!antenna || typeof antenna.model !== 'string' || !antenna.model.trim() ||
        (antenna.maxPowerW !== undefined && !positive(antenna.maxPowerW))) return null
    const curve = sortedCurve(antenna.points)
    if (!curve) return null
    const start = Math.max(minMHz, curve[0].freqMHz)
    const end = Math.min(maxMHz, curve[curve.length - 1].freqMHz)
    if (start > end) return null
    if (start !== minMHz || end !== maxMHz) warnings.push(antenna.model + ' 已截断至 ' + start + '–' + end + ' MHz')
    if (typeof antenna.typicalNote === 'string' && antenna.typicalNote) warnings.push(antenna.typicalNote)
    if (i) {
      spliceFreqsMHz.push(start)
      if (points.at(-1)?.freqMHz === start) points.pop()
    }
    const first = sample(curve, start, mode)
    const last = sample(curve, end, mode)
    if (!first || !last) return null
    const middle = curve.filter(p => p.freqMHz > start && p.freqMHz < end)
    for (const p of start === end ? [first] : [first, ...middle, last]) {
      points.push({ ...p, antennaModel: antenna.model, maxPowerW: antenna.maxPowerW ?? p.maxPowerW })
    }
  }
  return { points, spliceFreqsMHz, warnings }
}

export function groundReflectionFactor(
  freqMHz: number, distanceM: number, antennaHeightM: number, dutHeightM: number,
  rho: number, polarization: Polarization,
) {
  if (!positive(freqMHz, distanceM) || !nonNegative(antennaHeightM, dutHeightM, rho) || rho > 1 ||
      (polarization !== 'H' && polarization !== 'V')) return null
  if (rho === 0) return { rawFactor: 1, clampedFactor: 1, isDeepNull: false }
  const r1 = Math.hypot(distanceM, antennaHeightM - dutHeightM)
  const r2 = Math.hypot(distanceM, antennaHeightM + dutHeightM)
  if (!positive(r1, r2)) return null
  // 消去公共相位 e^(-jkR1)，V 的直射与反射分量分别乘对应的 cos²。
  const delta = 2 * Math.PI * freqMHz * 1e6 / SPEED_OF_LIGHT * (r2 - r1)
  if (!finite(delta)) return null
  const a = distanceM / r1
  const b = distanceM / r2
  const direct = polarization === 'H' ? a : a ** 3
  const reflected = polarization === 'H' ? -rho * b : rho * b ** 3
  const rawFactor = Math.hypot(direct + reflected * Math.cos(delta), reflected * Math.sin(delta))
  return { rawFactor, clampedFactor: Math.max(rawFactor, 0.1), isDeepNull: rawFactor < 0.15 }
}

export type SimulationModulation = 'CW' | 'AM80' | 'ISO_AUTO' | 'ISO_PM' | 'CUSTOM'
export interface TargetFieldSegment extends Band { targetFieldVPerM: number }
export interface PaSegment extends Band { ratedPowerW: number }
export type SimulationProbe = Pick<FieldProbeSpec, 'model' | 'minMHz' | 'maxMHz' | 'minVPerM' | 'maxVPerM'>

export interface PowerSimulationConfig {
  /** points 和 segments 二选一，均省略时使用 ISO 三段套装。 */
  points?: readonly AntennaPoint[]
  segments?: readonly AntennaSegment[]
  interpolation?: InterpolationMode
  distancesM?: readonly number[]
  polarizations?: readonly Polarization[]
  antennaHeightM?: number
  dutHeightM?: number
  rho?: number
  targetFieldVPerM?: number
  targetFieldSegments?: readonly TargetFieldSegment[]
  modulation?: SimulationModulation
  customModulation?: Modulation
  extraLossDb?: number
  marginDb?: number
  /** 选择电缆模型后替代导入的线损列，避免双计。 */
  cable?: { name: CableName; lengthM: number }
  includeVswr?: boolean
  paEnvelope?: readonly PaSegment[]
  fieldProbe?: SimulationProbe
}

export interface SimulationPoint {
  freqMHz: number
  antennaModel: string
  afDbPerM: number
  gainDbi: number
  totalLossDb: number
  targetFieldVPerM: number
  groundFactor: number
  rawGroundFactor: number
  isDeepNull: boolean
  isNearField: boolean
  nearFieldBoundaryM: number
  modulation: Modulation['type']
  dutyPercent: number | null
  cwPowerW: number
  cwPowerDbm: number
  averagePowerW: number
  pepPowerW: number
  pepPowerDbm: number
  recommendedPaW: number
  recommendedPaDbm: number
  paRatedW: number | null
  paMarginDb: number | null
  paExceeded: boolean
  antennaCwW: number
  antennaPepW: number
  antennaMaxPowerW: number | null
  antennaPowerExceeded: boolean
  peakFieldVPerM?: number
  probeFreqOutOfRange?: boolean
  probeFieldOutOfRange?: boolean
  probeExceeded?: boolean
}

export interface SimulationSeries {
  distanceM: number
  polarization: Polarization
  nearFieldUpperMHz: number
  points: SimulationPoint[]
}

export type WorstPoint = SimulationPoint & {
  distanceM: number
  polarization: Polarization
  paRecommendedW: number
  paForwardW: number
}

export interface SimulationSummary {
  worst: WorstPoint
  worstH: WorstPoint | null
  worstV: WorstPoint | null
  /** 超限数按各距离、各极化的明细行累计。 */
  paExceededCount: number
  maxPaDeficitDb: number
  maxPaDeficitW: number
  antennaPowerExceededCount: number
  probeFreqExceededCount: number
  probeFieldExceededCount: number
  probeMaxPeakFieldVPerM: number | null
  /** 全部序列中近场覆盖最广的上限，即最短距离的分界点。 */
  nearFieldUpperMHz: number
}

export interface PowerSimulationResult {
  conditions: {
    distancesM: readonly number[]
    antennaHeightM: number
    dutHeightM: number
    rho: number
    extraLossDb: number
    marginDb: number
    modulation: SimulationModulation
    includeVswr: boolean
    fieldProbe?: SimulationProbe
  }
  series: SimulationSeries[]
  spliceFreqsMHz: number[]
  summary: SimulationSummary
  warnings: string[]
}

function modulationAt(mode: SimulationModulation, freqMHz: number, custom?: Modulation): Modulation | null {
  switch (mode) {
    case 'CW': return { type: 'CW' }
    case 'CUSTOM': return custom ?? null
    case 'ISO_AUTO': return modulationAt(freqMHz <= 800 ? 'AM80' : 'ISO_PM', freqMHz)
    case 'AM80': return { type: 'AM', depthPercent: 80 }
    case 'ISO_PM': return { type: 'PM', ...ISO_GSM_PULSE, conservation: 'peak' }
    default: return null
  }
}

function validBands<T extends Band>(bands: readonly T[], value: (b: T) => number, allowOverlap = false) {
  if (!Array.isArray(bands)) return false
  for (const [i, b] of bands.entries()) {
    if (!validBand(b) || !positive(value(b)) || (!allowOverlap && i && b.minMHz < bands[i - 1].maxMHz)) return false
  }
  return true
}

// 相邻频段共用端点时，由新段接管，和天线切换规则一致。
function bandAt<T extends Band>(bands: readonly T[], f: number) {
  for (let i = bands.length - 1; i >= 0; i--) {
    if (f >= bands[i].minMHz && f <= bands[i].maxMHz) return bands[i]
  }
  return null
}

function paRatingAt(bands: readonly PaSegment[], f: number) {
  // 仅相接的两段仍在公共端点切换到新段。重叠段和单频点按最大额定值校核。
  let ending = 0
  let best = 0
  let startsHere = false
  let spansBoundary = false
  for (const { minMHz, maxMHz, ratedPowerW } of bands) {
    if (f < minMHz || f > maxMHz) continue
    if (f === maxMHz && minMHz < f) ending = Math.max(ending, ratedPowerW)
    else {
      if (f === minMHz && f < maxMHz) startsHere = true
      if (minMHz < f && f < maxMHz) spansBoundary = true
      best = Math.max(best, ratedPowerW)
    }
  }
  return (startsHere && !spansBoundary ? best : Math.max(best, ending)) || null
}

function worstPoint(p: SimulationPoint, { distanceM, polarization }: SimulationSeries): WorstPoint {
  return { ...p, distanceM, polarization, paRecommendedW: p.recommendedPaW, paForwardW: p.pepPowerW }
}

function summarize(series: SimulationSeries[], probeEnabled: boolean): SimulationSummary {
  const summary: SimulationSummary = {
    worst: worstPoint(series[0].points[0], series[0]), worstH: null, worstV: null,
    paExceededCount: 0, maxPaDeficitDb: 0, maxPaDeficitW: 0, antennaPowerExceededCount: 0,
    probeFreqExceededCount: 0, probeFieldExceededCount: 0, probeMaxPeakFieldVPerM: null,
    nearFieldUpperMHz: 0,
  }
  for (const s of series) {
    summary.nearFieldUpperMHz = Math.max(summary.nearFieldUpperMHz, s.nearFieldUpperMHz)
    const key = s.polarization === 'H' ? 'worstH' : 'worstV'
    for (const p of s.points) {
      const prev = summary[key]
      if (!prev || p.recommendedPaW > prev.recommendedPaW) {
        const worst = worstPoint(p, s)
        summary[key] = worst
        if (p.recommendedPaW > summary.worst.recommendedPaW) summary.worst = worst
      }
      if (p.paExceeded && p.paRatedW !== null && p.paMarginDb !== null) {
        summary.paExceededCount++
        summary.maxPaDeficitW = Math.max(summary.maxPaDeficitW, p.recommendedPaW - p.paRatedW)
        summary.maxPaDeficitDb = Math.max(summary.maxPaDeficitDb, -p.paMarginDb)
      }
      if (p.antennaPowerExceeded) summary.antennaPowerExceededCount++
      if (p.probeFreqOutOfRange) summary.probeFreqExceededCount++
      if (p.probeFieldOutOfRange) summary.probeFieldExceededCount++
      if (probeEnabled && p.peakFieldVPerM !== undefined) {
        summary.probeMaxPeakFieldVPerM = Math.max(summary.probeMaxPeakFieldVPerM ?? 0, p.peakFieldVPerM)
      }
    }
  }
  return summary
}

/** 按原始频点计算。分段场强必须覆盖所有采样点，功放缺段则保留未校核状态。 */
export function runPowerSimulation(config: PowerSimulationConfig = {}): PowerSimulationResult | null {
  if (!config || typeof config !== 'object') return null
  const {
    distancesM = [1], polarizations = ['H', 'V'], antennaHeightM = 1, dutHeightM = 1, rho = 0,
    targetFieldVPerM = 100, targetFieldSegments = [], modulation = 'ISO_AUTO', customModulation,
    extraLossDb = 1.5, marginDb = DEFAULT_MARGIN_DB, cable, includeVswr = true, paEnvelope = [],
    interpolation = 'log', fieldProbe,
  } = config
  if (fieldProbe !== undefined && (!validBand(fieldProbe) || typeof fieldProbe.model !== 'string' ||
      !fieldProbe.model.trim() || !nonNegative(fieldProbe.minVPerM) || !positive(fieldProbe.maxVPerM) ||
      fieldProbe.minVPerM > fieldProbe.maxVPerM)) return null
  if (!Array.isArray(distancesM) || !distancesM.length || new Set(distancesM).size !== distancesM.length ||
      !Array.isArray(polarizations) || !polarizations.length || new Set(polarizations).size !== polarizations.length ||
      !nonNegative(antennaHeightM, dutHeightM, rho, extraLossDb, marginDb) || rho > 1 ||
      !positive(targetFieldVPerM) || typeof includeVswr !== 'boolean' ||
      (cable !== undefined && (!cable || !positive(cable.lengthM))) ||
      !validBands(targetFieldSegments, b => b.targetFieldVPerM) ||
      !validBands(paEnvelope, b => b.ratedPowerW, true) ||
      (interpolation !== 'log' && interpolation !== 'linear') ||
      (config.points !== undefined && config.segments !== undefined)) return null

  const source = config.points === undefined
    ? buildSplicedAntennaPoints(config.segments === undefined ? ISO_11452_2_DEFAULT_KIT : config.segments, interpolation)
    : { points: sortedCurve(config.points), spliceFreqsMHz: [], warnings: [] }
  if (!source?.points) return null
  const warnings = new Set(source.warnings)
  const conditions: PowerSimulationResult['conditions'] = {
    distancesM: [...distancesM], antennaHeightM, dutHeightM, rho, extraLossDb, marginDb, modulation, includeVswr,
  }
  if (fieldProbe) {
    const { model, minMHz, maxMHz, minVPerM, maxVPerM } = fieldProbe
    conditions.fieldProbe = { model, minMHz, maxMHz, minVPerM, maxVPerM }
  }
  const series: SimulationSeries[] = []
  for (const distanceM of distancesM) {
    if (!positive(distanceM)) return null
    const nearFieldUpperMHz = SPEED_OF_LIGHT / (2 * Math.PI * distanceM) / 1e6
    if (!positive(nearFieldUpperMHz)) return null
    for (const polarization of polarizations) {
      if (polarization !== 'H' && polarization !== 'V') return null
      series.push({ distanceM, polarization, nearFieldUpperMHz, points: [] })
    }
  }

  for (const p of source.points) {
    const { freqMHz } = p
    const field = targetFieldSegments.length ? bandAt(targetFieldSegments, freqMHz)?.targetFieldVPerM : targetFieldVPerM
    const mod = modulationAt(modulation, freqMHz, customModulation)
    const wave = wavelength('MHz', freqMHz)
    const loss = cable ? cableLoss(cable.name, freqMHz, cable.lengthM)?.lossDb : p.cableLossDb ?? 0
    const mismatch = includeVswr && p.vswr !== undefined ? vswr('vswr', p.vswr)?.mismatchLossDb : 0
    if (field === undefined || !mod || !wave || loss === undefined || mismatch == null) return null
    const totalLossDb = extraLossDb + loss + mismatch
    const modUnit = modulationPower(1, mod)
    if (!modUnit) return null
    const peakFieldVPerM = field * modUnit.envelopeRatio
    if (!positive(peakFieldVPerM)) return null
    const probeFreqOutOfRange = !!fieldProbe && (freqMHz < fieldProbe.minMHz || freqMHz > fieldProbe.maxMHz)
    const probeFieldOutOfRange = !!fieldProbe && (field < fieldProbe.minVPerM || peakFieldVPerM > fieldProbe.maxVPerM)
    if (probeFreqOutOfRange && fieldProbe) {
      warnings.add(fieldProbe.model + ' 超出探头标称频段 / Outside probe band ' + fieldProbe.minMHz + '–' + fieldProbe.maxMHz + ' MHz')
    }
    if (probeFieldOutOfRange && fieldProbe) {
      warnings.add(fieldProbe.model + ' 目标或峰值超出探头量程 / Outside probe range ' + fieldProbe.minVPerM + '–' + fieldProbe.maxVPerM + ' V/m')
    }
    const paRatedW = paRatingAt(paEnvelope, freqMHz)
    const antennaMaxPowerW = p.maxPowerW ?? null
    if (paEnvelope.length && paRatedW === null) warnings.add('部分频点未配置功放额定功率，未校核功放。')
    if (antennaMaxPowerW === null) warnings.add('部分频点缺少天线耐受功率，未校核天线。')
    for (const { distanceM, polarization, points } of series) {
      const afDbPerM = polarization === 'V' ? p.afV ?? p.afH : p.afH
      const antenna = antennaParameters('afDbPerM', afDbPerM + AF_OFFSET_CORRECTION_DB, freqMHz)
      const ground = groundReflectionFactor(freqMHz, distanceM, antennaHeightM, dutHeightM, rho, polarization)
      if (!antenna || !ground) return null
      // 等效距离 d/F 使天线端口功率乘 1/F²。V1 immunityField 经 fieldPower 调用 modulationPower。
      const power = immunityField('VPerM', field, {
        distanceM: distanceM / ground.clampedFactor, gainDbi: antenna.dBi,
        cableLossDb: totalLossDb, modulation: mod, marginDb,
      })
      if (!power) return null
      const antennaPepW = power.inputW * power.peakRatio
      if (!positive(antennaPepW)) return null
      const paMarginDb = paRatedW === null ? null : 10 * (Math.log10(paRatedW) - Math.log10(power.recommendedW))
      const isNearField = distanceM < wave.nearFieldM
      if (isNearField) warnings.add('近场区仅作功放选型估算，正式试验请以 ISO 11452-2 替代法场强探头实测净功率校准曲线为准。')
      if (ground.isDeepNull) warnings.add('存在双径干涉深波谷，场强因子下限为 0.1。')
      if (power.warning) warnings.add(power.warning)
      points.push({
        freqMHz, antennaModel: p.antennaModel ?? '自定义天线', afDbPerM, gainDbi: antenna.dBi,
        totalLossDb, targetFieldVPerM: field, groundFactor: ground.clampedFactor, rawGroundFactor: ground.rawFactor,
        isDeepNull: ground.isDeepNull, isNearField, nearFieldBoundaryM: wave.nearFieldM,
        modulation: mod.type, dutyPercent: power.timing?.dutyPercent ?? null,
        cwPowerW: power.cwW, cwPowerDbm: power.cwDbm, averagePowerW: power.averageW,
        pepPowerW: power.pepW, pepPowerDbm: power.pepDbm,
        recommendedPaW: power.recommendedW, recommendedPaDbm: power.recommendedDbm,
        paRatedW, paMarginDb, paExceeded: paRatedW !== null && power.recommendedW > paRatedW,
        antennaCwW: power.inputW, antennaPepW, antennaMaxPowerW,
        peakFieldVPerM, probeFreqOutOfRange, probeFieldOutOfRange,
        probeExceeded: probeFreqOutOfRange || probeFieldOutOfRange,
        antennaPowerExceeded: antennaMaxPowerW !== null && Math.max(power.inputW, antennaPepW) > antennaMaxPowerW,
      })
    }
  }
  return { conditions, series, summary: summarize(series, !!fieldProbe), spliceFreqsMHz: source.spliceFreqsMHz, warnings: [...warnings] }
}

const csvColumns = [
  'freqMHz', 'antennaModel', 'afDbPerM', 'gainDbi', 'totalLossDb', 'targetFieldVPerM',
  'groundFactor', 'rawGroundFactor', 'isDeepNull', 'isNearField', 'nearFieldBoundaryM',
  'modulation', 'dutyPercent', 'cwPowerW', 'cwPowerDbm', 'averagePowerW', 'pepPowerW', 'pepPowerDbm',
  'recommendedPaW', 'recommendedPaDbm', 'paRatedW', 'paMarginDb', 'paExceeded',
  'antennaCwW', 'antennaPepW', 'antennaMaxPowerW', 'antennaPowerExceeded',
] as const satisfies readonly (keyof SimulationPoint)[]

const probeColumns = ['peakFieldVPerM', 'probeFreqOutOfRange', 'probeFieldOutOfRange', 'probeExceeded'] as const
// 保留 V2 报表下游使用的三个校核字段标识。
const zhHeaders = [
  '距离(m)', '极化', '频率(MHz)', '天线型号', '天线系数(dB/m)', '增益(dBi)', '总损耗(dB)', '目标场强(V/m)',
  '地面因子', '原始地面因子', '深波谷', '近场', '近场界限(m)', '调制', '占空比(%)',
  '连续波功率(W)', '连续波功率(dBm)', '平均功率(W)', '峰值包络功率(W)', '峰值包络功率(dBm)',
  '建议功放(W)', '建议功放(dBm)', '功放额定(W)', '功放余量(dB) paMarginDb', 'paExceeded 功放超限',
  '天线连续波(W)', '天线峰值(W)', '天线限值(W)', '天线超限 antennaPowerExceeded',
  '峰值场强(V/m)', '探头超频段', '探头超量程', '探头超限', '探头型号',
]

export function csvCell(value: string | number | boolean | null) {
  if (typeof value === 'number' && !finite(value)) return null
  if (value === null) return ''
  if (typeof value !== 'string') return String(value)
  const safe = /^\s*[=+\-@]/.test(value) ? "'" + value : value
  return /[",\r\n]/.test(safe) ? '"' + safe.replace(/"/g, '""') + '"' : safe
}

export function exportSimulationCsv(result: PowerSimulationResult, lang: 'zh' | 'en' = 'zh') {
  if (lang !== 'zh' && lang !== 'en') return null
  if (!result?.conditions || !Array.isArray(result.series) || !result.series.length ||
      !Array.isArray(result.warnings) || result.warnings.some(w => typeof w !== 'string')) return null
  const c = result.conditions
  if (!Array.isArray(c.distancesM) || !c.distancesM.every(d => positive(d)) ||
      !finite(c.antennaHeightM, c.dutHeightM, c.rho, c.extraLossDb, c.marginDb)) return null
  const lines = [
    '# ISO 11452-2 ALSE | d=' + c.distancesM.join('/') + ' m | ht=' + c.antennaHeightM +
      ' m | hr=' + c.dutHeightM + ' m | rho=' + c.rho,
    lang === 'zh' ? '# 调制=' + c.modulation + ' | 附加损耗=' + c.extraLossDb + ' dB | 余量=' + c.marginDb +
      ' dB | 计入失配=' + c.includeVswr :
      '# Modulation=' + c.modulation + ' | Extra loss=' + c.extraLossDb + ' dB | Margin=' + c.marginDb +
      ' dB | Mismatch=' + c.includeVswr,
    ...result.warnings.map(w => csvCell('# ' + w.replace(/[\r\n]+/g, ' '))),
    (lang === 'zh' ? zhHeaders : ['distanceM', 'polarization', ...csvColumns, ...probeColumns, 'probeModel']).join(','),
  ]
  for (const s of result.series) {
    if (!s || !positive(s.distanceM) || !Array.isArray(s.points) || !s.points.length) return null
    for (const p of s.points) {
      if (!p) return null
      const cells = [s.distanceM, s.polarization, ...csvColumns.map(key => p[key]),
        ...probeColumns.map(key => key !== 'peakFieldVPerM' && !c.fieldProbe ? null : p[key] ?? null),
        c.fieldProbe?.model ?? null]
      if (cells.some(v => v === undefined || (typeof v === 'number' && !finite(v)))) return null
      lines.push(cells.map(csvCell).join(','))
    }
  }
  return '\uFEFF' + lines.join('\r\n') + '\r\n'
}
