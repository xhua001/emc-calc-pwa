import { describe, expect, it } from 'vitest'
import {
  buildSplicedAntennaPoints, cableLoss, exportSimulationCsv, groundReflectionFactor,
  interpolateCurve, ISO_11452_2_DEFAULT_KIT, ISO_GSM_PULSE, ISO_SEVERITY_PRESETS, parseAntennaTable,
  runPowerSimulation, SCHWARZBECK_ANTENNAS, SPEED_OF_LIGHT, type PowerSimulationConfig,
} from '../src/engine'

function checkFinite(value: unknown) {
  if (typeof value === 'number') expect(Number.isFinite(value)).toBe(true)
  if (value && typeof value === 'object') Object.values(value).forEach(checkFinite)
}

// PRD §3.3，单位增益天线，100 MHz、0 dBi。
const unity = { freqMHz: 100, afH: 10.2095 }
const free: PowerSimulationConfig = {
  points: [unity], polarizations: ['H'], targetFieldVPerM: 30, modulation: 'CW', extraLossDb: 0, marginDb: 0,
}
const curve = [
  { freqMHz: 100, afH: 10, afV: 14, vswr: 1, cableLossDb: 1 },
  { freqMHz: 1000, afH: 20, afV: 18, vswr: 2, cableLossDb: 3 },
]

describe('天线证书导入与插值', () => {
  it.each([',', '\t', ';', '   '])('中英文表头、注释和分隔符 %j', sep => {
    const text = ['\uFEFF# 证书', '// 备注', '频率 (GHz)|AF_H (dB/m)|AF_V (dB/m)|驻波比|插损 (dB)',
      '1|20|18|2|3', '0.1|10|14|1|1'].join('\r\n').replaceAll('|', sep)
    const parsed = parseAntennaTable(text)
    expect(parsed).toEqual({ points: curve, warnings: [], error: null })
  })

  it('按列名解析单极化、逆序附加列和空 V 列', () => {
    const text = 'Frequency (MHz),AF,Loss(dB),VSWR\n100,8,0.5,1.2'
    expect(parseAntennaTable(text).points).toEqual([{ freqMHz: 100, afH: 8, cableLossDb: 0.5, vswr: 1.2 }])
    expect(parseAntennaTable('f\tH\tV\tVSWR\tLoss\n200\t9\t\t2\t1').points)
      .toEqual([{ freqMHz: 200, afH: 9, vswr: 2, cableLossDb: 1 }])
    expect(parseAntennaTable('100,10,11\n200,12,13').points[1]).toEqual({ freqMHz: 200, afH: 12, afV: 13 })
    expect(parseAntennaTable('频率,AF,线损\n200,10,1.7').points[0].cableLossDb).toBe(1.7)
  })

  it('空频率不左移，空格分隔的多词表头与独立 H/V 不错列', () => {
    const text = 'Frequency (GHz) Antenna Factor (dB/m) VSWR Cable Loss (dB)\n1 12 1.5 2'
    expect(parseAntennaTable(text).points).toEqual([{ freqMHz: 1000, afH: 12, vswr: 1.5, cableLossDb: 2 }])
    const dual = parseAntennaTable('Frequency (MHz) H (dB/m) V (dB/m) VSWR Loss (dB)\n100 12 13 1.5 2')
    expect(dual.points).toEqual([{ freqMHz: 100, afH: 12, afV: 13, vswr: 1.5, cableLossDb: 2 }])
    expect(parseAntennaTable('\t100\t10\t11').points).toHaveLength(0)
    expect(parseAntennaTable('fGHz,Gain(dBi)\n1,2').points[0].afH).toBeCloseTo(28.2095, 9)
    expect(parseAntennaTable('Frequency(kHz),AF\n1000,10').error).toBeTruthy()
  })

  it('显式单位、单元格后缀、dBi 双极化自动转换和 50 Ω 精度', () => {
    const parsed = parseAntennaTable('Frequency,G_H (dBi),G_V (dBi)\n"0.1 GHz",0,-3\n200MHz,2,4')
    expect(parsed.points[0].freqMHz).toBe(100)
    expect(parsed.points[0].afH).toBeCloseTo(10.2095, 10)
    expect(parsed.points[0].afV).toBeCloseTo(13.2095, 10)
    expect(parsed.points[1].freqMHz).toBe(200)
    const forced = parseAntennaTable('1e-1 0', { valueKind: 'gainDbi', freqUnit: 'GHz' })
    expect(forced.points[0].afH).toBeCloseTo(unity.afH, 10)
    expect(parseAntennaTable('f,G_H,G_V\n100,0,3').points[0].afV).toBeCloseTo(7.2095, 10)
    const result = runPowerSimulation({ points: parsed.points })!
    expect(result.series[1].points[0].gainDbi).toBeCloseTo(-3, 10)
  })

  it('清洗坏行，保留最后一个有效重复点并按频率升序排列', () => {
    const parsed = parseAntennaTable('200 9\n100 5\n200 10\n200 bad\n0 8\n12\n1 2 3 0.8\n1 2 3 2 -1')
    expect(parsed.points).toEqual([{ freqMHz: 100, afH: 5 }, { freqMHz: 200, afH: 10 }])
    expect(parsed.warnings).toHaveLength(6)
    expect(parsed.warnings[0]).toContain('第 3 行')
    expect(parsed.error).toBeNull()
    checkFinite(parsed)
  })

  it('对数频率几何中点、线性中点、精确端点和禁止外推', () => {
    const mid = interpolateCurve([...curve].reverse(), Math.sqrt(100 * 1000))!
    expect(mid.afH).toBeCloseTo(15, 10)
    expect(mid.afV).toBeCloseTo(16, 10)
    expect(mid.vswr).toBeCloseTo(1.5, 10)
    expect(mid.cableLossDb).toBeCloseTo(2, 10)
    expect(interpolateCurve(curve, 316.23)?.afH).toBeCloseTo(15, 2)
    expect(interpolateCurve(curve, 550, 'linear')?.afH).toBe(15)
    expect(interpolateCurve(curve, 100)).toEqual(curve[0])
    expect(interpolateCurve(curve, 1000)).toEqual(curve[1])
    expect(interpolateCurve([unity], 100)).toEqual(unity)
    expect(interpolateCurve(curve, 99.999)).toBeNull()
    expect(interpolateCurve(curve, 1000.01)).toBeNull()
  })
})

