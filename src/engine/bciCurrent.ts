import { basicUnits, type BasicUnit, type CurrentUnit, type PowerUnit, type VoltageUnit } from './basicUnits'
import { finite, nonNegative, positive } from './constants'
import { modulationPower, type DriveOptions } from './immunityModulation'

export interface BciOptions extends DriveOptions { probeLossDb?: number }

/** 夹具两端各 50 Ω。电流按单个测量端口计算，插损含探头到测量端的传输损耗。 */
export function bciInjection(unit: BasicUnit | 'forwardW' | 'forwardDbm', value: number, options: BciOptions = {}) {
  if (!options) return null
  const { cableLossDb = 0, probeLossDb = 0, modulation, marginDb } = options
  if (!finite(value) || !nonNegative(probeLossDb, cableLossDb)) return null
  const loss = probeLossDb + cableLossDb
  let port
  if (unit === 'forwardW' || unit === 'forwardDbm') {
    if (unit === 'forwardW' && value <= 0) return null
    const dbm = unit === 'forwardW' ? 10 * Math.log10(value) + 30 : value
    port = basicUnits('dBm', dbm - loss)
  } else {
    port = basicUnits(unit, value)
  }
  if (!port) return null
  const power = modulationPower(port.W * 10 ** (loss / 10), modulation, 'cwW', marginDb)
  return power ? { port, forwardW: power.cwW, forwardDbm: power.cwDbm, power } : null
}

export type TransferUnit = 'ohm' | 'dBOhm'

export function transferImpedance(unit: TransferUnit, value: number) {
  if (!finite(value) || !['ohm', 'dBOhm'].includes(unit)) return null
  const ohm = unit === 'ohm' ? value : 10 ** (value / 20)
  return positive(ohm) ? { ohm, dBOhm: 20 * Math.log10(ohm) } : null
}

export interface ProbeOptions {
  transfer: { unit: TransferUnit; value: number }
  cableLossDb?: number
  preampGainDb?: number
}

/** 电压和功率是 50 Ω 接收机读数，电流为被测线束电流。 */
export function currentProbe(unit: VoltageUnit | PowerUnit | CurrentUnit, value: number, options: ProbeOptions) {
  if (!options?.transfer) return null
  const { transfer, cableLossDb = 0, preampGainDb = 0 } = options
  const zt = transferImpedance(transfer.unit, transfer.value)
  if (!zt || !nonNegative(cableLossDb) || !finite(preampGainDb)) return null
  const correction = cableLossDb - preampGainDb - zt.dBOhm
  const input = basicUnits(unit, value)
  if (!input) return null
  const fromCurrent = ['A', 'mA', 'uA', 'dBA', 'dBuA'].includes(unit)
  const receiver = fromCurrent ? basicUnits('dBuV', input.dBuA - correction) : input
  const current = fromCurrent ? input : basicUnits('dBuA', input.dBuV + correction)
  if (!receiver || !current) return null
  const { A, mA, uA, dBA, dBuA } = current
  return { A, mA, uA, dBA, dBuA, receiverDbuv: receiver.dBuV, receiverDbm: receiver.dBm, transfer: zt }
}
