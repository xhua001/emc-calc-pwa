import { CABLES, CABLE_WARNING, CONNECTORS, type CableName } from '../data/rfReference'
import { nonNegative, positive } from './constants'

export interface ConnectorFilter {
  frequencyMHz?: number
  impedanceOhm?: number
  powerW?: number
}

/** 对比参考功率，不把参考点外推为指定频率下的额定功率。 */
export function selectConnectors(filter: ConnectorFilter = {}) {
  if (!filter) return null
  const { frequencyMHz, impedanceOhm, powerW } = filter
  if ((frequencyMHz !== undefined && !positive(frequencyMHz)) ||
      (impedanceOhm !== undefined && !positive(impedanceOhm)) ||
      (powerW !== undefined && !nonNegative(powerW))) return null
  return CONNECTORS.filter(c =>
    (frequencyMHz === undefined || frequencyMHz <= c.maxGHz * 1000) &&
    (impedanceOhm === undefined || c.impedances.includes(impedanceOhm)) &&
    (powerW === undefined || powerW <= c.cwW))
}

export function cableLoss(name: CableName, frequencyMHz: number, lengthM: number) {
  const cable = CABLES.find(c => c.name === name)
  if (!cable || !positive(frequencyMHz, lengthM) || frequencyMHz > cable.maxGHz * 1000) return null
  const isLmr = cable.units === 'MHz/100ft'
  const f = isLmr ? frequencyMHz : frequencyMHz / 1000
  const dbPerM = (cable.a * Math.sqrt(f) + cable.b * f) / (isLmr ? 30.48 : 1)
  const lossDb = dbPerM * lengthM
  return positive(dbPerM, lossDb) ? { model: cable.model, dbPerM, lossDb, warning: CABLE_WARNING } : null
}

export function cableLength(name: CableName, frequencyMHz: number, lossDb: number) {
  const cable = cableLoss(name, frequencyMHz, 1)
  if (!cable || !positive(lossDb)) return null
  const lengthM = lossDb / cable.dbPerM
  return positive(lengthM) ? lengthM : null
}
