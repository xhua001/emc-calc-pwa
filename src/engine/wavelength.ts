import { positive, SPEED_OF_LIGHT } from './constants'

export const MEDIA = { air: 1, PTFE: 2.1, 'FR-4': 4.4, Rogers: 3.48 } as const
export type FrequencyUnit = 'Hz' | 'kHz' | 'MHz' | 'GHz'
export type LengthUnit = 'm' | 'cm' | 'mm'

export function wavelength(unit: FrequencyUnit | LengthUnit, value: number, epsilonR = 1, apertureM?: number) {
  if (!positive(value, epsilonR) || (apertureM !== undefined && !positive(apertureM))) return null
  const phaseVelocity = SPEED_OF_LIGHT / Math.sqrt(epsilonR)
  let Hz: number
  switch (unit) {
    case 'Hz': Hz = value; break
    case 'kHz': Hz = value * 1e3; break
    case 'MHz': Hz = value * 1e6; break
    case 'GHz': Hz = value * 1e9; break
    case 'm': Hz = phaseVelocity / value; break
    case 'cm': Hz = phaseVelocity / value * 100; break
    case 'mm': Hz = phaseVelocity / value * 1000; break
    default: return null
  }
  const m = phaseVelocity / Hz
  const periodS = 1 / Hz
  const fraunhoferM = apertureM === undefined ? null : 2 * apertureM ** 2 / m
  if (!positive(Hz, Hz / 1e9, periodS, m / 20, m * 1000) || (fraunhoferM !== null && !positive(fraunhoferM))) return null
  return {
    Hz, kHz: Hz / 1e3, MHz: Hz / 1e6, GHz: Hz / 1e9,
    m, cm: m * 100, mm: m * 1000, phaseVelocity,
    halfM: m / 2, quarterM: m / 4, tenthM: m / 10, twentiethM: m / 20,
    nearFieldM: m / (2 * Math.PI), fraunhoferM, periodS,
  }
}
