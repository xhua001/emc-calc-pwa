import { DISTANCE_WARNING, EMISSION_REFERENCE } from '../data/standardsReference'
import { finite, positive } from './constants'

export const DISTANCE_PAIRS_M = [[10, 3], [3, 1], [30, 3]] as const
export const SLOPES_DB_PER_DECADE = [20, 40] as const

/** 10 dB 简化规则仅用于 3 m 与 10 m 互换。 */
export function distanceLimit(levelDbuvPerM: number, fromM: number, toM: number, slope: number | 'rounded10' = 20) {
  if (!finite(levelDbuvPerM) || !positive(fromM, toM)) return null
  let deltaDb: number
  if (slope === 'rounded10') {
    if (fromM === 10 && toM === 3) deltaDb = 10
    else if (fromM === 3 && toM === 10) deltaDb = -10
    else return null
  } else {
    if (!positive(slope)) return null
    deltaDb = slope * (Math.log10(fromM) - Math.log10(toM))
  }
  const targetDbuvPerM = levelDbuvPerM + deltaDb
  return finite(deltaDb, targetDbuvPerM) ? { deltaDb, targetDbuvPerM, warning: DISTANCE_WARNING } : null
}

export function emissionLimit(equipmentClass: 'A' | 'B', frequencyMHz: number, distanceM: 3 | 10) {
  if (!positive(frequencyMHz) || (distanceM !== 3 && distanceM !== 10)) return null
  // 低频段在前，交界点适用较低值。
  const row = EMISSION_REFERENCE.limits.find(r =>
    r.class === equipmentClass && frequencyMHz >= r.lowMHz && frequencyMHz <= r.highMHz)
  if (!row) return null
  return distanceM === 3 ? row.at3m : row.at10m
}