describe('离线典型曲线与分段拼接', () => {
  it('八款型号、频段、参考功率、典型值提示与有效曲线', () => {
    expect(SCHWARZBECK_ANTENNAS.map(a => [a.id, a.minMHz, a.maxMHz, a.maxPowerW])).toEqual([
      ['vhbc-9133', 20, 200, 300], ['bba-9106', 20, 300, 300], ['vulp-9118e', 75, 1500, 1000],
      ['vulb-9168', 30, 1000, 300], ['stlp-9129', 70, 1000, 1000], ['bbha-9120e', 500, 8000, 400],
      ['bbha-9120d', 1000, 18000, 300], ['bbha-9120j', 800, 6200, 500],
    ])
    for (const a of SCHWARZBECK_ANTENNAS) {
      expect(a.typicalNote).toContain('校准证书')
      expect(a.points[0].freqMHz).toBe(a.minMHz)
      expect(a.points.at(-1)?.freqMHz).toBe(a.maxMHz)
      expect(a.points.every((p, i) => i === 0 || p.freqMHz > a.points[i - 1].freqMHz)).toBe(true)
      const sim = runPowerSimulation({ segments: [{ minMHz: a.minMHz, maxMHz: a.maxMHz, antenna: a }] })!
      expect(sim.series[0].points).toHaveLength(a.points.length)
      checkFinite(sim)
    }
  })

  it('默认三段切换点无重复，型号与功率同时切换', () => {
    const { points, spliceFreqsMHz } = buildSplicedAntennaPoints(ISO_11452_2_DEFAULT_KIT)!
    expect(spliceFreqsMHz).toEqual([200, 1000])
    expect(points.every((p, i) => i === 0 || p.freqMHz > points[i - 1].freqMHz)).toBe(true)
    expect(points[0]).toMatchObject({ freqMHz: 20, antennaModel: 'VHBC 9133', maxPowerW: 300 })
    expect(points.find(p => p.freqMHz === 200)).toMatchObject({ antennaModel: 'VULP 9118 E High Power', maxPowerW: 1000 })
    expect(points.find(p => p.freqMHz === 1000)).toMatchObject({ antennaModel: 'BBHA 9120 E', maxPowerW: 400 })
    expect(points.at(-1)?.freqMHz).toBe(8000)
    expect(interpolateCurve(points, 190)).toBeNull()
  })

  it('自定义切换点在新天线内插值，超过证书覆盖范围时截断并提示', () => {
    const result = buildSplicedAntennaPoints([
      { minMHz: 50, maxMHz: 550, antenna: { model: 'A', points: curve } },
      { minMHz: 550, maxMHz: 1200, antenna: { model: 'B', points: curve.map(p => ({ ...p, afH: p.afH + 5 })) } },
    ], 'linear')!
    expect(result.spliceFreqsMHz).toEqual([550])
    expect(result.points.map(p => p.freqMHz)).toEqual([100, 550, 1000])
    expect(result.points[1]).toMatchObject({ antennaModel: 'B', afH: 20, cableLossDb: 2 })
    expect(result.warnings).toHaveLength(2)
  })
})

