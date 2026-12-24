import { describe, expect, it } from 'vitest'
import * as e from '../src/engine'

const am80 = { type: 'AM', depthPercent: 80 } as const
const pm10 = { type: 'PM', dutyPercent: 10 } as const
const invalid = 'unknown' as never
const max = Number.MAX_VALUE
const min = Number.MIN_VALUE
const nonFinite = [NaN, Infinity, -Infinity]
const missing = null as never

function close(actual: number | null | undefined, expected: number, digits = 9) {
  expect(actual).toBeCloseTo(expected, digits)
}

function checkFinite(value: unknown) {
  if (typeof value === 'number') expect(Number.isFinite(value)).toBe(true)
  if (value && typeof value === 'object') Object.values(value).forEach(checkFinite)
}

describe('PRD §5 六组验收算例', () => {
  it('1 · 0 dBm，50 Ω 和 75 Ω', () => {
    const result = e.basicUnits('dBm', 0)!
    close(result.dBuV, 106.99, 2)
    close(result.V, 0.2236, 4)
    close(result.mW, 1)
    close(e.basicUnits('dBm', 0, 75)?.dBuV, 108.75, 2)
  })

  it('2 · 80% AM，峰值电压和功率的 dB 增量相同', () => {
    const result = e.modulationPower(100, am80)!
    close(result.pepW, 324)
    close(result.averageW, 132)
    close(result.peakDb, 5.11, 2)
    close(result.averageDb, 1.21, 2)
    close(result.paprDb, 3.90, 2)
    close(result.envelopeRatio, 1.8)
    close(20 * Math.log10(result.envelopeRatio), result.peakDb)
  })

  it('3 · 10% PM，峰值保持', () => {
    const result = e.modulationPower(100, pm10)!
    close(result.pepW, 100)
    close(result.averageW, 10)
    close(result.averageDb, -10)
  })

  it('4 · 远场磁场与磁感应强度，1 MHz、3 m 显式警告', () => {
    const result = e.emField('dBuVPerM', 100, { frequencyMHz: 1, distanceM: 3 })!
    close(result.dBuAPerM, 48.48, 2)
    close(result.dBuVPerM - result.dBuAPerM, 51.52, 2)
    close(result.dBpT, 50.46, 2)
    close(result.nearFieldM, 47.7, 1)
    expect(result.isNearField).toBe(true)
    expect(result.warning).toContain('近场区')
  })

  it('5 · 10 m 到 3 m 按 20 dB/dec 外推', () => {
    const result = e.distanceLimit(40, 10, 3)!
    close(result.targetDbuvPerM, 50.46, 2)
    close(result.deltaDb, 10.4575749056)
  })

  it('6 · 100 MHz 自由空间特征尺寸', () => {
    const result = e.wavelength('MHz', 100)!
    close(result.m, 3, 2)
    close(result.quarterM, 0.75, 2)
    close(result.twentiethM, 0.15, 2)
    close(result.nearFieldM, 0.48, 2)
  })
})

