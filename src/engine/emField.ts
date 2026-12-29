import { finite, FREE_SPACE_IMPEDANCE as Z, MU_0, positive } from './constants'
import { wavelength } from './wavelength'

export type MagneticUnit = 'APerM' | 'mAPerM' | 'uAPerM' | 'dBAPerM' | 'dBuAPerM' | 'Oe'
  | 'T' | 'mT' | 'uT' | 'nT' | 'pT' | 'dBpT' | 'G' | 'mG'
export type FieldUnit = MagneticUnit | 'VPerM' | 'dBuVPerM' | 'WPerM2' | 'mWPerCm2' | 'dBWPerM2' | 'dBmPerM2'

export const NEAR_FIELD_WARNING = '当前处于近场区，波阻抗不等于 377 Ω，E/H 换算结果仅作远场理论参考！'

/** 自由空间 B = μ₀H。单独换算磁场无需平面波假设。 */
export function magneticField(unit: MagneticUnit, value: number) {
  if (!finite(value)) return null
  let APerM: number
  switch (unit) {
    case 'APerM': APerM = value; break
    case 'mAPerM': APerM = value / 1e3; break
    case 'uAPerM': APerM = value / 1e6; break
    case 'dBAPerM': APerM = 10 ** (value / 20); break
    case 'dBuAPerM': APerM = 10 ** ((value - 120) / 20); break
    case 'Oe': APerM = value * (1000 / (4 * Math.PI)); break
    case 'T': APerM = value / MU_0; break
    case 'mT': APerM = value / 1e3 / MU_0; break
    case 'uT': APerM = value / 1e6 / MU_0; break
    case 'nT': APerM = value / 1e9 / MU_0; break
    case 'pT': APerM = value / 1e12 / MU_0; break
    case 'dBpT': APerM = 10 ** ((value - 240) / 20) / MU_0; break
    case 'G': APerM = value / 1e4 / MU_0; break
    case 'mG': APerM = value / 1e7 / MU_0; break
    default: return null
  }
  const T = APerM * MU_0
  const pT = T * 1e12
  if (!positive(APerM, APerM * 1e6, T, pT)) return null
  const dBAPerM = 20 * Math.log10(APerM)
  return {
    APerM, mAPerM: APerM * 1e3, uAPerM: APerM * 1e6, dBAPerM, dBuAPerM: dBAPerM + 120,
    Oe: APerM * (4 * Math.PI / 1000), T, mT: T * 1e3, uT: T * 1e6, nT: T * 1e9,
    pT, dBpT: 20 * Math.log10(pT), G: T * 1e4, mG: T * 1e7,
  }
}

export interface FieldLocation { frequencyMHz: number; distanceM: number }

/** 未提供测试位置时，isNearField 为 null，表示没有判定。 */
export function emField(unit: FieldUnit, value: number, location?: FieldLocation) {
  if (!finite(value)) return null
  let nearFieldM = null
  let isNearField = null
  if (location !== undefined) {
    if (!location || !positive(location.distanceM)) return null
    const wave = wavelength('MHz', location.frequencyMHz)
    if (!wave) return null
    nearFieldM = wave.nearFieldM
    isNearField = location.distanceM < nearFieldM
  }
  let magnetic
  switch (unit) {
    case 'VPerM': magnetic = magneticField('APerM', value / Z); break
    case 'dBuVPerM': magnetic = magneticField('APerM', 10 ** ((value - 120) / 20) / Z); break
    case 'WPerM2': magnetic = magneticField('APerM', Math.sqrt(value / Z)); break
    case 'mWPerCm2': magnetic = magneticField('APerM', Math.sqrt(value * (10 / Z))); break
    case 'dBWPerM2': magnetic = magneticField('APerM', 10 ** (value / 20) / Math.sqrt(Z)); break
    case 'dBmPerM2': magnetic = magneticField('APerM', 10 ** ((value - 30) / 20) / Math.sqrt(Z)); break
    default: magnetic = magneticField(unit, value)
  }
  if (!magnetic) return null
  const VPerM = Z * magnetic.APerM
  const WPerM2 = VPerM * magnetic.APerM
  if (!positive(VPerM, WPerM2, WPerM2 / 10)) return null
  const dBWPerM2 = 10 * Math.log10(WPerM2)
  return {
    ...magnetic, VPerM, dBuVPerM: 20 * Math.log10(VPerM) + 120,
    WPerM2, mWPerCm2: WPerM2 / 10, dBWPerM2, dBmPerM2: dBWPerM2 + 30,
    nearFieldM, isNearField, warning: isNearField ? NEAR_FIELD_WARNING : null,
  }
}
