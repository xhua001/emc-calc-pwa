import { DEFAULT_IMPEDANCE, positive } from './constants'
import { fieldPower, type DriveOptions, type FieldPowerUnit } from './immunityModulation'

/** 与 heightM 一起传入。对称 TEM 输入总高 H，其余模式输入芯板间距 h。 */
export const TEM_GTEM_PRESETS = {
  standard: { heightFactor: 1, correctionK: 1, powerFactor: 1 },
  arTem: { heightFactor: 0.5, correctionK: 1, powerFactor: 1 },
  arGtem: { heightFactor: 1, correctionK: 1, powerFactor: 1.08 },
} as const

export interface CellOptions extends DriveOptions {
  heightM: number
  heightFactor?: number
  impedanceOhm?: number
  /** 无量纲电场修正系数 K，E = K · V / h。 */
  correctionK?: number
  /** 达到相同场强所需的功率倍数。 */
  powerFactor?: number
}

export function temGtem(unit: FieldPowerUnit, value: number, options: CellOptions) {
  if (!options) return null
  const { heightM, heightFactor = 1, impedanceOhm = DEFAULT_IMPEDANCE, correctionK = 1, powerFactor = 1 } = options
  if (!positive(heightM, heightFactor, impedanceOhm, correctionK, powerFactor)) return null
  const gapM = heightM * heightFactor
  if (!positive(gapM / 3)) return null
  const fieldPerRootW = correctionK * Math.sqrt(impedanceOhm) / gapM / Math.sqrt(powerFactor)
  const result = fieldPower(unit, value, fieldPerRootW, options)
  if (!result) return null
  const voltageV = Math.sqrt(result.inputW) * Math.sqrt(impedanceOhm)
  return positive(voltageV) ? { ...result, voltageV, maxEutHeightM: gapM / 3 } : null
}