describe('1 · 基础换算及显示', () => {
  it.each([50, 75, 121])('%i Ω 全部 16 个单位可逆', ohms => {
    const result = e.basicUnits('W', 2, ohms)!
    close(result.V, Math.sqrt(2 * ohms))
    close(result.A, Math.sqrt(2 / ohms))
    close(result.dBuV - result.dBuA, 20 * Math.log10(ohms))
    close(result.dBm - result.dBW, 30)
    expect(Object.keys(result)).toHaveLength(16)
    for (const unit of Object.keys(result) as e.BasicUnit[]) {
      close(e.basicUnits(unit, result[unit], ohms)?.W, 2)
    }
  })

  it('功率比、幅度比、多级增益', () => {
    close(e.dbRatios('powerRatio', 100)?.dB, 20)
    close(e.dbRatios('amplitudeRatio', 0.1)?.dB, -20)
    close(e.dbRatios('dB', 0)?.powerRatio, 1)
    close(e.cascadeGain([30, -6, -4])?.amplitudeRatio, 10)
    expect(e.cascadeGain([])).toBeNull()
    expect(e.cascadeGain([10, NaN])).toBeNull()
    expect(e.cascadeGain([max, max])).toBeNull()
  })

  it('无效单位、阻抗及非正线性量', () => {
    for (const value of [0, -1, max]) expect(e.basicUnits('W', value)).toBeNull()
    for (const unit of ['V', 'A'] as const) {
      for (const value of [0, -1, min, max]) expect(e.basicUnits(unit, value)).toBeNull()
    }
    expect(e.basicUnits(invalid, 1)).toBeNull()
    expect(e.basicUnits('V', 1, 0)).toBeNull()
    expect(e.dbRatios(invalid, 1)).toBeNull()
    expect(e.dbRatios('powerRatio', 0)).toBeNull()
    expect(e.dbRatios('dB', max)).toBeNull()
  })

  it('舍入仅用于显示，科学计数法和负零', () => {
    expect(e.formatNumber(3)).toBe('3.00')
    expect(e.formatNumber(0.12356, 3)).toBe('0.124')
    expect(e.formatNumber(-0.00001, 4)).toBe('0.0000')
    expect(e.formatNumber(0.0000321, 4, true)).toBe('3.2100e-5')
    expect(e.formatNumber(1, 5 as never)).toBeNull()
    expect(e.formatNumber(1, 2, missing)).toBeNull()
  })
})

describe('2 · 抗扰度与调制', () => {
  const options = { distanceM: 3, gainDbi: 10, cableLossDb: 3, modulation: am80 }
  it('从功放输出扣除线损，功率余量只加到选型值', () => {
    const result = e.immunityField('W', 100, options)!
    close(result.inputW, 100 / 10 ** 0.3)
    close(result.VPerM, Math.sqrt(300 * result.inputW) / 3)
    close(result.recommendedW, 324 * 10 ** 0.3)
    close(result.recommendedDbm - result.pepDbm, 3)
    expect(result.clippingWarning).toContain('削顶')
    for (const unit of ['VPerM', 'dBuVPerM'] as const) {
      close(e.immunityField(unit, result[unit], options)?.cwW, 100)
    }
    close(e.immunityField('dBm', 50, options)?.cwW, 100)
    close(e.immunityField('VPerM', 10, { distanceM: 3, marginDb: 0 })?.recommendedW, 30)
  })

  it.each(['CW', 'FM', 'FSK', 'PSK'] as const)('%s 恒包络', type => {
    const result = e.modulationPower(23, { type })!
    expect(result.pepW).toBe(23)
    expect(result.averageW).toBe(23)
    expect(result.paprDb).toBe(0)
    expect(Boolean(result.warning)).toBe(type !== 'CW')
  })

  it.each([0, ...e.AM_PRESETS])('AM %i%% 从平均和峰值回算', depthPercent => {
    const am = { type: 'AM', depthPercent } as const
    const m = depthPercent / 100
    close(e.modulationPower(5 * (1 + m) ** 2, am, 'pepW')?.cwW, 5)
    close(e.modulationPower(5 * (1 + m * m / 2), am, 'averageW')?.cwW, 5)
  })

  it('脉宽、周期及 PRF 双向，平均保持与峰值保持', () => {
    const result = e.modulationPower(10, { type: 'PM', widthS: 1e-4, periodS: 1e-3, conservation: 'average' })!
    close(result.timing?.prfHz, 1000)
    close(result.pepW, 100)
    close(result.averageW, 10)
    close(result.paprDb, 10)
    const peak = e.modulationPower(10, { type: 'PM', widthS: 1e-4, prfHz: 1000, conservation: 'peak' }, 'averageW')!
    close(peak.timing?.periodS, 1e-3)
    close(peak.timing?.dutyPercent, 10)
    close(peak.cwW, 100)
    close(e.modulationPower(5, { type: 'PM', dutyPercent: 100 })?.averageW, 5)
    expect(e.pulseTiming({ dutyPercent: 5 })?.widthS).toBeNull()
  })

  it('自定义 PAPR 与选型余量', () => {
    const mode = { type: 'PAPR', paprDb: 10 } as const
    close(e.modulationPower(1, mode, 'averageW', 6)?.recommendedDbm, 46)
    close(e.modulationPower(10, mode, 'pepW')?.averageW, 1)
    close(e.modulationPower(1, { type: 'PAPR', paprDb: 0 })?.papr, 1)
  })

  it('拒绝冲突、无效或超范围的调制参数', () => {
    for (const mode of [
      { type: 'AM', depthPercent: -1 }, { type: 'AM', depthPercent: 101 },
      { type: 'PM', dutyPercent: 0 }, { type: 'PM', dutyPercent: 101 },
      { type: 'PM', widthS: 1, periodS: 0.5 }, { type: 'PM', widthS: 0, prfHz: 1 },
      { type: 'PM', widthS: 1, prfHz: 0 }, { type: 'PM', widthS: 1, periodS: 1, prfHz: 1 },
      { type: 'PM', widthS: 1, dutyPercent: 1 }, { ...pm10, conservation: invalid },
      { type: 'PAPR', paprDb: -1 }, { type: 'PAPR', paprDb: max }, { type: invalid },
    ] as const) expect(e.modulationPower(1, mode)).toBeNull()
    expect(e.pulseTiming(missing)).toBeNull()
    expect(e.pulseTiming({ widthS: min, periodS: max })).toBeNull()
    expect(e.modulationPower(0)).toBeNull()
    expect(e.modulationPower(100, am80, invalid)).toBeNull()
    expect(e.modulationPower(1, am80, 'cwW', -1)).toBeNull()
    expect(e.modulationPower(max, am80)).toBeNull()
    expect(e.modulationPower(1, { type: 'PM', dutyPercent: 1e-310, conservation: 'average' })).toBeNull()
  })

  it('场强输入和极端线损', () => {
    expect(e.immunityField('W', 1, missing)).toBeNull()
    expect(e.immunityField('W', 1, { distanceM: 0 })).toBeNull()
    expect(e.immunityField('VPerM', -1, options)).toBeNull()
    expect(e.immunityField('dBm', -max, options)).toBeNull()
    expect(e.immunityField('W', 1, { ...options, cableLossDb: max })).toBeNull()
    expect(e.fieldPower(invalid, 1, 1)).toBeNull()
    expect(e.fieldPower('W', 1, 0)).toBeNull()
    expect(e.fieldPower('W', 1, 1, { cableLossDb: -1 })).toBeNull()
    expect(e.fieldPower('W', 1, 1)?.cwW).toBe(1)
  })
})