describe('ISO 11452-2 几何、近场与双径', () => {
  it('默认工况、分段套装和 1 m 近场告警', () => {
    expect(ISO_SEVERITY_PRESETS).toEqual([25, 50, 75, 100, 200])
    const sim = runPowerSimulation({})!
    expect(sim.conditions).toMatchObject({ distancesM: [1], antennaHeightM: 1, dutHeightM: 1,
      rho: 0, extraLossDb: 1.5, marginDb: 3, modulation: 'ISO_AUTO' })
    expect(sim.spliceFreqsMHz).toEqual([200, 1000])
    expect(sim.series.map(s => s.polarization)).toEqual(['H', 'V'])
    expect(sim.series[0].points[0]).toMatchObject({ targetFieldVPerM: 100, totalLossDb: 1.5, isNearField: true })
    expect(sim.series[0].points.find(p => p.freqMHz === 50)?.isNearField).toBe(false)
    expect(sim.summary.nearFieldUpperMHz).toBeCloseTo(47.7, 1)
    expect(sim.warnings.join('')).toContain('替代法')
    checkFinite(sim)
  })

  it('自由空间功率与距离平方成正比，近场界限随各距离改变', () => {
    const sim = runPowerSimulation({ ...free, distancesM: [1, 3, 10] })!
    const [one, three, ten] = sim.series.map(s => s.points[0])
    expect(one.gainDbi).toBeCloseTo(0, 10)
    expect(one.cwPowerW).toBeCloseTo(30, 10)
    expect(three.cwPowerW / one.cwPowerW).toBeCloseTo(9, 10)
    expect(three.cwPowerDbm - one.cwPowerDbm).toBeCloseTo(9.54, 2)
    expect(ten.cwPowerW / three.cwPowerW).toBeCloseTo(100 / 9, 10)
    expect(ten.cwPowerDbm - three.cwPowerDbm).toBeCloseTo(10.46, 2)
    expect(ten.nearFieldBoundaryM).toBeCloseTo(SPEED_OF_LIGHT / (2 * Math.PI * 1e8), 10)
    expect(sim.series[2].nearFieldUpperMHz).toBeCloseTo(SPEED_OF_LIGHT / (2 * Math.PI * 1e7), 10)
    expect(sim.summary.worst.distanceM).toBe(10)
    expect(sim.summary.worstV).toBeNull()
  })

  it.each(['H', 'V'] as const)('rho=0 严格为 1，rho=1 按两条独立路径验证 %s', pol => {
    expect(groundReflectionFactor(100, 1, 1, 1, 0, pol)).toEqual({ rawFactor: 1, clampedFactor: 1, isDeepNull: false })
    const k = 2 * Math.PI * 100e6 / SPEED_OF_LIGHT
    const r1 = Math.sqrt(10)
    const r2 = Math.sqrt(18)
    const direct = (pol === 'H' ? 1 : 9 / 10) / r1
    const reflected = (pol === 'H' ? -1 : 9 / 18) / r2
    const expected = 3 * Math.hypot(direct * Math.cos(k * r1) + reflected * Math.cos(k * r2),
      direct * Math.sin(k * r1) + reflected * Math.sin(k * r2))
    expect(groundReflectionFactor(100, 3, 2, 1, 1, pol)?.rawFactor).toBeCloseTo(expected, 10)
  })

  it('1 m 等高同一天线的 H/V 在自由空间重合，开启反射后分离', () => {
    const baseline = runPowerSimulation({ points: [unity] })!
    expect(baseline.series[0].points[0].cwPowerW).toBe(baseline.series[1].points[0].cwPowerW)
    const sim = runPowerSimulation({ points: [unity], rho: 1 })!
    const [h, v] = sim.series.map(s => s.points[0])
    expect(h.groundFactor).toBeGreaterThan(1)
    expect(v.groundFactor).toBeLessThan(1)
    expect(h.cwPowerW).toBeLessThan(v.cwPowerW)
  })

  it('等高 H/V 干涉、最差点对比和深波谷功率上限', () => {
    const freqMHz = SPEED_OF_LIGHT / (Math.sqrt(104) - 10) / 1e6
    const config: PowerSimulationConfig = { points: [{ freqMHz, afH: 20 }], distancesM: [10], rho: 1 }
    const sim = runPowerSimulation(config)!
    const [h, v] = sim.series.map(s => s.points[0])
    expect(h.rawGroundFactor).toBeCloseTo(1 - 10 / Math.sqrt(104), 10)
    expect(h.groundFactor).toBe(0.1)
    expect(h.isDeepNull).toBe(true)
    expect(v.groundFactor).toBeGreaterThan(1.9)
    const baseline = runPowerSimulation({ ...config, rho: 0 })!.series[0].points[0]
    expect(h.cwPowerW / baseline.cwPowerW).toBeCloseTo(100, 9)
    expect(sim.summary.worstH?.recommendedPaW).toBe(h.recommendedPaW)
    expect(sim.summary.worstV?.recommendedPaW).toBe(v.recommendedPaW)
    expect(sim.summary.worst.polarization).toBe('H')
    const trough = groundReflectionFactor(100, 1, 0, 0, 0.88, 'H')!
    expect(trough.isDeepNull).toBe(true)
    expect(trough.clampedFactor).toBeCloseTo(0.12, 10)
  })
})

