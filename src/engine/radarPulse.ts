import { finite, nonNegative, positive } from './constants'
import {
  createCurveSampler, csvCell, runPowerSimulation,
  type AntennaPoint, type SimulationProbe,
} from './powerSimulation'

export interface RadarBand {
  minMHz: number
  maxMHz: number
  pointCount?: number
}

const lBand = { minMHz: 1200, maxMHz: 1400 }
const sBand = { minMHz: 2700, maxMHz: 3100 }
const pulse = { targetPeakFieldVPerM: 600, pulseWidthUs: 3, prfHz: 300 }

export const RADAR_PULSE_PRESETS = [
  { id: 'l-band', bands: [lBand], ...pulse },
  { id: 's-band', bands: [sBand], ...pulse },
  { id: 'ls-dual', bands: [lBand, sBand], ...pulse },
] as const

export interface RadarPulseConfig {
  bands: readonly RadarBand[]
  targetPeakFieldVPerM: number
  pulseWidthUs: number
  prfHz: number
  distanceM?: number
  antenna: { model?: string; points: readonly AntennaPoint[]; maxPowerW: number; typicalNote?: string }
  totalLossDb: number
  marginDb: number
  paPeakRatedW?: number
  fieldProbe?: SimulationProbe
  cwCalFieldVPerM?: number
}

export interface RadarPulsePoint {
  freqMHz: number
  afDbPerM: number
  gainDbi: number
  peakAntPowerW: number
  peakFwdPowerW: number
  peakFwdPowerDbm: number
  recommendedPaPeakW: number
  recommendedPaPeakDbm: number
  avgFwdPowerW: number
  avgFwdPowerDbm: number
  peakVoltage50OhmV: number
  cwCalPowerW: number | null
  paExceeded: boolean
  antennaAvgExceeded: boolean
  antennaPeakExceeded: boolean
  probeExceeded: boolean
  isNearField: boolean
}

export function runRadarPulseSimulation(config: RadarPulseConfig) {
  if (!config?.antenna || !Array.isArray(config.bands) || !config.bands.length) return null
  const { bands, targetPeakFieldVPerM, pulseWidthUs, prfHz, distanceM = 1, antenna,
    totalLossDb, marginDb, paPeakRatedW, fieldProbe, cwCalFieldVPerM } = config
  const { model = 'Custom', maxPowerW } = antenna
  if (!positive(targetPeakFieldVPerM, distanceM, maxPowerW, pulseWidthUs, prfHz) ||
      pulseWidthUs < 0.5 || pulseWidthUs > 100 || prfHz < 50 || prfHz > 10000 ||
      typeof model !== 'string' || !model.trim() || !nonNegative(totalLossDb, marginDb) ||
      (paPeakRatedW !== undefined && !positive(paPeakRatedW)) ||
      (cwCalFieldVPerM !== undefined && !positive(cwCalFieldVPerM))) return null

  const dutyCycle = pulseWidthUs * 1e-6 * prfHz
  if (!positive(dutyCycle) || dutyCycle > 1) return null
  const periodUs = 1e6 / prfHz
  const peakToAvgDb = -10 * Math.log10(dutyCycle)
  const cwScaleUpDb = cwCalFieldVPerM === undefined ? null :
    20 * (Math.log10(targetPeakFieldVPerM) - Math.log10(cwCalFieldVPerM))

  const sample = createCurveSampler(antenna.points)
  if (!sample) return null
  const sweep: AntennaPoint[] = []
  for (const band of bands) {
    if (!band || !positive(band.minMHz, band.maxMHz) || band.minMHz > band.maxMHz) return null
    const { minMHz, maxMHz, pointCount = minMHz === maxMHz ? 1 : 21 } = band
    if (!Number.isInteger(pointCount) || (minMHz === maxMHz ? pointCount !== 1 : pointCount < 2) ||
        sweep.length + pointCount > 100000 || minMHz < (sweep.at(-1)?.freqMHz ?? 0)) return null
    for (let i = 0; i < pointCount; i++) {
      const f = i === pointCount - 1 ? maxMHz : minMHz + (maxMHz - minMHz) * (i / (pointCount - 1))
      if (i === 0 && f === sweep.at(-1)?.freqMHz) continue
      const p = sample(f)
      if (!p) return null
      // totalLossDb 已包含整条链路的线损及失配。仅从曲线取 AF。
      sweep.push({ freqMHz: f, afH: p.afH, maxPowerW, antennaModel: model })
    }
  }

  // 直接峰值法按包络峰值场强求解一次，平均热功率再乘占空比。
  const sim = runPowerSimulation({
    points: sweep, distancesM: [distanceM], polarizations: ['H'], targetFieldVPerM: targetPeakFieldVPerM,
    modulation: 'CW', extraLossDb: totalLossDb, marginDb, fieldProbe,
  })
  if (!sim) return null
  const warnings = new Set(sim.warnings)
  if (typeof antenna.typicalNote === 'string') warnings.add(antenna.typicalNote)
  warnings.add('普通平均功率探头读数低于峰值 / Average meter reads below peak by ' + peakToAvgDb.toFixed(2) + ' dB')
  warnings.add('核对天线、接头脉冲耐受与瞬时耐压 / Verify pulse ratings and connector voltage limits.')
  if (cwScaleUpDb !== null) warnings.add('CW 外推须用宽带峰值功率计实测复核脉冲包络 / Verify CW scaling with a broadband peak power meter.')
  if (fieldProbe) warnings.add('请核对场强探头窄脉冲响应 / Verify probe response to short pulses.')
  const points: RadarPulsePoint[] = []
  for (const p of sim.series[0].points) {
    const avgFwdPowerW = p.cwPowerW * dutyCycle
    const avgAntPowerW = p.antennaCwW * dutyCycle
    const peakVoltage50OhmV = Math.sqrt(p.cwPowerW) * 10 // sqrt(2 × 50 Ω × P)
    const cwCalPowerW = cwCalFieldVPerM === undefined ? null :
      p.cwPowerW * (cwCalFieldVPerM / targetPeakFieldVPerM) ** 2
    if (!positive(avgFwdPowerW, avgAntPowerW, peakVoltage50OhmV) ||
        (cwCalPowerW !== null && !positive(cwCalPowerW))) return null
    const paExceeded = paPeakRatedW !== undefined && p.recommendedPaW > paPeakRatedW
    const antennaAvgExceeded = avgAntPowerW > maxPowerW
    if (paExceeded) warnings.add('功放额定峰值不足 / Insufficient PA peak rating.')
    if (antennaAvgExceeded) warnings.add('天线平均功率超限 / Antenna average power exceeded.')
    if (p.antennaPowerExceeded) warnings.add('天线峰值超过参考值 / Antenna peak exceeds reference rating.')
    points.push({
      freqMHz: p.freqMHz, afDbPerM: p.afDbPerM, gainDbi: p.gainDbi,
      peakAntPowerW: p.antennaCwW, peakFwdPowerW: p.cwPowerW, peakFwdPowerDbm: p.cwPowerDbm,
      recommendedPaPeakW: p.recommendedPaW, recommendedPaPeakDbm: p.recommendedPaDbm,
      avgFwdPowerW, avgFwdPowerDbm: 10 * Math.log10(avgFwdPowerW) + 30, peakVoltage50OhmV,
      cwCalPowerW, paExceeded, antennaAvgExceeded, antennaPeakExceeded: p.antennaPowerExceeded,
      probeExceeded: !!p.probeExceeded, isNearField: p.isNearField,
    })
  }
  const worst = points.reduce((a, b) => a.recommendedPaPeakW >= b.recommendedPaPeakW ? a : b)
  return {
    conditions: { targetPeakFieldVPerM, pulseWidthUs, prfHz, distanceM, totalLossDb, marginDb,
      antennaModel: model, maxPowerW, paPeakRatedW, fieldProbe: sim.conditions.fieldProbe, cwCalFieldVPerM },
    dutyCycle, periodUs, peakToAvgDb, cwScaleUpDb, points, worst, warnings: [...warnings],
  }
}