describe('3 · 天线参数及跨模块一致性', () => {
  it('增益、天线系数和接收面积', () => {
    const result = e.antennaParameters('dBi', 5, 100)!
    close(result.dBd, 2.85)
    close(result.afDbPerM, 5.21)
    close(result.areaM2, Math.sqrt(10) * 2.99792458 ** 2 / (4 * Math.PI))
    for (const unit of ['dBd', 'afDbPerM', 'areaM2'] as const) {
      close(e.antennaParameters(unit, result[unit], 100)?.dBi, 5)
    }
  })

  it('接收机读数加线损、扣前放', () => {
    close(e.receivedField('receiverDbuv', 60, 12, 3, 20)?.fieldDbuvPerM, 55)
    close(e.receivedField('fieldDbuvPerM', 55, 12, 3, 20)?.receiverDbuv, 60)
    close(e.receivedField('fieldDbuvPerM', 20, -5)?.receiverDbuv, 25)
  })

  it('0 dBm EIRP 对应的场强采用精确常数', () => {
    close(e.radiatedPower('eirpDbm', 0)?.fieldDbuvPerM, 104.77121254719663, 12)
    close(e.radiatedPower('eirpDbm', 0, 3)?.fieldDbuvPerM, 95.22878745280337, 12)
    close(e.radiatedPower('erpDbm', 0)?.eirpDbm, 2.15)
  })

  it.each([1, 3, 10, 30])('在 %i m 与模块 2 交叉验证', distanceM => {
    const options = { distanceM, gainDbi: 4.3, cableLossDb: 1.2 }
    const field = e.immunityField('W', 10, options)!
    const result = e.radiatedPower('fieldDbuvPerM', field.dBuVPerM, distanceM)!
    close(result.eirpDbm, 43.1, 12)
    close(result.erpDbm, 40.95, 12)
    close(e.radiatedPower('erpDbm', result.erpDbm, distanceM)?.fieldDbuvPerM, field.dBuVPerM, 12)
  })

  it('非法频率、面积、距离和溢出', () => {
    expect(e.antennaParameters('dBi', 0, 0)).toBeNull()
    expect(e.antennaParameters('areaM2', 0, 10)).toBeNull()
    expect(e.antennaParameters('dBi', 0, min)).toBeNull()
    expect(e.antennaParameters('dBi', max, 1)).toBeNull()
    expect(e.antennaParameters(invalid, 1, 1)).toBeNull()
    expect(e.receivedField('receiverDbuv', 1, 2, -1)).toBeNull()
    expect(e.receivedField('receiverDbuv', max, max)).toBeNull()
    expect(e.receivedField(invalid, 0, 0)).toBeNull()
    expect(e.radiatedPower('erpDbm', 1, 0)).toBeNull()
    expect(e.radiatedPower(invalid, 1)).toBeNull()
  })
})

