import { describe, expect, it, vi } from 'vitest'
import * as XLSX from 'xlsx'
import {
  FIELD_PROBES, ISO_11452_2_ANTENNAS, RADAR_PULSE_ANTENNAS, RADAR_PULSE_PRESETS, SCHWARZBECK_ANTENNAS,
  exportRadarPulseCsv, exportSimulationCsv, parseEquipmentCsv, parseEquipmentWorkbook, parseLimsEquipmentJson,
  runPowerSimulation, runRadarPulseSimulation, type RadarPulseConfig,
} from '../src/engine'
import { buildLimsExportPayload, parseLimsParams, postSimResultToLims, subscribeLimsMessages } from '../src/utils/limsBridge'

const rss = FIELD_PROBES[0]
const iso = (id: string) => ISO_11452_2_ANTENNAS.find(a => a.id === id)!
const unity = { freqMHz: 100, afH: 10.2095 }

function checkFinite(value: unknown) {
  if (typeof value === 'number') expect(Number.isFinite(value)).toBe(true)
  if (value && typeof value === 'object') Object.values(value).forEach(checkFinite)
}

describe('V3 天线库、参考点与三段组合', () => {
  it('保持八款原库和 V2 额定值，V3 报价配置复用 J 曲线', () => {
    expect(SCHWARZBECK_ANTENNAS).toHaveLength(8)
    expect(SCHWARZBECK_ANTENNAS.at(-1)?.maxPowerW).toBe(500)
    expect(ISO_11452_2_ANTENNAS).toHaveLength(13)
    expect(iso('bbha-9120j').maxPowerW).toBe(400)
    expect(RADAR_PULSE_ANTENNAS[1]).toBe(iso('bbha-9120j'))
    expect(ISO_11452_2_ANTENNAS.slice(8).map(a => [a.id, a.minMHz, a.maxMHz, a.maxPowerW, a.geometryType])).toEqual([
      ['tdk-efg-02', 0.01, 100, 3500, 'efg'], ['tdk-hpba-2510', 25, 100, 3500, 'hpba'],
      ['bbae-9179-9134-4', 20, 200, 1000, 'biconical'], ['bbae-6130-9134-4', 20, 200, 1000, 'biconical'],
      ['stlp-9128-esp', 70, 3000, 1000, 'log-periodic'],
    ])
    expect(iso('tdk-efg-02').typicalNote).toContain('近场')
    expect(iso('stlp-9128-esp').typicalNote).toContain('2000 W')
    expect(RADAR_PULSE_ANTENNAS.map(a => [a.id, a.minMHz, a.maxMHz, a.maxPowerW])).toEqual([
      ['bbha-9120k', 400, 1600, 1700], ['bbha-9120j', 800, 6200, 400], ['bbha-9120je', 800, 8500, 400],
      ['bbha-9120dp', 1000, 18000, 400], ['sgh-wr650', 1120, 1700, 2500], ['sgh-wr284', 2600, 3950, 2500],
    ])
    for (const a of [...ISO_11452_2_ANTENNAS, ...RADAR_PULSE_ANTENNAS]) {
      expect(a.brand).toBeTruthy()
      expect(a.referencePointZh).toBeTruthy()
      expect(a.referencePointEn).toBeTruthy()
      expect(a.points[0].freqMHz).toBe(a.minMHz)
      expect(a.points.at(-1)?.freqMHz).toBe(a.maxMHz)
      expect(a.points.every((p, i) => !i || p.freqMHz > a.points[i - 1].freqMHz)).toBe(true)
      expect(runPowerSimulation({ points: a.points })).not.toBeNull()
    }
  })

  it.each(ISO_11452_2_ANTENNAS.slice(8, 12))('$model 与 STLP、J 在共同覆盖区切换', antenna => {
    const middle = iso('stlp-9128-esp')
    const result = runPowerSimulation({ fieldProbe: rss, polarizations: ['V'], segments: [
      { antenna, minMHz: antenna.minMHz, maxMHz: 80 },
      { antenna: middle, minMHz: 80, maxMHz: 1000 },
      { antenna: iso('bbha-9120j'), minMHz: 1000, maxMHz: 6200 },
    ] })!
    const points = result.series[0].points
    expect(points[0].freqMHz).toBe(antenna.minMHz)
    expect(result.spliceFreqsMHz).toEqual([80, 1000])
    expect(points.find(p => p.freqMHz === 80)?.antennaModel).toBe(middle.model)
    expect(points.at(-1)?.antennaMaxPowerW).toBe(400)
    expect(result.summary.probeFreqExceededCount).toBe(antenna.geometryType === 'efg' ? 5 : 0)
    checkFinite(result)
  })
})

