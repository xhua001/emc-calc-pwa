import { DEFAULT_IMPEDANCE, positive } from './constants'
import { fieldPower, type DriveOptions, type FieldPowerUnit } from './immunityModulation'

export interface CellOptions extends DriveOptions {
  heightM: number
  impedanceOhm?: number
  /** 无量纲电场修正系数 K，E = K · V / h。 */
  correctionK?: number
}

export function temGtem(unit: FieldPowerUnit, value: number, options: CellOptions) {
  if (!options) return null
  const { heightM, impedanceOhm = DEFAULT_IMPEDANCE, correctionK = 1 } = options
  if (!positive(heightM, heightM / 3, impedanceOhm, correctionK)) return null
  const result = fieldPower(unit, value, correctionK * Math.sqrt(impedanceOhm) / heightM, options)
  if (!result) return null
  const voltageV = Math.sqrt(result.inputW) * Math.sqrt(impedanceOhm)
  return positive(voltageV) ? { ...result, voltageV, maxEutHeightM: heightM / 3 } : null
}
