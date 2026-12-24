import { DEFAULT_IMPEDANCE, finite, positive } from './constants'

export type PowerUnit = 'W' | 'mW' | 'uW' | 'dBm' | 'dBW'
export type VoltageUnit = 'V' | 'mV' | 'uV' | 'dBV' | 'dBmV' | 'dBuV'
export type CurrentUnit = 'A' | 'mA' | 'uA' | 'dBA' | 'dBuA'
export type BasicUnit = PowerUnit | VoltageUnit | CurrentUnit

// API 用 u 表示 μ。线性电压、电流均为有效值，电阻性负载。
export function basicUnits(unit: BasicUnit, value: number, ohms: number = DEFAULT_IMPEDANCE) {
  if (!finite(value) || !positive(ohms)) return null
  const rootZ = Math.sqrt(ohms)
  let rootW: number
  switch (unit) {
    case 'W': rootW = Math.sqrt(value); break
    case 'mW': rootW = Math.sqrt(value / 1e3); break
    case 'uW': rootW = Math.sqrt(value / 1e6); break
    case 'dBm': rootW = 10 ** ((value - 30) / 20); break
    case 'dBW': rootW = 10 ** (value / 20); break
    case 'V': rootW = value / rootZ; break
    case 'mV': rootW = value / 1e3 / rootZ; break
    case 'uV': rootW = value / 1e6 / rootZ; break
    case 'dBV': rootW = 10 ** (value / 20) / rootZ; break
    case 'dBmV': rootW = 10 ** ((value - 60) / 20) / rootZ; break
    case 'dBuV': rootW = 10 ** ((value - 120) / 20) / rootZ; break
    case 'A': rootW = value * rootZ; break
    case 'mA': rootW = value / 1e3 * rootZ; break
    case 'uA': rootW = value / 1e6 * rootZ; break
    case 'dBA': rootW = 10 ** (value / 20) * rootZ; break
    case 'dBuA': rootW = 10 ** ((value - 120) / 20) * rootZ; break
    default: return null
  }
  const W = rootW ** 2
  const V = rootW * rootZ
  const A = rootW / rootZ
  if (!positive(W, V, A, W * 1e6, V * 1e6, A * 1e6)) return null
  const dBW = 10 * Math.log10(W)
  const dBV = 20 * Math.log10(V)
  const dBA = 20 * Math.log10(A)
  return {
    W, mW: W * 1e3, uW: W * 1e6, dBm: dBW + 30, dBW,
    V, mV: V * 1e3, uV: V * 1e6, dBV, dBmV: dBV + 60, dBuV: dBV + 120,
    A, mA: A * 1e3, uA: A * 1e6, dBA, dBuA: dBA + 120,
  }
}

export type RatioUnit = 'dB' | 'powerRatio' | 'amplitudeRatio'

export function dbRatios(unit: RatioUnit, value: number) {
  if (!finite(value) || (unit !== 'dB' && value <= 0)) return null
  let dB: number
  switch (unit) {
    case 'dB': dB = value; break
    case 'powerRatio': dB = 10 * Math.log10(value); break
    case 'amplitudeRatio': dB = 20 * Math.log10(value); break
    default: return null
  }
  const powerRatio = 10 ** (dB / 10)
  const amplitudeRatio = 10 ** (dB / 20)
  return positive(powerRatio, amplitudeRatio) ? { dB, powerRatio, amplitudeRatio } : null
}

/** 增益取正、衰减取负。 */
export function cascadeGain(stagesDb: readonly number[]) {
  if (!Array.isArray(stagesDb) || !stagesDb.length || !stagesDb.every(Number.isFinite)) return null
  return dbRatios('dB', stagesDb.reduce((sum, stage) => sum + stage, 0))
}
