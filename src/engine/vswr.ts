import { DEFAULT_IMPEDANCE, finite, nonNegative, positive } from './constants'

export type VswrUnit = 'vswr' | 'gamma' | 'returnLossDb' | 'mismatchLossDb' | 'reflectedPercent' | 'transmittedPercent'

/** 理想匹配的回波损耗、全反射的驻波比和失配损耗无有限值，单项置空。 */
export function vswr(unit: VswrUnit, value: number) {
  if (!nonNegative(value)) return null
  let gamma: number
  switch (unit) {
    case 'vswr':
      if (value < 1) return null
      gamma = (value - 1) / (value + 1)
      if (gamma === 1) return null
      break
    case 'gamma': gamma = value; break
    case 'returnLossDb':
      gamma = 10 ** (-value / 20)
      if (gamma === 0 || (value > 0 && gamma === 1)) return null
      break
    case 'mismatchLossDb':
      gamma = Math.sqrt(-Math.expm1(-value * Math.LN10 / 10))
      if (gamma === 1) return null
      break
    case 'reflectedPercent':
    case 'transmittedPercent':
      if (value > 100) return null
      gamma = Math.sqrt(unit === 'reflectedPercent' ? value / 100 : 1 - value / 100)
      if (value > 0 && value < 100 && (gamma === 0 || gamma === 1)) return null
      break
    default: return null
  }
  if (!nonNegative(gamma) || gamma > 1) return null
  const reflected = gamma ** 2
  const transmitted = 1 - reflected
  return {
    gamma, vswr: gamma === 1 ? null : (1 + gamma) / (1 - gamma),
    returnLossDb: gamma === 0 ? null : Math.abs(20 * Math.log10(gamma)),
    mismatchLossDb: gamma === 1 ? null : -10 * Math.log1p(-reflected) / Math.LN10,
    reflectedPercent: 100 * reflected, transmittedPercent: 100 * transmitted,
  }
}

/** 纯阻性负载，反射系数取幅值。理想匹配沿用 vswr 的空回波损耗。 */
export function vswrFromImpedance(loadOhm: number, sourceOhm: number = DEFAULT_IMPEDANCE) {
  if (!positive(loadOhm, sourceOhm)) return null
  const ratio = Math.max(loadOhm, sourceOhm) / Math.min(loadOhm, sourceOhm)
  const result = vswr('vswr', ratio)
  return result ? { ...result, vswr: ratio, loadOhm, sourceOhm } : null
}

export function directionalPower(unit: 'W' | 'dBm', forward: number, reverse: number) {
  if (!finite(forward, reverse) || !['W', 'dBm'].includes(unit) || reverse > forward) return null
  const forwardW = unit === 'W' ? forward : 10 ** ((forward - 30) / 10)
  const reverseW = unit === 'W' ? reverse : 10 ** ((reverse - 30) / 10)
  if (!positive(forwardW) || !nonNegative(reverseW) || (unit === 'dBm' && reverseW === 0)) return null
  const result = vswr('gamma', Math.sqrt(reverseW / forwardW))
  const netW = forwardW - reverseW
  if (!result || !nonNegative(netW)) return null
  return { ...result, forwardW, reverseW, netW, netDbm: netW === 0 ? null : 10 * Math.log10(netW) + 30 }
}
