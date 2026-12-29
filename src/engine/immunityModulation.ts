import { DEFAULT_MARGIN_DB, finite, nonNegative, positive } from './constants'

export type PulseTiming =
  | { dutyPercent: number }
  | { widthS: number; periodS: number }
  | { widthS: number; prfHz: number }

export type Modulation =
  | { type: 'CW' | 'FM' | 'FSK' | 'PSK' }
  | { type: 'AM'; depthPercent: number }
  | ({ type: 'PM'; conservation?: 'peak' | 'average' } & PulseTiming)
  | { type: 'PAPR'; paprDb: number }

export const AM_PRESETS = [80, 50, 100] as const
export type PowerBasis = 'cwW' | 'pepW' | 'averageW'

/** 只有占空比时，无法唯一确定脉宽和周期。 */
export function pulseTiming(input: PulseTiming) {
  if (!input || typeof input !== 'object') return null
  if ('dutyPercent' in input) {
    const { dutyPercent } = input
    if ('widthS' in input || 'periodS' in input || 'prfHz' in input ||
        !positive(dutyPercent, dutyPercent / 100) || dutyPercent > 100) return null
    return { dutyPercent, widthS: null, periodS: null, prfHz: null }
  }
  if ('periodS' in input && 'prfHz' in input) return null
  if (!positive('periodS' in input ? input.periodS : input.prfHz)) return null
  const { widthS } = input
  const periodS = 'periodS' in input ? input.periodS : 1 / input.prfHz
  const prfHz = 'prfHz' in input ? input.prfHz : 1 / periodS
  if (!positive(widthS, periodS, prfHz) || widthS > periodS) return null
  const dutyPercent = widthS / periodS * 100
  return positive(dutyPercent) ? { dutyPercent, widthS, periodS, prfHz } : null
}

/** PM 平均保持和自定义 PAPR 以 CW 为等效平均功率，余量只作用于选型。 */
export function modulationPower(
  watts: number, modulation: Modulation = { type: 'CW' },
  basis: PowerBasis = 'cwW', marginDb: number = DEFAULT_MARGIN_DB,
) {
  if (!positive(watts) || !nonNegative(marginDb)) return null
  let peakRatio = 1
  let averageRatio = 1
  let timing = null
  let warning = null
  switch (modulation?.type) {
    case 'CW': break
    case 'FM': case 'FSK': case 'PSK':
      warning = '滤波可能引起包络起伏，需额外预留峰均比。'
      break
    case 'AM': {
      if (!nonNegative(modulation.depthPercent) || modulation.depthPercent > 100) return null
      const m = modulation.depthPercent / 100
      peakRatio = (1 + m) ** 2
      averageRatio = 1 + m ** 2 / 2
      break
    }
    case 'PM': {
      timing = pulseTiming(modulation)
      if (!timing) return null
      const duty = timing.dutyPercent / 100
      if (modulation.conservation === 'average') peakRatio = 1 / duty
      else if (modulation.conservation === 'peak' || modulation.conservation === undefined) averageRatio = duty
      else return null
      break
    }
    case 'PAPR':
      if (!nonNegative(modulation.paprDb)) return null
      peakRatio = 10 ** (modulation.paprDb / 10)
      break
    default: return null
  }
  if (!positive(peakRatio, averageRatio)) return null
  let cwW: number
  switch (basis) {
    case 'cwW': cwW = watts; break
    case 'pepW': cwW = watts / peakRatio; break
    case 'averageW': cwW = watts / averageRatio; break
    default: return null
  }
  const pepW = cwW * peakRatio
  const averageW = cwW * averageRatio
  const papr = peakRatio / averageRatio
  const recommendedW = pepW * 10 ** (marginDb / 10)
  if (!positive(cwW, pepW, averageW, papr, recommendedW)) return null
  return {
    cwW, pepW, averageW, peakRatio, averageRatio, envelopeRatio: Math.sqrt(peakRatio),
    peakDb: 10 * Math.log10(peakRatio), averageDb: 10 * Math.log10(averageRatio),
    papr, paprDb: 10 * Math.log10(papr), timing, warning,
    cwDbm: 10 * Math.log10(cwW) + 30, pepDbm: 10 * Math.log10(pepW) + 30,
    averageDbm: 10 * Math.log10(averageW) + 30,
    marginDb, recommendedW, recommendedDbm: 10 * Math.log10(recommendedW) + 30,
    clippingWarning: '功放线性输出不足可能导致包络削顶，请核对峰值能力和压缩余量。',
  }
}

