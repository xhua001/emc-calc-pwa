import { describe, expect, it } from 'vitest'
import * as e from '../src/engine'

const am80 = { type: 'AM', depthPercent: 80 } as const
const clamp = { mode: 'voltage', value: 10, insertionLossDb: 6 } as const
const max = Number.MAX_VALUE
const min = Number.MIN_VALUE
const unknown = 'unknown' as never
const missing = null as never
const nonFinite = [NaN, Infinity, -Infinity]

function close(actual: number | null | undefined, expected: number, digits = 9) {
  expect(actual).toBeCloseTo(expected, digits)
}

describe('V3.1 PRD §3 验收算例', () => {
  it('1 · 3 m、60° 求光斑，再分别反求距离和全波束角', () => {
    const { spotSizeM } = e.antennaBeamCoverage({ distanceM: 3, beamwidthDeg: 60 })!
    close(spotSizeM, 3.464, 3)
    close(e.antennaBeamCoverage({ spotSizeM, beamwidthDeg: 60 })?.distanceM, 3)
    close(e.antennaBeamCoverage({ spotSizeM, distanceM: 3 })?.beamwidthDeg, 60)
  })

  it('2 · 1 Vrms 正弦波的峰值、峰峰值及整流平均值', () => {
    const r = e.sineWave('Vrms', 1)!
    close(r.Vpk, 1.4142, 4)
    close(r.Vpp, 2.8284, 4)
    close(r.Vavg, 0.9003, 4)
    for (const unit of ['Vpk', 'Vrms', 'Vavg', 'Vpp'] as const) {
      close(e.sineWave(unit, r[unit])?.Vrms, 1)
    }
  })

  it('3 · 150 Ω、10 V，插损 6 dB，等效电流为 10/150 A', () => {
    const r = e.emClamp150Power(clamp)!
    close(r.portW, 100 / 150)
    close(r.port.A, 10 / 150)
    close(r.forwardW, 2.654, 3)
    close(r.cwW, (100 / 150) * 10 ** 0.6)
    close(r.forwardDbm, 10 * Math.log10(r.cwW) + 30)
    close(e.emClamp150Power({ ...clamp, mode: 'current', value: 10 / 150 })?.forwardW, r.forwardW)
  })

  it('4 · 10–100 MHz 对数斜坡中点', () => {
    close(e.logFreqSlopeInterpolate(10, 10, 100, 30, 31.6228), 20, 2)
  })

  it('5 · 25 W 换场强、换距离及同时变化', () => {
    const field = { oldPowerW: 25, oldFieldVPerM: 10, newFieldVPerM: 100 }
    const distance = { oldPowerW: 25, oldDistanceM: 1, newDistanceM: 3 }
    const a = e.scaleImmunityPower(field)!
    const b = e.scaleImmunityPower(distance)!
    expect(a).toMatchObject({ oldPowerW: 25, newPowerW: 2500, ratio: 100, fieldDeltaDb: 20, distanceDeltaDb: 0 })
    expect(b).toMatchObject({ newPowerW: 225, ratio: 9, fieldDeltaDb: 0 })
    close(b.distanceDeltaDb, 9.54, 2)
    const both = e.scaleImmunityPower({ ...field, ...distance })!
    close(both.newPowerW, 22500)
    close(both.newPowerDbm, 10 * Math.log10(22500) + 30)
    close(both.totalDeltaDb, 20 + 20 * Math.log10(3))
  })

  it('6 · 50 Ω 系统接 75 Ω 负载，115.76 dBμV/m 对应约 0 dBm/m²', () => {
    const r = e.vswrFromImpedance(75)!
    expect(r).toMatchObject({ loadOhm: 75, sourceOhm: 50, vswr: 1.5, gamma: 0.2 })
    close(r.returnLossDb, 13.98, 2)
    close(r.mismatchLossDb, -10 * Math.log10(0.96))
    close(r.reflectedPercent, 4)
    close(r.transmittedPercent, 96)
    // 115.76 为手册保留两位小数的偏移，内部仍用 376.730313668 Ω。
    close(e.emField('dBuVPerM', 115.76)?.dBmPerM2, 0, 2)
    close(e.emField('dBmPerM2', 0)?.dBuVPerM, 115.76, 2)
  })
})