export type RadarPulseResult = NonNullable<ReturnType<typeof runRadarPulseSimulation>>

const columns = {
  freqMHz: '频率(MHz)', afDbPerM: '天线系数(dB/m)', gainDbi: '增益(dBi)', peakAntPowerW: '天线峰值(W)',
  peakFwdPowerW: '前向峰值(W)', peakFwdPowerDbm: '前向峰值(dBm)', recommendedPaPeakW: '建议功放峰值(W)',
  recommendedPaPeakDbm: '建议功放峰值(dBm)', avgFwdPowerW: '前向平均(W)', avgFwdPowerDbm: '前向平均(dBm)',
  peakVoltage50OhmV: '50Ω峰值电压(V)', cwCalPowerW: 'CW标定功率(W)', paExceeded: '功放超限',
  antennaAvgExceeded: '天线平均超限', antennaPeakExceeded: '天线峰值超限', probeExceeded: '探头超限', isNearField: '近场',
} satisfies Record<keyof RadarPulsePoint, string>

export function exportRadarPulseCsv(result: RadarPulseResult, lang: 'zh' | 'en' = 'zh') {
  if (!result?.conditions || !Array.isArray(result.points) || !result.points.length ||
      !['zh', 'en'].includes(lang)) return null
  const c = result.conditions
  const { dutyCycle, periodUs, peakToAvgDb, cwScaleUpDb } = result
  if (!finite(dutyCycle, periodUs, peakToAvgDb, cwScaleUpDb ?? 0) ||
      Object.values(c).some(v => typeof v === 'number' && !finite(v))) return null
  const keys = Object.keys(columns) as (keyof RadarPulsePoint)[]
  const lines = [
    '# Radar Pulse | ' + c.targetPeakFieldVPerM + ' V/m | d=' + c.distanceM + ' m | ' +
      c.pulseWidthUs + ' μs | ' + c.prfHz + ' Hz | D=' + dutyCycle + ' | T=' + periodUs + ' μs',
    '# Peak/Avg=' + peakToAvgDb + ' dB | Loss=' + c.totalLossDb + ' dB | Margin=' + c.marginDb +
      ' dB' + (cwScaleUpDb === null ? '' : ' | CW=' + c.cwCalFieldVPerM + ' V/m | ΔG=' + cwScaleUpDb + ' dB'),
    [...keys.map(k => lang === 'zh' ? columns[k] : k),
      ...(lang === 'zh' ? ['天线型号', '天线限值(W)', '功放额定峰值(W)', '探头型号'] :
        ['antennaModel', 'maxPowerW', 'paPeakRatedW', 'probeModel'])].join(','),
  ]
  for (const p of result.points) {
    if (!p || keys.some(k => p[k] === undefined || (typeof p[k] === 'number' && !finite(p[k])))) return null
    const row = keys.map(k => (k === 'probeExceeded' && !c.fieldProbe) ||
      (k === 'paExceeded' && c.paPeakRatedW === undefined) ? null : p[k])
    lines.push([...row, c.antennaModel, c.maxPowerW, c.paPeakRatedW ?? null, c.fieldProbe?.model ?? null].map(csvCell).join(','))
  }
  return '\uFEFF' + lines.join('\r\n') + '\r\n'
}
