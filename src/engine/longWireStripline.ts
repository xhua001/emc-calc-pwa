import { basicUnits, type PowerUnit, type VoltageUnit } from './basicUnits'
import { DEFAULT_IMPEDANCE, finite, nonNegative, positive } from './constants'
import { fieldPower, type DriveOptions, type FieldPowerUnit } from './immunityModulation'
import { wavelength, type LengthUnit } from './wavelength'

export interface StriplineOptions extends DriveOptions {
  spacing: number
  spacingUnit?: LengthUnit
  impedanceOhm?: number
}

export function stripline(unit: FieldPowerUnit, value: number, options: StriplineOptions) {
  if (!options) return null
  const { spacing, spacingUnit = 'm', impedanceOhm = DEFAULT_IMPEDANCE } = options
  if (!positive(spacing, impedanceOhm)) return null
  let spacingM: number
  switch (spacingUnit) {
    case 'm': spacingM = spacing; break
    case 'cm': spacingM = spacing / 100; break
    case 'mm': spacingM = spacing / 1000; break
    default: return null
  }
  if (!positive(spacingM)) return null
  const result = fieldPower(unit, value, Math.sqrt(impedanceOhm) / spacingM, options)
  if (!result) return null
  const voltageV = result.VPerM * spacingM
  return positive(voltageV) ? { ...result, spacingM, voltageV } : null
}

/** 已知参考场强与实测场强时按单频点 ±6 dB 比较，线损只用于源与端接之间。 */
export function longWireCheck(
  unit: PowerUnit | VoltageUnit, value: number, referenceDbuvPerM: number,
  measuredDbuvPerM: number, systemLossDb = 0,
) {
  if (!finite(referenceDbuvPerM, measuredDbuvPerM) || !nonNegative(systemLossDb)) return null
  const input = basicUnits(unit, value)
  if (!input) return null
  const fromSource = ['W', 'mW', 'uW', 'dBm', 'dBW'].includes(unit)
  if (!fromSource && !['V', 'mV', 'uV', 'dBV', 'dBmV', 'dBuV'].includes(unit)) return null
  const source = fromSource ? input : basicUnits('dBm', input.dBm + systemLossDb)
  const load = fromSource ? basicUnits('dBm', input.dBm - systemLossDb) : input
  const rawDelta = measuredDbuvPerM - referenceDbuvPerM
  if (!source || !load || !finite(rawDelta)) return null
  // 十进制边界相减可能多出数个浮点尾数位，如 8.3 - 2.3。
  const deltaDb = Math.abs(Math.abs(rawDelta) - 6) <= 1e-12 ? Math.sign(rawDelta) * 6 : rawDelta
  const pass = Math.abs(deltaDb) <= 6
  return {
    sourceW: source.W, sourceDbm: source.dBm, loadV: load.V, loadDbuv: load.dBuV,
    deltaDb, pass, verdict: pass ? '合格' : '超差',
  }
}

export function electricalLength(lengthM: number, frequencyMHz: number, epsilonEff = 1) {
  const wave = wavelength('MHz', frequencyMHz, epsilonEff)
  if (!wave || !positive(lengthM)) return null
  const ratio = lengthM / wave.m
  const degrees = 360 * ratio
  if (!positive(ratio, degrees)) return null
  const region = lengthM < wave.twentiethM ? '电短线' : lengthM > wave.tenthM ? '长线' : '过渡区'
  return { wavelengthM: wave.m, ratio, degrees, region }
}