describe('波束几何与同增益缩放', () => {
  it('仅允许两个有效已知量，不补猜缺失参数', () => {
    for (const input of [missing, {}, { distanceM: 3 }, { beamwidthDeg: 60 }, { spotSizeM: 1 },
      { distanceM: 3, beamwidthDeg: 60, spotSizeM: 1 }]) {
      expect(e.antennaBeamCoverage(input)).toBeNull()
    }
    for (const n of [0, -1, ...nonFinite]) {
      expect(e.antennaBeamCoverage({ distanceM: n, beamwidthDeg: 60 })).toBeNull()
      expect(e.antennaBeamCoverage({ distanceM: 3, spotSizeM: n })).toBeNull()
      expect(e.antennaBeamCoverage({ spotSizeM: 1, beamwidthDeg: n })).toBeNull()
    }
    for (const n of [180, 181, 360]) expect(e.antennaBeamCoverage({ distanceM: 1, beamwidthDeg: n })).toBeNull()
    expect(e.antennaBeamCoverage({ distanceM: max, beamwidthDeg: 120 })).toBeNull()
    expect(e.antennaBeamCoverage({ distanceM: min, spotSizeM: max })).toBeNull()
  })

  it('升场强、缩短距离可抵消，合并倍率避免先平方溢出', () => {
    for (const factor of [10, 1e200]) {
      const r = e.scaleImmunityPower({
        oldPowerW: 25, oldFieldVPerM: 1, newFieldVPerM: factor, oldDistanceM: factor, newDistanceM: 1,
      })!
      close(r.newPowerW, 25)
      close(r.totalDeltaDb, 0)
    }
  })

  it('要求至少一对新旧参数，拒绝缺项、负数或倍率和结果溢出', () => {
    const valid = { oldPowerW: 1, oldDistanceM: 1, newDistanceM: 2 }
    for (const input of [missing, { oldPowerW: 1 }, { ...valid, oldPowerW: 0 }, { ...valid, oldFieldVPerM: 1 },
      { ...valid, newFieldVPerM: 1 }, { ...valid, newDistanceM: undefined }, { ...valid, oldDistanceM: 0 },
      { ...valid, newDistanceM: -2 }, { ...valid, oldFieldVPerM: -1, newFieldVPerM: -2 },
      { ...valid, oldPowerW: max }, { ...valid, newDistanceM: max }, { ...valid, newDistanceM: min }]) {
      expect(e.scaleImmunityPower(input)).toBeNull()
    }
  })

  it('缩小距离减少功率，显式传入非有限参数时不按省略处理', () => {
    const input = { oldPowerW: 25, oldDistanceM: 2, newDistanceM: 1 }
    const result = e.scaleImmunityPower(input)!
    close(result.newPowerW, 6.25)
    close(result.totalDeltaDb, -6.0206, 4)
    for (const n of nonFinite) {
      expect(e.scaleImmunityPower({ ...input, oldPowerW: n })).toBeNull()
      expect(e.scaleImmunityPower({ ...input, newDistanceM: n })).toBeNull()
      expect(e.scaleImmunityPower({ ...input, oldFieldVPerM: n, newFieldVPerM: 10 })).toBeNull()
    }
  })
})

