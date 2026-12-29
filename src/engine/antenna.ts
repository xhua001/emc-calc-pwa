import { DIPOLE_OFFSET_DB, EIRP_FIELD_OFFSET_DB, finite, nonNegative, positive, SPEED_OF_LIGHT } from './constants'

/** 50 Ω 系统。 */
export function antennaParameters(unit: 'afDbPerM' | 'dBi' | 'dBd' | 'areaM2', value: number, frequencyMHz: number) {
  if (!finite(value) || !positive(frequencyMHz)) return null
  const wavelengthM = SPEED_OF_LIGHT / 1e6 / frequencyMHz
  const areaAtUnity = wavelengthM ** 2 / (4 * Math.PI)
  if (!positive(areaAtUnity)) return null
  const offset = 20 * Math.log10(frequencyMHz) - 29.79
  let dBi: number
  switch (unit) {
    case 'afDbPerM': dBi = offset - value; break
    case 'dBi': dBi = value; break
    case 'dBd': dBi = value + DIPOLE_OFFSET_DB; break
    case 'areaM2':
      if (value <= 0) return null
      dBi = 10 * (Math.log10(value) - Math.log10(areaAtUnity))
      break
    default: return null
  }
  const gain = 10 ** (dBi / 10)
  const areaM2 = gain * areaAtUnity
  if (!positive(gain, areaM2)) return null
  return { dBi, dBd: dBi - DIPOLE_OFFSET_DB, gain, afDbPerM: offset - dBi, areaM2 }
}

export function receivedField(
  unit: 'receiverDbuv' | 'fieldDbuvPerM', value: number, afDbPerM: number,
  cableLossDb = 0, preampGainDb = 0,
) {
  if (!finite(value, afDbPerM, preampGainDb) || !nonNegative(cableLossDb)) return null
  const correction = afDbPerM + cableLossDb - preampGainDb
  const receiverDbuv = unit === 'receiverDbuv' ? value : value - correction
  const fieldDbuvPerM = unit === 'fieldDbuvPerM' ? value : value + correction
  if (!['receiverDbuv', 'fieldDbuvPerM'].includes(unit) || !finite(receiverDbuv, fieldDbuvPerM)) return null
  return { receiverDbuv, fieldDbuvPerM }
}

/** 自由空间远场，默认 1 m。始终使用未取整的 EIRP 常数。 */
export function radiatedPower(unit: 'eirpDbm' | 'erpDbm' | 'fieldDbuvPerM', value: number, distanceM = 1) {
  if (!finite(value) || !positive(distanceM)) return null
  const offset = EIRP_FIELD_OFFSET_DB - 20 * Math.log10(distanceM)
  let eirpDbm: number
  switch (unit) {
    case 'eirpDbm': eirpDbm = value; break
    case 'erpDbm': eirpDbm = value + DIPOLE_OFFSET_DB; break
    case 'fieldDbuvPerM': eirpDbm = value - offset; break
    default: return null
  }
  return { eirpDbm, erpDbm: eirpDbm - DIPOLE_OFFSET_DB, fieldDbuvPerM: eirpDbm + offset }
}

export interface AntennaBeamInput {
  distanceM?: number
  beamwidthDeg?: number
  spotSizeM?: number
}

/** 3 dB 全波束角与光斑直径。仅接受两个已知量。 */
export function antennaBeamCoverage(input: AntennaBeamInput) {
  if (!input) return null
  let { distanceM, beamwidthDeg, spotSizeM } = input
  if (distanceM !== undefined && !positive(distanceM)) return null
  if (spotSizeM !== undefined && !positive(spotSizeM)) return null
  if (beamwidthDeg === undefined) {
    if (distanceM === undefined || spotSizeM === undefined) return null
    beamwidthDeg = Math.atan(spotSizeM / distanceM / 2) * (360 / Math.PI)
  } else {
    if (!positive(beamwidthDeg) || beamwidthDeg >= 180) return null
    const diameterPerM = 2 * Math.tan(beamwidthDeg * (Math.PI / 360))
    if (!positive(diameterPerM)) return null
    if (distanceM === undefined && spotSizeM !== undefined) distanceM = spotSizeM / diameterPerM
    else if (spotSizeM === undefined && distanceM !== undefined) spotSizeM = distanceM * diameterPerM
    else return null
  }
  if (!positive(distanceM, spotSizeM, beamwidthDeg) || beamwidthDeg >= 180) return null
  return { distanceM, beamwidthDeg, spotSizeM }
}