export type FieldPowerUnit = 'VPerM' | 'dBuVPerM' | 'W' | 'dBm'
export interface DriveOptions {
  cableLossDb?: number
  modulation?: Modulation
  marginDb?: number
}

/** 场强系数以负载处 1 W 为基准。W、dBm 输入均为线损之前的功放 CW 输出。 */
export function fieldPower(unit: FieldPowerUnit, value: number, fieldPerRootW: number, options: DriveOptions = {}) {
  if (!options) return null
  const { cableLossDb = 0, modulation, marginDb } = options
  if (!finite(value) || !positive(fieldPerRootW) || !nonNegative(cableLossDb)) return null
  const lossRatio = 10 ** (cableLossDb / 10)
  if (!positive(lossRatio)) return null
  let cwW: number
  switch (unit) {
    case 'VPerM':
      if (value <= 0) return null
      cwW = (value / fieldPerRootW) ** 2 * lossRatio
      break
    case 'dBuVPerM': cwW = (10 ** ((value - 120) / 20) / fieldPerRootW) ** 2 * lossRatio; break
    case 'W': cwW = value; break
    case 'dBm': cwW = 10 ** ((value - 30) / 10); break
    default: return null
  }
  const power = modulationPower(cwW, modulation, 'cwW', marginDb)
  const inputW = cwW / lossRatio
  const VPerM = Math.sqrt(inputW) * fieldPerRootW
  if (!power || !positive(inputW, VPerM)) return null
  return { ...power, inputW, VPerM, dBuVPerM: 20 * Math.log10(VPerM) + 120 }
}

export interface ImmunityOptions extends DriveOptions {
  distanceM: number
  gainDbi?: number
}

export function immunityField(unit: FieldPowerUnit, value: number, options: ImmunityOptions) {
  if (!options) return null
  const { distanceM, gainDbi = 0 } = options
  if (!positive(distanceM) || !finite(gainDbi)) return null
  return fieldPower(unit, value, Math.sqrt(30) * 10 ** (gainDbi / 20) / distanceM, options)
}

export interface ImmunityScaleInput {
  oldPowerW: number
  oldFieldVPerM?: number
  newFieldVPerM?: number
  oldDistanceM?: number
  newDistanceM?: number
}

function scaleRatio(before?: number, after?: number) {
  if (before === undefined && after === undefined) return 1
  if (before === undefined || after === undefined || !positive(before, after)) return null
  const ratio = after / before
  return positive(ratio) ? ratio : null
}

/** 天线增益不变，未变的场强或距离可成对省略。 */
export function scaleImmunityPower(input: ImmunityScaleInput) {
  if (!input || !positive(input.oldPowerW)) return null
  const { oldPowerW, oldFieldVPerM, newFieldVPerM, oldDistanceM, newDistanceM } = input
  if (oldFieldVPerM === undefined && oldDistanceM === undefined) return null
  const field = scaleRatio(oldFieldVPerM, newFieldVPerM)
  const distance = scaleRatio(oldDistanceM, newDistanceM)
  if (field === null || distance === null) return null
  const ratio = (field * distance) ** 2
  const newPowerW = oldPowerW * ratio
  if (!positive(ratio, newPowerW)) return null
  const fieldDeltaDb = 20 * Math.log10(field)
  const distanceDeltaDb = 20 * Math.log10(distance)
  return {
    oldPowerW, newPowerW, newPowerDbm: 10 * Math.log10(newPowerW) + 30,
    fieldDeltaDb, distanceDeltaDb, totalDeltaDb: fieldDeltaDb + distanceDeltaDb, ratio,
  }
}