describe('基础换算、阻抗与周期', () => {
  it('dB 增量区分功率和幅度，支持衰减及零增量', () => {
    expect(e.applyDbDelta('power', 2, 20)).toEqual({ baseValue: 2, deltaDb: 20, newValue: 200, ratio: 100 })
    close(e.applyDbDelta('amplitude', 2, 20)?.newValue, 20)
    close(e.applyDbDelta('amplitude', 10, -20)?.newValue, 1)
    close(e.applyDbDelta('power', 10, -20)?.newValue, 0.1)
    close(e.applyDbDelta('power', 1, 0)?.ratio, 1)
    close(e.sineWave('Vrms', 1e-6)?.Vpp, 2 * Math.SQRT2 * 1e-6, 15)
  })

  it('Ω 与 dBΩ 互算，与原有传输阻抗一致', () => {
    for (const ohm of [0.1, 1, 50, 75, 150]) {
      const r = e.impedanceDbOhm('ohm', ohm)!
      close(r.dBOhm, 20 * Math.log10(ohm))
      close(e.impedanceDbOhm('dBOhm', r.dBOhm)?.ohm, ohm)
      expect(e.transferImpedance('ohm', ohm)).toEqual(r)
    }
  })

  it('纯阻性负载互换不影响 VSWR，理想匹配仅回波损耗置空', () => {
    close(e.vswrFromImpedance(50, 75)?.vswr, 1.5)
    close(e.vswrFromImpedance(max, max / 2)?.vswr, 2)
    expect(e.vswrFromImpedance(75, 75)).toMatchObject({ vswr: 1, gamma: 0, returnLossDb: null, transmittedPercent: 100 })
    expect(e.vswrFromImpedance(max, min)).toBeNull()
  })

  it('周期由频率决定，包含介质中波长反算', () => {
    const wave = e.wavelength('MHz', 100, 4)!
    close(wave.periodS * 1e9, 10)
    close(e.wavelength('mm', wave.mm, 4)!.periodS * 1e9, 10)
    close(e.wavelength('GHz', 2)!.periodS * 1e12, 500)
    close(e.wavelength('Hz', 1)?.periodS, 1)
    expect(e.wavelength('Hz', min)).toBeNull()
  })

  it('功率密度对数与线性往返，并保留近场告警', () => {
    const r = e.emField('dBmPerM2', -10, { frequencyMHz: 1, distanceM: 3 })!
    close(r.WPerM2, 1e-4, 12)
    close(r.dBWPerM2, -40)
    close(e.emField('VPerM', r.VPerM)?.dBmPerM2, -10)
    close(e.emField('WPerM2', 1)?.dBmPerM2, 30)
    expect(r.isNearField).toBe(true)
    expect(r.warning).toBe(e.NEAR_FIELD_WARNING)
    expect(e.emField('dBmPerM2', max)).toBeNull()
    expect(e.emField('dBmPerM2', -max)).toBeNull()
  })

  it('非法单位、非正线性值和上下溢均返回 null', () => {
    for (const n of [0, -1, ...nonFinite]) {
      expect(e.sineWave('Vpk', n)).toBeNull()
      expect(e.applyDbDelta('power', n, 0)).toBeNull()
      expect(e.impedanceDbOhm('ohm', n)).toBeNull()
      expect(e.vswrFromImpedance(n)).toBeNull()
      expect(e.vswrFromImpedance(50, n)).toBeNull()
    }
    expect(e.sineWave(unknown, 1)).toBeNull()
    expect(e.sineWave('Vpk', max)).toBeNull()
    expect(e.sineWave('Vpp', min)).toBeNull()
    expect(e.impedanceDbOhm(unknown, 1)).toBeNull()
    expect(e.applyDbDelta(unknown, 1, 10)).toBeNull()
    expect(e.applyDbDelta('power', max, 10)).toBeNull()
    for (const n of [max, -max, ...nonFinite]) {
      expect(e.applyDbDelta('amplitude', 1, n)).toBeNull()
      expect(e.impedanceDbOhm('dBOhm', n)).toBeNull()
    }
  })
})