describe('4 · 驻波比', () => {
  it('六项双向，正反功率与净功率', () => {
    const result = e.vswr('vswr', 3)!
    close(result.gamma, 0.5)
    close(result.returnLossDb, 6.02059991328)
    close(result.mismatchLossDb, 1.24938736608)
    close(result.reflectedPercent, 25)
    close(result.transmittedPercent, 75)
    for (const unit of Object.keys(result) as e.VswrUnit[]) {
      close(e.vswr(unit, result[unit]!)?.vswr, 3)
    }
    close(e.directionalPower('W', 4, 1)?.vswr, 3)
    close(e.directionalPower('dBm', 40, 30)?.netW, 9)
    close(e.directionalPower('W', 2, 1)?.netDbm, 30)
  })

  it('匹配和全反射只将无穷大单项置空', () => {
    expect(e.vswr('vswr', 1)).toMatchObject({ returnLossDb: null, gamma: 0, transmittedPercent: 100 })
    expect(e.directionalPower('W', 4, 0)?.vswr).toBe(1)
    expect(e.vswr('returnLossDb', 0)).toMatchObject({ vswr: null, mismatchLossDb: null, reflectedPercent: 100 })
    expect(e.directionalPower('W', 1, 1)).toMatchObject({ netW: 0, netDbm: null, vswr: null })
    close(e.vswr('mismatchLossDb', 0)?.vswr, 1)
    close(e.vswr('transmittedPercent', 0)?.gamma, 1)
  })

  it('非法比值、百分数及功率关系', () => {
    for (const [unit, value] of [
      ['vswr', 0.999], ['vswr', max], ['gamma', 1.1], ['returnLossDb', -1],
      ['returnLossDb', max], ['returnLossDb', min], ['mismatchLossDb', max],
      ['reflectedPercent', 101], ['transmittedPercent', 1e-16], [invalid, 1],
    ] as const) expect(e.vswr(unit, value)).toBeNull()
    expect(e.directionalPower('W', 1, 2)).toBeNull()
    expect(e.directionalPower('W', 1, -1)).toBeNull()
    expect(e.directionalPower('W', 0, 0)).toBeNull()
    expect(e.directionalPower('dBm', 10, -max)).toBeNull()
    expect(e.directionalPower(invalid, 1, 1)).toBeNull()
  })
})

describe('5 · 波长', () => {
  it.each(Object.values(e.MEDIA))('七个单位与介质 εr=%f', epsilonR => {
    const result = e.wavelength('MHz', 100, epsilonR, 2)!
    close(result.phaseVelocity, 299792458 / Math.sqrt(epsilonR))
    close(result.halfM, 2.99792458 / Math.sqrt(epsilonR) / 2)
    close(result.tenthM, result.m / 10)
    close(result.fraunhoferM, 8 / result.m)
    for (const unit of ['Hz', 'kHz', 'MHz', 'GHz', 'm', 'cm', 'mm'] as const) {
      close(e.wavelength(unit, result[unit], epsilonR)?.MHz, 100)
    }
  })

  it('无口径、非正频率及非正介电常数', () => {
    expect(e.wavelength('m', 1)?.fraunhoferM).toBeNull()
    expect(e.wavelength('Hz', 0)).toBeNull()
    expect(e.wavelength('GHz', 1, 0)).toBeNull()
    expect(e.wavelength('m', -1)).toBeNull()
    expect(e.wavelength('m', 1, 1, 0)).toBeNull()
    expect(e.wavelength('m', 1, 1, max)).toBeNull()
    expect(e.wavelength('GHz', max)).toBeNull()
    expect(e.wavelength(invalid, 100)).toBeNull()
  })
})