describe('场强探头校核与报表', () => {
  it('20 MHz–8 GHz 全段 AM80，统计每个距离和极化', () => {
    expect(FIELD_PROBES.map(p => [p.minMHz, p.maxMHz, p.minVPerM, p.maxVPerM])).toEqual([
      [20, 10000, 0.5, 750], [0.1, 6000, 0.5, 800], [0.1, 6000, 2, 1000], [0.01, 9250, 0.5, 500],
    ])
    const cfg = { modulation: 'AM80' as const, fieldProbe: rss, distancesM: [1, 3] }
    const pass = runPowerSimulation(cfg)!
    expect(pass.summary).toMatchObject({ probeFreqExceededCount: 0, probeFieldExceededCount: 0, probeMaxPeakFieldVPerM: 180 })
    const fail = runPowerSimulation({ ...cfg, targetFieldVPerM: 500 })!
    expect(fail.summary.probeMaxPeakFieldVPerM).toBe(900)
    expect(fail.summary.probeFieldExceededCount).toBe(fail.series[0].points.length * 4)
    expect(fail.summary.worst).toMatchObject({ probeExceeded: true, probeFieldOutOfRange: true, probeFreqOutOfRange: false })
  })

  it('标称频段闭区间，低于下限的目标不能因 AM 抬升而通过', () => {
    const points = [1, 20, 10000, 11000].map(freqMHz => ({ freqMHz, afH: 20 }))
    const result = runPowerSimulation({ points, fieldProbe: rss, modulation: 'AM80', targetFieldVPerM: 0.4 })!
    expect(result.series[0].points.map(p => p.probeFreqOutOfRange)).toEqual([true, false, false, true])
    expect(result.summary.probeFreqExceededCount).toBe(4)
    expect(result.summary.probeFieldExceededCount).toBe(8)
    for (const modulation of ['CW', 'ISO_PM'] as const) {
      expect(runPowerSimulation({ points: [unity], fieldProbe: rss, modulation, targetFieldVPerM: 750 })!.summary.worst)
        .toMatchObject({ peakFieldVPerM: 750, probeExceeded: false })
    }
    expect(runPowerSimulation({})!.summary.probeMaxPeakFieldVPerM).toBeNull()
    const custom = runPowerSimulation({ points: [unity], modulation: 'CUSTOM',
      customModulation: { type: 'AM', depthPercent: 50 }, fieldProbe: rss })!
    expect(custom.summary.probeMaxPeakFieldVPerM).toBe(150)
  })

  it('双语表头、型号引号与校核结果，旧导出默认中文', () => {
    const sim = runPowerSimulation({ points: [unity], fieldProbe: { ...rss, model: 'Probe,"A"' } })!
    const zh = exportSimulationCsv(sim)!
    expect(zh).toBe(exportSimulationCsv(sim, 'zh'))
    expect(zh).toContain('频率(MHz)')
    expect(zh).toContain('探头超量程')
    const en = exportSimulationCsv(sim, 'en')!
    expect(en).toContain('freqMHz')
    expect(en).toContain('probeFieldOutOfRange,probeExceeded,probeModel')
    expect(en).toContain('180,false,false,false,"Probe,""A"""')
    sim.series[0].points[0].peakFieldVPerM = Infinity
    expect(exportSimulationCsv(sim)).toBeNull()
  })

  it.each([{ minMHz: 11000 }, { maxVPerM: NaN }, { minVPerM: -1 }, { maxMHz: Infinity }, { model: '' }])(
    '拒绝非法探头 %j', values => {
      expect(runPowerSimulation({ fieldProbe: { ...rss, ...values } })).toBeNull()
    })
})