describe('150 Ω 注入、TEM/GTEM 与限值插值', () => {
  it('插损和线损各加一次，AM 80% 只放大 3.24 倍，余量只用于选型', () => {
    const r = e.emClamp150Power({ ...clamp, cableLossDb: 4, modulation: am80, marginDb: 10 })!
    close(r.cwW, 100 / 150 * 10)
    close(r.pepW, r.cwW * 3.24)
    close(r.power.peakDb, 5.11, 2)
    close(r.recommendedW, r.pepW * 10)
    close(e.emClamp150Power({ mode: 'current', value: 0.1, insertionLossDb: 0 })?.portW, 1.5)
    close(e.bciInjection('A', 0.1)?.port.W, 0.5)
  })

  it('拒绝无效注入模式、损耗、余量、调制和极端功率', () => {
    expect(e.emClamp150Power(missing)).toBeNull()
    expect(e.emClamp150Power({ ...clamp, mode: unknown })).toBeNull()
    expect(e.emClamp150Power({ ...clamp, modulation: { type: 'AM', depthPercent: 101 } })).toBeNull()
    for (const n of [0, -1, min, max, ...nonFinite]) expect(e.emClamp150Power({ ...clamp, value: n })).toBeNull()
    for (const n of [-1, max, ...nonFinite]) {
      expect(e.emClamp150Power({ ...clamp, insertionLossDb: n })).toBeNull()
      expect(e.emClamp150Power({ ...clamp, cableLossDb: n })).toBeNull()
      expect(e.emClamp150Power({ ...clamp, marginDb: n })).toBeNull()
    }
  })

  it('标准模式保持旧结果，对称 TEM 取总高一半作为芯板间距', () => {
    const base = e.temGtem('VPerM', 100, { heightM: 0.5 })!
    close(base.cwW, 50)
    expect(e.temGtem('VPerM', 100, { heightM: 0.5, ...e.TEM_GTEM_PRESETS.standard })).toEqual(base)
    expect(e.temGtem('VPerM', 100, { heightM: 1, ...e.TEM_GTEM_PRESETS.arTem })).toEqual(base)
    close(base.maxEutHeightM, 0.5 / 3)
  })

  it('GTEM 功率修正适用于调制和线损，可由功放 W 及 dBm 反算', () => {
    const options = { heightM: 0.5, ...e.TEM_GTEM_PRESETS.arGtem, modulation: am80, cableLossDb: 10 }
    const r = e.temGtem('VPerM', 100, options)!
    close(r.inputW, 50 * 1.08)
    close(r.cwW, 540)
    close(r.pepW, 540 * 3.24)
    close(e.temGtem('W', 540, options)?.VPerM, 100)
    close(e.temGtem('dBm', r.cwDbm, options)?.VPerM, 100)
    close(e.temGtem('dBuVPerM', 160, { heightM: 0.5, powerFactor: 2 })?.cwW, 100)
    for (const n of [0, -1, ...nonFinite]) {
      expect(e.temGtem('W', 1, { heightM: 1, powerFactor: n })).toBeNull()
      expect(e.temGtem('W', 1, { heightM: 1, heightFactor: n })).toBeNull()
    }
  })

  it('可降坡、负限值、两端点及极宽频段均可插值', () => {
    expect(e.logFreqSlopeInterpolate(1, 10, 100, -30, 1)).toBe(10)
    expect(e.logFreqSlopeInterpolate(1, 10, 100, -30, 100)).toBe(-30)
    close(e.logFreqSlopeInterpolate(1, 10, 100, -30, 10), -10)
    close(e.logFreqSlopeInterpolate(1e-200, 0, 1e200, 20, 1), 10)
    const midpoint = e.logFreqSlopeInterpolate(1, -max, 100, max, 10)
    expect(midpoint).not.toBeNull()
    close(midpoint! / max, 0)
  })

  it('禁止外推、倒置或退化的频段和非有限参数', () => {
    for (const n of [0, -1, 9.999, 100.001, ...nonFinite]) {
      expect(e.logFreqSlopeInterpolate(10, 10, 100, 30, n)).toBeNull()
    }
    expect(e.logFreqSlopeInterpolate(0, 1, 2, 3, 1)).toBeNull()
    expect(e.logFreqSlopeInterpolate(2, 1, 2, 3, 2)).toBeNull()
    expect(e.logFreqSlopeInterpolate(3, 1, 2, 3, 2)).toBeNull()
    for (const n of nonFinite) {
      expect(e.logFreqSlopeInterpolate(n, 1, 2, 3, 1)).toBeNull()
      expect(e.logFreqSlopeInterpolate(1, n, 2, 3, 2)).toBeNull()
      expect(e.logFreqSlopeInterpolate(1, 1, n, 3, 1)).toBeNull()
      expect(e.logFreqSlopeInterpolate(1, 1, 2, n, 1)).toBeNull()
    }
  })
})