describe('6 · 射频选型及参考插损', () => {
  it('三条件交集、额定边界与空结果', () => {
    expect(e.selectConnectors()).toHaveLength(10)
    expect(e.selectConnectors({ frequencyMHz: 7500, impedanceOhm: 50, powerW: 820 })?.map(c => c.name))
      .toEqual(['7/16 DIN'])
    expect(e.selectConnectors({ impedanceOhm: 75 })?.map(c => c.name)).toContain('BNC')
    expect(e.selectConnectors({ frequencyMHz: 50001 })).toEqual([])
    expect(e.selectConnectors({ frequencyMHz: 0 })).toBeNull()
    expect(e.selectConnectors({ impedanceOhm: 0 })).toBeNull()
    expect(e.selectConnectors({ powerW: -1 })).toBeNull()
    expect(e.selectConnectors(missing)).toBeNull()
  })

  it.each(e.CABLES)('$name 最高频率及长度回算', cable => {
    const f = cable.maxGHz * 1000
    const result = e.cableLoss(cable.name, f, 3)!
    expect(result.lossDb).toBeGreaterThan(e.cableLoss(cable.name, f / 2, 3)!.lossDb)
    close(e.cableLength(cable.name, f, result.lossDb), 3)
    expect(result.warning).toContain('S21')
    expect(e.cableLoss(cable.name, f + 1, 3)).toBeNull()
  })

  it('两套系数的频率与长度单位，非法线长和型号', () => {
    expect(e.CABLES).toHaveLength(8)
    close(e.cableLoss('Sucoflex', 1000, 10)?.lossDb, 2.362)
    close(e.cableLoss('LMR-400', 900, 100)?.lossDb, 12.8, 1)
    expect(e.cableLoss('RG58', 0, 1)).toBeNull()
    expect(e.cableLoss('RG58', 1, -1)).toBeNull()
    expect(e.cableLoss(invalid, 1, 1)).toBeNull()
    expect(e.cableLoss('RG316', 3000, max)).toBeNull()
    expect(e.cableLength('RG58', 100, -1)).toBeNull()
    expect(e.cableLength('RG58', 100, max)).toBeNull()
  })
})

describe('7 · 电场、磁场与通量密度', () => {
  it('独立物理量基准与全部 19 个单位回算', () => {
    const result = e.emField('Oe', 1)!
    close(result.APerM, 1000 / (4 * Math.PI))
    close(result.G, 1)
    close(result.mG, 1000)
    close(result.T, 1e-4)
    close(result.dBpT, 160)
    close(result.dBpT - result.dBuAPerM, 1.98, 2)
    const units = [
      'APerM', 'mAPerM', 'uAPerM', 'dBAPerM', 'dBuAPerM', 'Oe', 'T', 'mT', 'uT', 'nT',
      'pT', 'dBpT', 'G', 'mG', 'VPerM', 'dBuVPerM', 'WPerM2', 'mWPerCm2', 'dBWPerM2',
    ] as const
    for (const unit of units) close(e.emField(unit, result[unit])?.Oe, 1)
    close(e.emField('VPerM', 1)?.WPerM2, 1 / 376.730313668)
    close(e.emField('mWPerCm2', 1)?.WPerM2, 10)
    close(e.emField('WPerM2', 10)?.dBWPerM2, 10)
  })

  it('不提供位置时未知，边界处及更远处不报警', () => {
    expect(e.emField('VPerM', 1)?.isNearField).toBeNull()
    const distanceM = e.wavelength('MHz', 1)!.nearFieldM
    for (const d of [distanceM, distanceM + 1]) {
      const result = e.emField('VPerM', 1, { frequencyMHz: 1, distanceM: d })!
      expect(result.isNearField).toBe(false)
      expect(result.warning).toBeNull()
    }
  })

  it('非法位置、单位及非正线性场量', () => {
    expect(e.emField('APerM', 1, { frequencyMHz: 0, distanceM: 3 })).toBeNull()
    expect(e.emField('APerM', 1, { frequencyMHz: 1, distanceM: 0 })).toBeNull()
    expect(e.emField('mWPerCm2', -1)).toBeNull()
    expect(e.emField('dBuVPerM', max)).toBeNull()
    expect(e.emField('VPerM', 1e200)).toBeNull()
    expect(e.magneticField('pT', 0)).toBeNull()
    expect(e.magneticField(invalid, 1)).toBeNull()
  })
})