// 按 PRD §2.3 的 DEKRA 报价型号及规格复原明细，含封面、分节、合并列留空、跨行说明与商务尾行。
const quote = '\uFEFF' + [
  'DEKRA 汽车零部件 EMC 测试系统报价',
  '系统名称,数量,金额', '射频功放系统,1,"10,000"', '',
  '序号,设备名称,规格,品牌,型号,满足标准,数量',
  '一,辐射抗扰度测试系统,,,,,',
  '1,功率放大器,"80MHz-1GHz, 1200W\n含""远控""接口",TESEQ,CBA 1G-1200D,ISO 11452-2,1',
  '2,功率放大器,"0.8GHz-6.0GHz,200W",TESEQ,CBA 6G-200D,,1',
  '3,手持功放,1–1000 MHz 100W,TESEQ,CBA 1G-100D,,1',
  '4,手持功放,1GHz ~ 6GHz 30 W,TESEQ,CBA 6G-030D,,1',
  '5,发射天线,"(70)80-3000(4000) MHz, 1 kW",Schwarzbeck,STLP 9128 Esp-7/16,,1',
  '6,喇叭天线,"800MHz-6.2GHz,400W",Schwarzbeck,BBHA 9120J,,1',
  '7,场强探头,"20MHz-10GHz\n0.5-750V/m, 光纤20m",Raditeq,RSS2010H-SET,,1',
  '8,射频开关,,TESTX,RFSU 44061,,1',
  '9,定向耦合器,,Bonn,BDC 0210-40/150,,1',
  '10,定向耦合器,,Bonn,BDC 1060-40/500,,1',
  '11,射频线缆,6GHz,H&S,RF cable 6GHz,,1',
  '12,功率探头,,Raditeq,RPR2006P,,1',
  '13,信号发生器,6GHz,Other,SG,,1',
  ',功放小计,1000W,,,,', ',商务条款,天线与功放交货日期待确认,,,,',
].join('\r\n')