describe('调制、链路损耗和功率校核', () => {
  it('ISO_AUTO 在 800 MHz 仍为 AM80，以上为 GSM 峰值保持，余量只加一次', () => {
    expect(ISO_GSM_PULSE).toEqual({ widthS: 577e-6, periodS: 4600e-6 })
    const points = [799, 800, 800.001].map(freqMHz => ({ freqMHz, afH: 20 }))
    const [low, edge, high] = runPowerSimulation({ points })!.series[0].points
    expect([low.modulation, edge.modulation, high.modulation]).toEqual(['AM', 'AM', 'PM'])
    expect(edge.pepPowerW / edge.cwPowerW).toBeCloseTo(3.24, 10)
    expect(edge.pepPowerDbm - edge.cwPowerDbm).toBeCloseTo(5.11, 2)
    expect(edge.recommendedPaDbm - edge.pepPowerDbm).toBeCloseTo(3, 10)
    expect(high.pepPowerW).toBe(high.cwPowerW)
    expect(high.dutyPercent).toBeCloseTo(100 * 577 / 4600, 10)
    expect(high.averagePowerW / high.cwPowerW).toBeCloseTo(577 / 4600, 10)
    expect(runPowerSimulation({ ...free, modulation: 'ISO_PM' })!.summary.worst.modulation).toBe('PM')
  })

  it('自定义雷达脉冲、平均保持及 PAPR', () => {
    const pulse = runPowerSimulation({ ...free, modulation: 'CUSTOM',
      customModulation: { type: 'PM', widthS: 1e-6, prfHz: 1e5, conservation: 'average' } })!
    expect(pulse.summary.worst.pepPowerW).toBeCloseTo(300, 9)
    const papr = runPowerSimulation({ ...free, modulation: 'CUSTOM',
      customModulation: { type: 'PAPR', paprDb: 7 } })!.summary.worst
    expect(papr.recommendedPaDbm - papr.cwPowerDbm).toBeCloseTo(7, 10)
  })

  it('H、V 独立 AF，场强和功放在同一频点切段，未覆盖的功放不判超限', () => {
    const points = [100, 200, 300].map(freqMHz => ({
      freqMHz, afH: 20 * Math.log10(freqMHz) - 29.7905, afV: 20 * Math.log10(freqMHz) - 26.7905,
    }))
    const sim = runPowerSimulation({ ...free, points, polarizations: ['H', 'V'],
      targetFieldSegments: [
        { minMHz: 100, maxMHz: 200, targetFieldVPerM: 30 },
        { minMHz: 200, maxMHz: 300, targetFieldVPerM: 60 },
      ],
      paEnvelope: [{ minMHz: 100, maxMHz: 200, ratedPowerW: 100 }, { minMHz: 200, maxMHz: 250, ratedPowerW: 50 }],
    })!
    const [a, b, c] = sim.series[0].points
    expect(b.cwPowerW / a.cwPowerW).toBeCloseTo(4, 10)
    expect(sim.series[1].points[1].cwPowerDbm - b.cwPowerDbm).toBeCloseTo(3, 10)
    expect(a.paExceeded).toBe(false)
    expect(b.paRatedW).toBe(50)
    expect(b.paExceeded).toBe(true)
    expect(c).toMatchObject({ paRatedW: null, paMarginDb: null, paExceeded: false })
    expect(sim.summary.paExceededCount).toBe(2)
    expect(sim.summary.worst.polarization).toBe('V')
  })

  it('导入插损与电缆模型互斥，VSWR 损耗可开关，超出电缆适用范围不外推', () => {
    const cfg = { ...free, points: [{ ...unity, cableLossDb: 2, vswr: 3 }], extraLossDb: 1 }
    const imported = runPowerSimulation(cfg)!.summary.worst
    expect(imported.totalLossDb).toBeCloseTo(3 - 10 * Math.log10(0.75), 10)
    expect(imported.cwPowerW).toBeCloseTo(30 * 10 ** 0.3 / 0.75, 9)
    const cable = { name: 'RG58', lengthM: 5 } as const
    const modeled = runPowerSimulation({ ...cfg, cable, includeVswr: false })!.summary.worst
    expect(modeled.totalLossDb).toBeCloseTo(1 + cableLoss('RG58', 100, 5)!.lossDb, 10)
    expect(runPowerSimulation({ ...cfg, cable, points: [{ ...unity, freqMHz: 1001 }] })).toBeNull()
  })

  it('天线只看端口值，链路损耗与线性余量仅导致功放超限', () => {
    const sim = runPowerSimulation({ ...free, points: [{ ...unity, maxPowerW: 40 }], extraLossDb: 10, marginDb: 10,
      paEnvelope: [{ minMHz: 20, maxMHz: 200, ratedPowerW: 300 }] })!
    const p = sim.summary.worst
    expect(p.antennaCwW).toBeCloseTo(30, 10)
    expect(p.antennaPowerExceeded).toBe(false)
    expect(p.recommendedPaW).toBeCloseTo(3000, 8)
    expect(p.paMarginDb).toBeCloseTo(-10, 10)
    expect(sim.summary.paExceededCount).toBe(1)
    expect(sim.summary.maxPaDeficitDb).toBeCloseTo(10, 10)
    expect(sim.summary.maxPaDeficitW).toBeCloseTo(2700, 8)
    expect(sim.summary.antennaPowerExceededCount).toBe(0)
  })

  it('仅 AM 峰值使天线超限，功放仍足够；恰好等于额定功率时不超限', () => {
    const sim = runPowerSimulation({ ...free, modulation: 'AM80', points: [{ ...unity, maxPowerW: 40 }],
      paEnvelope: [{ minMHz: 100, maxMHz: 100, ratedPowerW: 100 }] })!
    expect(sim.summary.worst.antennaPepW).toBeCloseTo(97.2, 10)
    expect(sim.summary.worst.antennaPowerExceeded).toBe(true)
    expect(sim.summary.antennaPowerExceededCount).toBe(1)
    expect(sim.summary.paExceededCount).toBe(0)
    const exact = runPowerSimulation(free)!.summary.worst.cwPowerW
    const p = runPowerSimulation({ ...free, points: [{ ...unity, maxPowerW: exact }],
      paEnvelope: [{ minMHz: 20, maxMHz: 200, ratedPowerW: exact }] })!.summary.worst
    expect(p.paExceeded).toBe(false)
    expect(p.antennaPowerExceeded).toBe(false)
  })

  it('CSV 包含 BOM、几何和全序列，型号含引号及逗号时转义', () => {
    const sim = runPowerSimulation({ points: [{ ...unity, antennaModel: 'A,"B"' }], distancesM: [1, 3, 10] })!
    const csv = exportSimulationCsv(sim)!
    expect(csv.startsWith('\uFEFF# ISO 11452-2')).toBe(true)
    expect(csv).toContain('d=1/3/10 m | ht=1 m | hr=1 m | rho=0')
    const rows = csv.trim().split('\r\n').filter(line => !line.startsWith('#'))
    expect(rows).toHaveLength(7)
    expect(rows[0]).toContain('paMarginDb,paExceeded')
    expect(rows[0]).toContain('antennaPowerExceeded')
    expect(rows[6]).toContain('10,V,100,"A,""B"""')
    expect(csv).not.toMatch(/NaN|Infinity|undefined|null/)
    sim.series[0].points[0].cwPowerW = Infinity
    expect(exportSimulationCsv(sim)).toBeNull()
  })
})