describe('抗扰度标准、SI 词头与工程换算', () => {
  it('辐射 6 项、传导 5 项，保留版次、行业筛选及双语参数', () => {
    const radiated = e.RADIATED_IMMUNITY_STANDARDS
    const conducted = e.CONDUCTED_IMMUNITY_STANDARDS
    expect(radiated.map(r => r.standard)).toEqual([
      'IEC 61000-4-3 Ed 4.0', 'MIL-STD-461 E/F/G RS103', 'MIL-STD-464C',
      'RTCA/DO-160 Sec 20.5', 'ISO 11451-2:2015', 'ISO 11452-2:2019',
    ])
    expect(conducted.map(r => r.standard)).toEqual([
      'IEC 61000-4-6:2013', 'MIL-STD-461D CS114', 'MIL-STD-461E/F/G CS114',
      'RTCA/DO-160 Sec 20.4', 'ISO 11452-4:2011',
    ])
    const rows = [...radiated, ...conducted]
    expect(new Set(rows.map(r => r.industry))).toEqual(new Set(['commercial', 'military', 'automotive', 'aviation']))
    for (const lang of ['zh', 'en'] as const) {
      for (const r of rows) {
        expect(r.industryLabel).toEqual(e.IMMUNITY_INDUSTRIES[r.industry])
        for (const text of [r.industryLabel, r.scope, r.frequency, r.level, r.modulation, r.calibration]) {
          expect(text[lang].trim()).not.toBe('')
        }
      }
      for (const r of radiated) expect(r.distance[lang].trim()).not.toBe('')
      expect(radiated[0].calibration[lang]).toContain('1.8')
      expect(radiated[4].distance[lang]).toContain('0.5 m')
      expect(conducted[1].frequency[lang]).toContain('400 MHz')
      expect(conducted[2].frequency[lang]).toContain('4 kHz')
      expect(conducted[4].calibration[lang]).toContain('TWC')
    }
  })

  it('20 个词头有序且符号区分大小写', () => {
    expect(e.SI_PREFIXES.map(p => p.exponent)).toEqual([24, 21, 18, 15, 12, 9, 6, 3, 2, 1, -1, -2, -3, -6, -9, -12, -15, -18, -21, -24])
    expect(e.SI_PREFIXES.map(p => p.symbol).join(' ')).toBe('Y Z E P T G M k h da d c m μ n p f a z y')
    expect(e.SI_PREFIXES[0].name).toBe('yotta')
    expect(e.SI_PREFIXES.at(-1)?.name).toBe('yocto')
  })

  const conversions = [
    ['length', 'in', 'm', 1, 0.0254], ['length', 'ft', 'm', 1, 0.3048],
    ['length', 'yd', 'm', 1, 0.9144], ['length', 'yd', 'in', 1, 36],
    ['area', 'in2', 'm2', 1, 0.00064516], ['area', 'ft2', 'm2', 1, 0.09290304],
    ['area', 'ft2', 'in2', 1, 144], ['mass', 'lb', 'kg', 1, 0.45359237],
    ['pressure', 'psi', 'Pa', 1, 6894.75729316836], ['pressure', 'kPa', 'Pa', 1, 1000],
    ['pressure', 'psi', 'kPa', 1, 6.89475729316836], ['power', 'hp', 'W', 1, 745.69987158227],
    ['temperature', 'F', 'C', 32, 0], ['temperature', 'C', 'F', 100, 212],
    ['temperature', 'C', 'F', -40, -40],
  ] as const

  for (const [category, from, to, value, expected] of conversions) {
    it(`${category} · ${value} ${from} ↔ ${expected} ${to}`, () => {
      close(e.convertEngineeringUnit(category, from, to, value), expected)
      close(e.convertEngineeringUnit(category, to, from, expected), value)
      expect(e.convertEngineeringUnit(category, from, from, value)).toBe(value)
    })
  }

  it('拒绝跨类别、未知单位、非有限值和结果溢出', () => {
    expect(Object.keys(e.ENGINEERING_UNIT_CONVERSIONS)).toHaveLength(6)
    expect(e.convertEngineeringUnit('length', 'm', 'kg', 1)).toBeNull()
    expect(e.convertEngineeringUnit('area', 'ft', 'm2', 1)).toBeNull()
    expect(e.convertEngineeringUnit('power', unknown, unknown, 1)).toBeNull()
    expect(e.convertEngineeringUnit(unknown, 'm', 'm', 1)).toBeNull()
    expect(e.convertEngineeringUnit('mass', 'toString' as never, 'kg', 1)).toBeNull()
    expect(e.convertEngineeringUnit('power', 'hp', 'W', max)).toBeNull()
    expect(e.convertEngineeringUnit('temperature', 'C', 'F', max)).toBeNull()
    expect(e.convertEngineeringUnit('length', 'in', 'm', min)).toBeNull()
    for (const n of nonFinite) expect(e.convertEngineeringUnit('temperature', 'C', 'F', n)).toBeNull()
  })
})