describe('DEKRA 设备清单', () => {
  it('报价 CSV 的 4 台功放、天线、场强探头及附件', () => {
    const data = parseEquipmentCsv(quote)
    expect(data.error).toBeNull()
    expect(data.sourceType).toBe('csv')
    expect(data.pas.map(p => [p.minMHz, p.maxMHz, p.ratedPowerW])).toEqual([
      [80, 1000, 1200], [800, 6000, 200], [1, 1000, 100], [1000, 6000, 30],
    ])
    expect(data.pas[0].spec).toContain('1200W\n含"远控"接口')
    expect(data.antennas.map(a => [a.presetId, a.minMHz, a.maxMHz, a.maxPowerW])).toEqual([
      ['stlp-9128-esp', 80, 3000, 1000], ['bbha-9120j', 800, 6200, 400],
    ])
    expect(data.probes).toHaveLength(1)
    expect(data.probes[0]).toMatchObject({ model: rss.model, minMHz: 20, maxMHz: 10000, minVPerM: 0.5, maxVPerM: 750 })
    expect(data.accessories.map(p => [p.kind, p.lossDb])).toEqual([
      ['switch', 0.5], ['coupler', 0.5], ['coupler', 0.5], ['cable', 1.5], ['power-probe', 0],
    ])
    checkFinite(data)
  })

  it('清单规格优先于型号默认值，未知型号也按混合单位提取', () => {
    const data = parseEquipmentCsv([
      '设备名称/Name,型号/Model,主要技术规格,品牌/Brand',
      '功放,CBA 1G-1200D,"90MHz-0.95GHz, 1 kW",TESEQ',
      'PA,Custom,"50kHz-30MHz, 250W",Other',
      'Field Probe,RSS2010H-SET,"25MHz–9.5GHz, 1.5-700V/m",Raditeq',
      'Antenna,BBHA 9120J,0.9GHz-5GHz 350W,Schwarzbeck',
      '商务条款,,,',
      '功放,保修,1年,',
    ].join('\n'))
    expect(data.pas.map(p => [p.minMHz, p.maxMHz, p.ratedPowerW])).toEqual([[90, 950, 1000], [0.05, 30, 250]])
    expect(data.probes[0]).toMatchObject({ minMHz: 25, maxMHz: 9500, minVPerM: 1.5, maxVPerM: 700 })
    expect(data.antennas[0]).toMatchObject({ minMHz: 900, maxMHz: 5000, maxPowerW: 350 })
  })

  it('按选中的两台主功放和两根天线装配，在 1000 MHz 切换', () => {
    const { pas, antennas, probes, accessories } = parseEquipmentCsv(quote)
    const probe = probes[0]
    const result = runPowerSimulation({
      segments: antennas.map((a, i) => ({ minMHz: i ? 1000 : a.minMHz!, maxMHz: i ? 6000 : 1000,
        antenna: { model: a.model, points: a.points, maxPowerW: a.maxPowerW! } })),
      paEnvelope: pas.slice(0, 2).map((p, i) => ({ minMHz: i ? 1000 : p.minMHz!, maxMHz: p.maxMHz!, ratedPowerW: p.ratedPowerW! })),
      fieldProbe: { model: probe.model, minMHz: probe.minMHz!, maxMHz: probe.maxMHz!,
        minVPerM: probe.minVPerM!, maxVPerM: probe.maxVPerM! },
      extraLossDb: accessories.filter(a => !a.model.startsWith('BDC 1060')).reduce((sum, a) => sum + a.lossDb, 0),
    })!
    const points = result.series[0].points
    expect(points[0]).toMatchObject({ freqMHz: 80, paRatedW: 1200, totalLossDb: 2.5 })
    expect(points.find(p => p.freqMHz === 1000)).toMatchObject({ antennaModel: 'BBHA 9120J', paRatedW: 200 })
    expect(points.at(-1)?.freqMHz).toBe(6000)
    expect(result.summary.probeFreqExceededCount).toBe(0)
  })

  it.each(['xlsx', 'xls'] as const)('内存 %s，多表、多次表头和 kHz', bookType => {
    const book = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([['商务汇总'], ['功放', '总价']]), 'Cover')
    XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([
      ['EMS'], [], ['Brand', 'Name', 'Model', 'Spec'], ['TDK', 'Antenna', 'EFG-02', '10 kHz–100MHz 3.5 kW'],
      ['型号', '设备名称', '规格'], ['CBA 6G-030D', '功放', ''],
    ]), 'A')
    XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([
      ['Name', 'Spec', 'Model'], ['Field Probe', '100kHz-6GHz 2-1000 V/m', 'FL7006'],
    ]), 'B')
    const result = parseEquipmentWorkbook(XLSX.write(book, { type: 'array', bookType }))
    expect(result.sourceType).toBe('excel')
    expect(result.antennas[0]).toMatchObject({ minMHz: 0.01, maxMHz: 100, maxPowerW: 3500, presetId: 'tdk-efg-02' })
    expect(result.pas[0]).toMatchObject({ ratedPowerW: 30, minMHz: 1000, maxMHz: 6000 })
    expect(result.probes[0]).toMatchObject({ minMHz: 0.1, maxMHz: 6000, minVPerM: 2, maxVPerM: 1000 })
  })

  it('TSV 型号消歧和未匹配的手持天线', () => {
    const items = parseEquipmentCsv('Name\tModel\nAntenna\tBBHA 9120 K\nAntenna\tBBHA9120JE\nAntenna\tBBHA 9120DP\n天线\tSBA 9113')
    expect(items.antennas.map(a => a.presetId)).toEqual(['bbha-9120k', 'bbha-9120je', 'bbha-9120dp', null])
    expect(items.antennas[3].points).toEqual([])
    expect(items.warnings.join('')).toContain('SBA 9113')
  })
})