describe('8 · BCI 注入', () => {
  it.each(e.BCI_LEVELS)('等级 $level 单端 50 Ω 电流、功率及电压互算', ({ mA }) => {
    const { port } = e.bciInjection('mA', mA)!
    close(port.V, mA * 0.05)
    close(port.W, (mA / 1000) ** 2 * 50)
    close(port.dBuA - port.dBm, 73.01029995664)
    close(port.dBuV - port.dBuA, 33.97940008672)
    for (const unit of ['V', 'dBuV', 'W', 'dBm', 'dBuA'] as const) {
      close(e.bciInjection(unit, port[unit])?.port.mA, mA)
    }
  })

  it('探头插损和线损只加一次，支持反推', () => {
    const options = { cableLossDb: 2, probeLossDb: 8, modulation: am80 }
    const result = e.bciInjection('mA', 100, options)!
    close(result.forwardW, 5)
    close(result.power.pepW, 16.2)
    close(e.bciInjection('forwardDbm', result.forwardDbm, options)?.port.V, 5)
    close(e.bciInjection('forwardW', 5, options)?.port.W, 0.5)
    close(e.bciInjection('mA', 100, { modulation: pm10 })?.power.averageW, 0.05)
  })

  it('无效电流、探头损耗及前向功率', () => {
    expect(e.bciInjection('A', -1)).toBeNull()
    expect(e.bciInjection('W', 1, { probeLossDb: -1 })).toBeNull()
    expect(e.bciInjection('W', 1, { cableLossDb: max })).toBeNull()
    expect(e.bciInjection('forwardW', 0)).toBeNull()
    expect(e.bciInjection('W', 1, missing)).toBeNull()
    expect(e.fieldPower('W', 1, 1, missing)).toBeNull()
  })
})

describe('9 · 电流探头', () => {
  const options = {
    transfer: { unit: 'ohm', value: 10 }, cableLossDb: 2, preampGainDb: 12,
  } as const

  it('传输阻抗和接收端修正符号，电流反推读数', () => {
    close(e.transferImpedance('dBOhm', 20)?.ohm, 10)
    close(e.transferImpedance('ohm', 0.1)?.dBOhm, -20)
    const result = e.currentProbe('dBuV', 90, options)!
    close(result.dBuA, 60)
    close(result.mA, 1)
    close(result.uA, 1000)
    close(e.currentProbe('dBm', result.receiverDbm, options)?.mA, 1)
    close(e.currentProbe('uA', 1000, options)?.receiverDbuv, 90)
    close(e.currentProbe('dBm', 0, { transfer: { unit: 'dBOhm', value: 0 } })?.dBuA, 106.98970004336)
  })

  it('非法传输阻抗、测量值、校正量', () => {
    expect(e.transferImpedance('ohm', 0)).toBeNull()
    expect(e.transferImpedance(invalid, 1)).toBeNull()
    expect(e.currentProbe('W', 0, options)).toBeNull()
    expect(e.currentProbe('A', 1, missing)).toBeNull()
    expect(e.currentProbe('mA', 1, { ...options, cableLossDb: -1 })).toBeNull()
    expect(e.currentProbe('A', 1, { ...options, preampGainDb: max })).toBeNull()
    expect(e.currentProbe('V', 1, { ...options, preampGainDb: max })).toBeNull()
  })
})