describe('非法输入与数值边界', () => {
  it('空表、坏数值、非法单位和极端增益均安全拒绝', () => {
    for (const text of ['', '# 只有注释', '1e309 1', '1 Infinity', '1 NaN', '1e-320 1', '1 1e308', null as never]) {
      const parsed = parseAntennaTable(text)
      expect(parsed.points).toEqual([])
      expect(parsed.error).toMatch(/[\u4e00-\u9fa5]/)
      checkFinite(parsed)
    }
    expect(parseAntennaTable('1 2', { freqUnit: 'Hz' as never }).error).toBeTruthy()
    expect(interpolateCurve([], 10)).toBeNull()
    expect(interpolateCurve([unity, unity], 100)).toBeNull()
    expect(interpolateCurve([null as never, unity], 100)).toBeNull()
    expect(buildSplicedAntennaPoints([])).toBeNull()
    expect(buildSplicedAntennaPoints([{ minMHz: 1, maxMHz: 2, antenna: { model: 'A', points: curve } }])).toBeNull()
    expect(exportSimulationCsv(null as never)).toBeNull()
  })

  it.each([NaN, Infinity, -Infinity, -1, 0])('非法频率、距离或场强 %s', n => {
    expect(groundReflectionFactor(n, 1, 1, 1, 1, 'H')).toBeNull()
    expect(groundReflectionFactor(100, n, 1, 1, 0, 'V')).toBeNull()
    expect(interpolateCurve(curve, n)).toBeNull()
    expect(runPowerSimulation({ ...free, distancesM: [n] })).toBeNull()
    expect(runPowerSimulation({ ...free, targetFieldVPerM: n })).toBeNull()
  })

  it('不接受无效选项、曲线、部分覆盖的场强表、溢出和下溢', () => {
    const bad: PowerSimulationConfig[] = [
      { points: [] }, { points: [{ ...unity, afH: NaN }] }, { points: [{ ...unity, afV: Infinity }] },
      { points: [{ ...unity, vswr: 0.99 }] }, { points: [{ ...unity, cableLossDb: -1 }] },
      { points: [{ ...unity, maxPowerW: 0 }] }, { segments: [] }, { distancesM: [] }, { polarizations: [] },
      { rho: -0.1 }, { rho: 1.01 }, { antennaHeightM: -1 }, { dutHeightM: NaN },
      { modulation: 'CUSTOM' }, { modulation: 'CUSTOM', customModulation: { type: 'PM', dutyPercent: 101 } },
      { targetFieldSegments: [{ minMHz: 1, maxMHz: 2, targetFieldVPerM: 10 }] },
      { paEnvelope: [{ minMHz: 10, maxMHz: 20, ratedPowerW: Infinity }] },
      { marginDb: -1 }, { marginDb: 1e6 }, { extraLossDb: 1e6 }, { targetFieldVPerM: Number.MAX_VALUE },
      { targetFieldVPerM: Number.MIN_VALUE }, { distancesM: [Number.MIN_VALUE] },
    ]
    for (const cfg of bad) expect(runPowerSimulation({ ...free, ...cfg })).toBeNull()
    expect(runPowerSimulation(null as never)).toBeNull()
    expect(groundReflectionFactor(Number.MAX_VALUE, 1, 1, 1, 1, 'H')).toBeNull()
    expect(groundReflectionFactor(100, 1, 1, 1, 1.1, 'V')).toBeNull()
  })
})