describe('EquipmentOut 与 LIMS 桥接', () => {
  const records = [
    { asset_code: 'ANT-1', name: 'EMC Antenna', manufacturer: 'Schwarzbeck', model_no: 'BBHA 9120J',
      serial_no: '0003', specs_note: '0.8GHz-6.2GHz, 400W', vswr: 2, cal_state: 'EXPIRED', days_remaining: -2,
      asset_status: '维修中', band_cal_json: { points: [
        { freq_mhz: 1400, af_db_per_m: 23 }, { freq_mhz: 1200, af_db_per_m: 22 },
        { freq_mhz: 1300, insertion_loss_db: 3 },
      ] } },
    { asset_code: 'PA-2', name: '功放', manufacturer: 'TESEQ', model_no: 'CBA 1G-1200D',
      specs_note: '配套 STLP 9128 Esp-7/16', asset_status: '停用', days_remaining: null },
    { asset_code: 'PR-3', name: '场强探头', model_no: 'RSS2010H-SET', cal_state: 'OK', days_remaining: -1 },
    { asset_code: 'CB-4', name: '附件', specs_note: 'RF cable 6GHz', asset_status: '使用中',
      band_cal_json: '{"100MHz":{"lossDb":0.3},"500MHz":{"lossDb":0.9}}' },
    { asset_code: 'ANT-5', name: '天线', model_no: 'BBHA9120K', band_cal_json: { band: { u: 1.2, k: 2 } } },
  ]
  it('映射资产、状态、实测曲线和失配，保留独立实测插损频点', () => {
    const result = parseLimsEquipmentJson(JSON.stringify(records))
    expect(result).toEqual(parseLimsEquipmentJson(records))
    expect(result.sourceType).toBe('lims')
    const [ant, reference] = result.antennas
    expect(ant).toMatchObject({ assetCode: 'ANT-1', brand: 'Schwarzbeck', serialNo: '0003', vswr: 2,
      calState: 'EXPIRED', daysRemaining: -2, assetStatus: '维修中', presetId: 'bbha-9120j',
      minMHz: 1200, maxMHz: 1400, curveSource: 'measured' })
    expect(ant.points[0]).toMatchObject({ freqMHz: 1200, afH: 22, vswr: 2 })
    expect(ant.points[1]).toMatchObject({ freqMHz: 1300, cableLossDb: 3 })
    const sim = runPowerSimulation({ points: ant.points, extraLossDb: 0 })!
    expect(sim.series[0].points[1].totalLossDb).toBeCloseTo(3 - 10 * Math.log10(8 / 9), 10)
    expect(reference).toMatchObject({ presetId: 'bbha-9120k', curveSource: 'preset' })
    expect(result.pas[0]).toMatchObject({ ratedPowerW: 1200, daysRemaining: null })
    expect(result.probes[0].maxVPerM).toBe(750)
    expect(result.accessories[0].lossDb).toBe(0.9)
    expect(result.accessories[0].lossCurve).toHaveLength(2)
    const warnings = result.warnings.join('\n')
    expect(warnings).toMatch(/ANT-1.*校准过期/)
    expect(warnings).toMatch(/ANT-1.*维修/)
    expect(warnings).toMatch(/PA-2.*停用/)
    expect(warnings).toMatch(/PR-3.*过期/)
    checkFinite(result)
  })

  it('空表、损坏 JSON 与非有限数字有明确提示', () => {
    for (const result of [parseEquipmentCsv(''), parseEquipmentWorkbook(new ArrayBuffer(0)),
      parseEquipmentCsv('商务汇总,总价'), parseLimsEquipmentJson('{'), parseLimsEquipmentJson('{}'),
      parseLimsEquipmentJson([null, 'abc'])]) {
      expect(result.error).toMatch(/[\u4e00-\u9fa5].*[a-z]/i)
      checkFinite(result)
    }
    const result = parseLimsEquipmentJson([{ name: '天线', vswr: Infinity, days_remaining: NaN, band_cal_json: '{"a":1e999}' }])
    expect(result.warnings.length).toBeGreaterThan(2)
    checkFinite(result)
  })

  it('查询参数与 hash 路由可组合', () => {
    expect(parseLimsParams('?embed=lims&lang=zh')).toEqual({ isEmbedded: true, lang: 'zh' })
    expect(parseLimsParams('/emc/?lang=zh#power-simulation?embed=lims&lang=en')).toEqual({ isEmbedded: true, lang: 'en' })
    expect(parseLimsParams('?lang=other')).toEqual({ isEmbedded: false, lang: undefined })
  })

  it('只接受指定父窗口的同源数组，回传明确 origin，退订有效', () => {
    const parent = { postMessage: vi.fn() }
    const origin = 'https://lims.example'
    const frame = Object.assign(new EventTarget(), { parent, location: { origin } })
    vi.stubGlobal('window', frame)
    try {
      const received = vi.fn()
      const unsubscribe = subscribeLimsMessages(received)
      function dispatch(source: unknown, from: string, payload: unknown, type = 'LIMS_LOAD_EQUIPMENT') {
        frame.dispatchEvent(Object.assign(new Event('message'), { source, origin: from, data: { type, payload } }))
      }
      dispatch({}, origin, records)
      dispatch(parent, 'https://other.example', records)
      dispatch(parent, origin, {})
      dispatch(parent, origin, records, 'other')
      expect(received).not.toHaveBeenCalled()
      dispatch(parent, origin, records)
      expect(received).toHaveBeenCalledWith(records)
      unsubscribe()
      dispatch(parent, origin, records)
      expect(received).toHaveBeenCalledTimes(1)
      const payload = { ok: true }
      expect(postSimResultToLims(payload, '*')).toBe(false)
      expect(postSimResultToLims(payload)).toBe(true)
      expect(parent.postMessage).toHaveBeenCalledWith({ type: 'EMC_SIM_RESULT', payload }, origin)
      parent.postMessage.mockImplementation(() => { throw new Error('unavailable') })
      expect(postSimResultToLims(payload)).toBe(false)
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('导出工况、去重资产、最差点和三项校核，缺段与未启用不判通过', () => {
    const sim = runPowerSimulation({ points: [{ ...unity, maxPowerW: 1 }], fieldProbe: rss,
      paEnvelope: [{ minMHz: 100, maxMHz: 100, ratedPowerW: 1 }] })!
    const payload = buildLimsExportPayload(sim, { equipment: records, assetCodes: ['ANT-1'] })!
    expect(payload.equipment).toHaveLength(5)
    expect(payload.timestamp).toMatch(/Z$/)
    expect(payload.conditions.fieldProbe?.model).toBe(rss.model)
    expect(payload.worst).toEqual(sim.summary.worst)
    expect(payload.checks).toEqual({ pa: 'fail', antenna: 'fail', probe: 'pass' })
    const partial = runPowerSimulation({ points: [unity, { ...unity, freqMHz: 200 }], fieldProbe: rss,
      targetFieldVPerM: 500, paEnvelope: [{ minMHz: 100, maxMHz: 100, ratedPowerW: 1e9 }] })!
    expect(buildLimsExportPayload(partial, {})?.checks).toEqual({ pa: 'partial', antenna: 'unchecked', probe: 'fail' })
    expect(buildLimsExportPayload(runPowerSimulation({ points: [unity] })!, {})?.checks)
      .toEqual({ pa: 'unchecked', antenna: 'unchecked', probe: 'unchecked' })
    sim.summary.worst.recommendedPaW = Infinity
    expect(buildLimsExportPayload(sim)).toBeNull()
  })
})

describe('Radar Pulse 峰值校准', () => {
  const cfg: RadarPulseConfig = {
    ...RADAR_PULSE_PRESETS[0], antenna: { points: [1200, 1400].map(freqMHz =>
      ({ freqMHz, afH: 20 * Math.log10(freqMHz) - 29.7905 })), maxPowerW: 20 },
    totalLossDb: 10, marginDb: 10, cwCalFieldVPerM: 20, paPeakRatedW: 200000, fieldProbe: rss,
  }

  it('3 μs / 300 Hz 与 20 → 600 V/m，链路损耗、余量与占空比各一次', () => {
    const result = runRadarPulseSimulation(cfg)!
    expect(result.dutyCycle).toBeCloseTo(0.0009, 14)
    expect(result.periodUs).toBeCloseTo(1e6 / 300, 10)
    expect(result.peakToAvgDb).toBeCloseTo(30.4576, 4)
    expect(result.cwScaleUpDb).toBeCloseTo(29.5424, 4)
    const p = result.points[0]
    expect(p.gainDbi).toBeCloseTo(0, 10)
    expect(p.peakAntPowerW).toBeCloseTo(12000, 8)
    expect(p.peakFwdPowerW).toBeCloseTo(120000, 7)
    expect(p.recommendedPaPeakW).toBeCloseTo(1200000, 6)
    expect(p.avgFwdPowerW).toBeCloseTo(108, 9)
    expect(p.peakVoltage50OhmV).toBeCloseTo(Math.sqrt(12000000), 8)
    expect(p.cwCalPowerW).toBeCloseTo(120000 / 900, 9)
    expect(p.recommendedPaPeakDbm - p.peakFwdPowerDbm).toBeCloseTo(10, 10)
    expect(p.peakFwdPowerDbm - p.avgFwdPowerDbm).toBeCloseTo(result.peakToAvgDb, 10)
    expect(p).toMatchObject({ paExceeded: true, antennaAvgExceeded: false, antennaPeakExceeded: true, probeExceeded: false })
    expect(result.warnings.join('')).toContain('宽带峰值功率计')
    checkFinite(result)
  })

  it.each([
    [0, 0, 1200, 1400], [1, 5, 2700, 3100], [2, 1, 1200, 3100],
  ])('预设 %i 的频段端点、覆盖缺口、功放与探头校核', (preset, antenna, start, stop) => {
    const result = runRadarPulseSimulation({ ...RADAR_PULSE_PRESETS[preset], antenna: RADAR_PULSE_ANTENNAS[antenna],
      totalLossDb: 0, marginDb: 0, fieldProbe: FIELD_PROBES[3], paPeakRatedW: 1 })!
    expect(result.points[0].freqMHz).toBe(start)
    expect(result.points.at(-1)?.freqMHz).toBe(stop)
    expect(result.points.every(p => p.freqMHz <= 1400 || p.freqMHz >= 2700)).toBe(true)
    expect(result.cwScaleUpDb).toBeNull()
    for (const p of result.points) {
      expect(p.peakFwdPowerW).toBeCloseTo(600 ** 2 / (30 * 10 ** (p.gainDbi / 10)), 8)
      expect(p.peakVoltage50OhmV).toBeCloseTo(Math.sqrt(100 * p.peakFwdPowerW), 8)
      expect(p.paExceeded && p.probeExceeded).toBe(true)
      expect(p.cwCalPowerW).toBeNull()
    }
    checkFinite(result)
  })

  it('自定义点数、缩距、平均热功率告警和双语 CSV', () => {
    const result = runRadarPulseSimulation({ ...cfg, distanceM: 0.5, bands: [{ ...cfg.bands[0], pointCount: 3 }],
      pulseWidthUs: 100, prfHz: 1000, fieldProbe: { ...rss, minMHz: 1250 } })!
    expect(result.points.map(p => p.freqMHz)).toEqual([1200, 1300, 1400])
    expect(result.points[0].peakAntPowerW).toBeCloseTo(3000, 8)
    expect(result.points[0].antennaAvgExceeded).toBe(true)
    expect(result.points.map(p => p.probeExceeded)).toEqual([true, false, false])
    expect(exportRadarPulseCsv(result)).toContain('50Ω峰值电压')
    const csv = exportRadarPulseCsv(result, 'en')!
    expect(csv).toContain('peakFwdPowerW')
    expect(csv).toContain(rss.model)
    expect(csv).not.toMatch(/NaN|Infinity|undefined|null/)
    result.points[0].avgFwdPowerW = NaN
    expect(exportRadarPulseCsv(result)).toBeNull()
  })

  it('拒绝越界频段、异常时间、无效曲线、零分母和溢出', () => {
    const invalid: Partial<RadarPulseConfig>[] = [
      { bands: [] }, { bands: [{ minMHz: 1000, maxMHz: 1400 }] }, { bands: [{ minMHz: 1400, maxMHz: 1200 }] },
      { bands: [{ ...cfg.bands[0], pointCount: Infinity }] }, { antenna: { points: [], maxPowerW: 1 } },
      { antenna: { points: [unity], maxPowerW: 0 } }, { distanceM: -1 }, { totalLossDb: 1e6 }, { marginDb: -1 },
      { paPeakRatedW: 0 }, { cwCalFieldVPerM: 0 }, { cwCalFieldVPerM: Number.MIN_VALUE },
      { pulseWidthUs: 0 }, { pulseWidthUs: 101 }, { prfHz: 0 }, { prfHz: 10001 }, { prfHz: NaN },
      { targetPeakFieldVPerM: Infinity }, { targetPeakFieldVPerM: Number.MAX_VALUE }, { targetPeakFieldVPerM: 0 },
      { fieldProbe: { ...rss, maxVPerM: Infinity } },
    ]
    for (const entry of invalid) expect(runRadarPulseSimulation({ ...cfg, ...entry })).toBeNull()
    expect(runRadarPulseSimulation(null as never)).toBeNull()
    expect(exportRadarPulseCsv(null as never)).toBeNull()
  })
})