describe('10 · TEM / GTEM', () => {
  it('高度、修正系数、损耗与调制', () => {
    close(e.temGtem('VPerM', 100, { heightM: 0.5 })?.cwW, 50)
    const options = { heightM: 0.3, correctionK: 0.5, impedanceOhm: 75, cableLossDb: 10, modulation: am80 }
    const result = e.temGtem('VPerM', 10, options)!
    close(result.voltageV, 6)
    close(result.inputW, 0.48)
    close(result.cwW, 4.8)
    close(result.pepW, 4.8 * 3.24)
    close(result.maxEutHeightM, 0.1)
    close(e.temGtem('dBm', result.cwDbm, options)?.VPerM, 10)
  })

  it('非法几何参数、阻抗和修正系数', () => {
    expect(e.temGtem('W', 1, missing)).toBeNull()
    expect(e.temGtem('W', 1, { heightM: 0 })).toBeNull()
    expect(e.temGtem('VPerM', 0, { heightM: 1 })).toBeNull()
    expect(e.temGtem('W', 1, { heightM: 1, impedanceOhm: -1 })).toBeNull()
    expect(e.temGtem('W', 1, { heightM: 1, correctionK: 0 })).toBeNull()
    expect(e.temGtem('W', 1e300, { heightM: 1, impedanceOhm: 1e300, correctionK: 1e-200 })?.voltageV).toBeGreaterThan(0)
  })
})

describe('11 · 带状线与长线', () => {
  it('板间距三种单位、阻抗、损耗和峰值', () => {
    const options = { spacing: 15, spacingUnit: 'cm', impedanceOhm: 90, cableLossDb: 10, modulation: am80 } as const
    const result = e.stripline('VPerM', 100, options)!
    close(result.voltageV, 15)
    close(result.cwW, 25)
    close(result.pepW, 81)
    close(e.stripline('dBm', result.cwDbm, { ...options, spacing: 150, spacingUnit: 'mm' })?.VPerM, 100)
    close(e.stripline('W', 4.5, { spacing: 0.15 })?.VPerM, 100)
  })

  it.each([6, -6, 0, 6.001, -6.001])('场地偏差 %f dB 与源端回算', delta => {
    const result = e.longWireCheck('W', 10, 60, 60 + delta, 10)!
    close(result.loadV, Math.sqrt(50))
    close(result.deltaDb, delta)
    expect(result.pass).toBe(Math.abs(delta) <= 6)
    expect(result.verdict).toBe(result.pass ? '合格' : '超差')
    close(e.longWireCheck('dBuV', result.loadDbuv, 60, 60, 10)?.sourceDbm, 40)
  })

  it('十进制 ±6 dB 浮点边界', () => {
    expect(e.longWireCheck('W', 1, 2.3, 8.3)).toMatchObject({ pass: true, deltaDb: 6 })
    expect(e.longWireCheck('W', 1, 8.3, 2.3)).toMatchObject({ pass: true, deltaDb: -6 })
  })

  it('电长度的两个临界值均归入过渡区', () => {
    const wave = e.wavelength('MHz', 100, 4)!
    expect(e.electricalLength(wave.twentiethM / 2, 100, 4)?.region).toBe('电短线')
    expect(e.electricalLength(wave.twentiethM, 100, 4)?.region).toBe('过渡区')
    expect(e.electricalLength(wave.tenthM, 100, 4)?.region).toBe('过渡区')
    expect(e.electricalLength(wave.halfM, 100, 4)?.region).toBe('长线')
    close(e.electricalLength(wave.halfM, 100, 4)?.degrees, 180)
    close(e.electricalLength(1, 100)?.ratio, 1 / 2.99792458)
  })

  it('非法板距、源与负载、线长、介质及溢出', () => {
    expect(e.stripline('W', 1, missing)).toBeNull()
    expect(e.stripline('W', 1, { spacing: 0 })).toBeNull()
    expect(e.stripline('W', 1, { spacing: min, spacingUnit: 'mm' })).toBeNull()
    expect(e.stripline('W', 1, { spacing: 1, spacingUnit: invalid })).toBeNull()
    expect(e.stripline('W', -1, { spacing: 1 })).toBeNull()
    expect(e.longWireCheck('W', 0, 1, 2)).toBeNull()
    expect(e.longWireCheck('A' as never, 1, 1, 2)).toBeNull()
    expect(e.longWireCheck('W', 1, max, -max)).toBeNull()
    expect(e.longWireCheck('V', 1, 1, 2, -1)).toBeNull()
    expect(e.electricalLength(0, 1)).toBeNull()
    expect(e.electricalLength(1, 1, -1)).toBeNull()
    expect(e.electricalLength(max, 100)).toBeNull()
  })
})

describe('12 · 距离外推与表列限值', () => {
  it.each([20, 40, 25])('斜率 %i dB/dec 和三组快捷距离往返', slope => {
    for (const [from, to] of e.DISTANCE_PAIRS_M) {
      const result = e.distanceLimit(43, from, to, slope)!
      close(result.deltaDb, slope * Math.log10(from / to))
      close(e.distanceLimit(result.targetDbuvPerM, to, from, slope)?.targetDbuvPerM, 43)
      expect(result.warning).toContain('预测试')
    }
    close(e.distanceLimit(-20, 2, 2, slope)?.targetDbuvPerM, -20)
  })

  it('简化规则与标准表独立于理论外推，230 MHz 从严', () => {
    expect(e.distanceLimit(40, 10, 3, 'rounded10')?.targetDbuvPerM).toBe(50)
    expect(e.distanceLimit(50, 3, 10, 'rounded10')?.targetDbuvPerM).toBe(40)
    expect(e.distanceLimit(40, 3, 1, 'rounded10')).toBeNull()
    expect(e.emissionLimit('A', 30, 10)).toBe(40)
    expect(e.emissionLimit('A', 230, 3)).toBe(50)
    expect(e.emissionLimit('A', 230.001, 3)).toBe(57)
    expect(e.emissionLimit('A', 1000, 10)).toBe(47)
    expect(e.emissionLimit('B', 30, 3)).toBe(40)
    expect(e.emissionLimit('B', 230, 10)).toBe(30)
    expect(e.emissionLimit('B', 231, 10)).toBe(37)
    expect(e.emissionLimit('B', 1000, 3)).toBe(47)
  })

  it('拒绝无效距离、斜率与表外频率', () => {
    expect(e.distanceLimit(1, 0, 1)).toBeNull()
    expect(e.distanceLimit(1, 1, -1)).toBeNull()
    expect(e.distanceLimit(1, 1, 3, 0)).toBeNull()
    expect(e.distanceLimit(1, 100, 1, max)).toBeNull()
    expect(e.emissionLimit('A', 29.9, 3)).toBeNull()
    expect(e.emissionLimit('B', 1001, 10)).toBeNull()
    expect(e.emissionLimit('A', 100, 1 as never)).toBeNull()
  })
})

describe('所有模块的数值安全性', () => {
  const samples = (n: number) => [
    e.formatNumber(n), e.basicUnits('dBm', n), e.dbRatios('dB', n), e.cascadeGain([n]),
    e.immunityField('W', n, { distanceM: 3 }), e.modulationPower(n, am80),
    e.pulseTiming({ dutyPercent: n }), e.antennaParameters('dBi', n, 1),
    e.radiatedPower('erpDbm', n), e.receivedField('receiverDbuv', n, 0),
    e.vswr('gamma', n), e.directionalPower('W', n, 0), e.wavelength('MHz', n),
    e.selectConnectors({ powerW: n }), e.cableLoss('RG58', 100, n), e.cableLength('RG58', 100, n),
    e.emField('VPerM', n), e.magneticField('G', n), e.bciInjection('A', n),
    e.currentProbe('dBm', n, { transfer: { unit: 'ohm', value: 1 } }), e.transferImpedance('ohm', n),
    e.temGtem('W', n, { heightM: 0.5 }), e.stripline('W', n, { spacing: 0.1 }),
    e.longWireCheck('W', 1, n, 0), e.electricalLength(1, n),
    e.distanceLimit(n, 3, 10), e.emissionLimit('A', n, 3),
  ]

  it.each(nonFinite)('拒绝非有限数 %s', n => {
    for (const sample of samples(n)) expect(sample).toBeNull()
  })

  it.each([min, -max, max, 1e-300, 1e300, 0, 1, 100])('递归检查 %s 的所有输出字段', n => {
    checkFinite(samples(n))
  })
})
