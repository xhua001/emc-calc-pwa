import { afterEach, describe, expect, it, vi } from 'vitest'
import * as XLSX from 'xlsx'
import {
  FIELD_PROBES, RADIATED_IMMUNITY_STANDARDS, SCHWARZBECK_ANTENNAS,
  exportSimulationCsv, parseEquipmentCsv, parseEquipmentWorkbook, parseLimsEquipmentJson, runPowerSimulation,
} from '../src/engine'
import {
  buildLimsExportPayload, DEFAULT_LIMS_ORIGINS, postSimResultToLims, subscribeLimsMessages,
} from '../src/utils/limsBridge'

const unity = { freqMHz: 100, afH: 10.2095 }
const emc = 'https://emc.willing01.site'
const lims = 'https://lims.willing01.site'

function embed(ancestor?: string) {
  const parent = { postMessage: vi.fn() }
  const frame = Object.assign(new EventTarget(), { parent, location: { origin: emc, ancestorOrigins: ancestor ? [ancestor] : [] } })
  vi.stubGlobal('window', frame)
  function send(origin: string, payload: unknown = [], source: unknown = parent, type = 'LIMS_LOAD_EQUIPMENT') {
    frame.dispatchEvent(Object.assign(new Event('message'), { source, origin, data: { type, payload } }))
  }
  return { send, post: parent.postMessage }
}

describe('V3.2 LIMS 回传与可信父窗口', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.unstubAllEnvs()
  })

  it('最差点保留原字段，推荐功率含余量，前向功率取 PEP', () => {
    const sim = runPowerSimulation({ points: [unity], distancesM: [1, 3], modulation: 'AM80', marginDb: 3 })!
    const original = { ...sim.summary.worst }
    const payload = buildLimsExportPayload(sim)!
    expect(original.distanceM).toBe(3)
    expect(original.recommendedPaW).toBeGreaterThan(original.pepPowerW)
    expect(payload.worst).toEqual({ ...original, paRecommendedW: original.recommendedPaW, paForwardW: original.pepPowerW })
    expect(payload.worst).not.toBe(sim.summary.worst)
    expect(sim.summary.worst).toEqual(original)
    expect(JSON.parse(JSON.stringify(payload)).worst).toEqual(original)
  })

  it('仅合法父站设备消息可切换回传地址，非法消息不能覆盖已验证来源', () => {
    const { send, post } = embed()
    const receive = vi.fn()
    const off = subscribeLimsMessages(receive)
    expect(DEFAULT_LIMS_ORIGINS).toContain(lims)
    send(lims + '.example.org')
    send(lims, [], {})
    send(lims, {})
    send(lims, [], undefined, 'OTHER')
    expect(receive).not.toHaveBeenCalled()
    const rows = [{ asset_code: 'PA-1' }]
    send(lims, rows)
    send(emc, {})
    send(emc, [], {})
    expect(receive).toHaveBeenCalledTimes(1)
    expect(receive).toHaveBeenCalledWith(rows)
    const payload = { ok: true }
    expect(postSimResultToLims(payload)).toBe(true)
    expect(post).toHaveBeenCalledTimes(1)
    expect(post).toHaveBeenCalledWith({ type: 'EMC_SIM_RESULT', payload }, lims)
    send(emc)
    off()
    send(lims)
    expect(receive).toHaveBeenCalledTimes(2)
    expect(postSimResultToLims(payload)).toBe(true)
    expect(post).toHaveBeenLastCalledWith(expect.anything(), emc)
  })

  it('无设备消息时覆盖同源与跨子域，明确目标时仅发送一次', () => {
    const { post } = embed()
    expect(postSimResultToLims({})).toBe(true)
    const targets = post.mock.calls.map(call => call[1])
    expect(new Set(targets)).toEqual(new Set([emc, ...DEFAULT_LIMS_ORIGINS]))
    expect(targets).not.toContain('*')
    post.mockClear()
    for (const origin of ['*', 'null', lims + '/path', 'file:///']) {
      expect(postSimResultToLims({}, origin)).toBe(false)
    }
    expect(postSimResultToLims({}, lims)).toBe(true)
    expect(post).toHaveBeenCalledTimes(1)
    expect(post).toHaveBeenCalledWith(expect.anything(), lims)
  })

  it('显式单值和数组白名单覆盖默认值，拒绝通配符及空列表', () => {
    const { send, post } = embed()
    const custom = 'https://lab.example'
    for (const allowed of [custom, [custom, 'https://lab2.example', '*']] as const) {
      const receive = vi.fn()
      const off = subscribeLimsMessages(receive, allowed)
      send(emc)
      send(lims)
      send('*')
      send(custom)
      expect(receive).toHaveBeenCalledTimes(1)
      postSimResultToLims({})
      expect(post).toHaveBeenLastCalledWith(expect.anything(), custom)
      if (typeof allowed !== 'string') {
        send(allowed[1])
        expect(receive).toHaveBeenCalledTimes(2)
      }
      off()
    }
    const receive = vi.fn()
    const off = subscribeLimsMessages(receive, [])
    send(custom)
    send(emc)
    expect(receive).not.toHaveBeenCalled()
    expect(postSimResultToLims({})).toBe(false)
    off()
  })

  it('握手前浏览器可识别父源时，仅向匹配白名单的父源回传', () => {
    const { post } = embed(lims)
    expect(postSimResultToLims({})).toBe(true)
    expect(post).toHaveBeenCalledTimes(1)
    expect(post).toHaveBeenCalledWith(expect.anything(), lims)
    const other = embed('https://untrusted.example')
    expect(postSimResultToLims({})).toBe(false)
    expect(other.post).not.toHaveBeenCalled()
  })

  it('加载模块时合并当前源、LIMS 默认源与环境配置', async () => {
    const { send, post } = embed()
    const custom = 'https://configured.example'
    vi.stubEnv('VITE_LIMS_ORIGIN', custom)
    vi.resetModules()
    const bridge = await import('../src/utils/limsBridge')
    expect(bridge.DEFAULT_LIMS_ORIGINS).toEqual(expect.arrayContaining([emc, lims, custom]))
    const receive = vi.fn()
    const off = bridge.subscribeLimsMessages(receive)
    send(custom)
    expect(receive).toHaveBeenCalledOnce()
    bridge.postSimResultToLims({})
    expect(post).toHaveBeenCalledWith(expect.anything(), custom)
    off()
    vi.resetModules()
  })
})

describe('V3.2 功率仿真', () => {
  it.each([
    { mod: { type: 'PAPR', paprDb: 10 }, peak: 400 * Math.sqrt(10) },
    { mod: { type: 'PM', dutyPercent: 25, conservation: 'average' }, peak: 800 },
    { mod: { type: 'PM', dutyPercent: 25, conservation: 'peak' }, peak: 400 },
  ] as const)('CUSTOM $mod.type 按包络校核峰值 $peak V/m', ({ mod, peak }) => {
    const sim = runPowerSimulation({ points: [unity], polarizations: ['H'], fieldProbe: FIELD_PROBES[0],
      targetFieldVPerM: 400, modulation: 'CUSTOM', customModulation: mod })!
    const exceeded = peak > 750
    expect(sim.summary.worst.peakFieldVPerM).toBeCloseTo(peak, 9)
    expect(sim.summary.probeMaxPeakFieldVPerM).toBeCloseTo(peak, 9)
    expect(sim.summary.worst).toMatchObject({ probeExceeded: exceeded, probeFieldOutOfRange: exceeded })
    expect(sim.summary.probeFieldExceededCount).toBe(Number(exceeded))
    expect(sim.warnings.some(w => w.includes('超出探头量程'))).toBe(exceeded)
  })

  it('四台乱序重叠功放按频点取最大额定值，保留未覆盖点及原有端点交接规则', () => {
    const points = [80, 100, 150, 180, 200, 250, 300, 301].map(freqMHz => ({ ...unity, freqMHz }))
    const bands = [
      { minMHz: 150, maxMHz: 250, ratedPowerW: 200 },
      { minMHz: 100, maxMHz: 200, ratedPowerW: 900 },
      { minMHz: 80, maxMHz: 180, ratedPowerW: 400 },
      { minMHz: 120, maxMHz: 220, ratedPowerW: 300 },
    ]
    for (const paEnvelope of [bands, [...bands].reverse()]) {
      const sim = runPowerSimulation({ points, paEnvelope })!
      expect(sim.series[0].points.map(p => p.paRatedW)).toEqual([400, 900, 900, 900, 900, 200, null, null])
    }
    const adjacent = runPowerSimulation({ points, paEnvelope: [bands[0], { minMHz: 250, maxMHz: 300, ratedPowerW: 50 }] })!
    expect(adjacent.series[0].points[5].paRatedW).toBe(50)
    const crossing = runPowerSimulation({ points, paEnvelope: [bands[0], bands[1],
      { minMHz: 200, maxMHz: 300, ratedPowerW: 50 }] })!
    expect(crossing.series[0].points[4].paRatedW).toBe(900)
    expect(runPowerSimulation({ points, paEnvelope: [...bands, { ...bands[0], ratedPowerW: 0 }] })).toBeNull()
    expect(runPowerSimulation({ points, targetFieldSegments: bands.map(b => ({ ...b, targetFieldVPerM: 50 })) })).toBeNull()
  })

  it('警告中的逗号、换行、双引号和 =cmd 保持在同一个注释单元格内', () => {
    const sim = runPowerSimulation({ points: [unity] })!
    sim.warnings = ['探头,"A"\r\n异常,=cmd', '=cmd,后续']
    const csv = exportSimulationCsv(sim)!
    expect(csv.split('\r\n')).toContain('"# 探头,""A"" 异常,=cmd"')
    expect(csv.split('\r\n')).toContain('"# =cmd,后续"')
  })
})

describe('V3.2 设备清单', () => {
  it('在用或未标状态的 INACTIVE 提示校准信息未核验，停用、维修及校准中不重复告警', () => {
    const result = parseLimsEquipmentJson([undefined, '在用', '停用', '维修中', '校准中', 'UNDER_CALIBRATION'].map(
      (asset_status, i) => ({ asset_code: 'P' + i, name: '场强探头', cal_state: i ? 'inactive' : 'INACTIVE', asset_status })
    ))
    expect(result.probes).toHaveLength(6)
    const warnings = result.warnings.filter(w => w.includes('INACTIVE'))
    expect(warnings).toHaveLength(2)
    expect(warnings[0]).toContain('P0 校准信息未核验 / 缺少校准日期 (INACTIVE)')
    expect(warnings[1]).toContain('P1 校准信息未核验')
    expect(result.warnings.join('\n')).toMatch(/P2 设备停用[\s\S]*P3 设备维修中[\s\S]*P4 设备校准中/)
  })

  it.each(['xlsx', 'xls'] as const)('%s 展开纵向设备名、品牌和横向双行表头，按列合并规格', bookType => {
    const book = XLSX.utils.book_new()
    const sheet = XLSX.utils.aoa_to_sheet([
      ['设备名称', '品牌', '型号', '技术指标', ''],
      ['', '', '', '频率', '额定值'],
      ['功率放大器', 'Lab', 'A1', '80MHz-1GHz', '1 kW'],
      ['', '', 'A2', '800MHz-6GHz', '200 W'],
    ])
    sheet['!merges'] = ['A1:A2', 'B1:B2', 'C1:C2', 'D1:E1', 'A3:A4', 'B3:B4'].map(s => XLSX.utils.decode_range(s))
    XLSX.utils.book_append_sheet(book, sheet, 'Equipment')
    const result = parseEquipmentWorkbook(XLSX.write(book, { type: 'array', bookType }))
    expect(result.error).toBeNull()
    expect(result.pas).toMatchObject([
      { name: '功率放大器', brand: 'Lab', model: 'A1', spec: '80MHz-1GHz 1 kW', minMHz: 80, maxMHz: 1000, ratedPowerW: 1000 },
      { name: '功率放大器', brand: 'Lab', model: 'A2', spec: '800MHz-6GHz 200 W', minMHz: 800, maxMHz: 6000, ratedPowerW: 200 },
    ])
  })

  it('合并区域中已存储的非空内容保持原值', () => {
    const book = XLSX.utils.book_new()
    const sheet = XLSX.utils.aoa_to_sheet([['名称', '品牌', '型号'], ['功放', 'A', 'X1'], ['功放', 'B', 'X2']])
    sheet['!merges'] = [XLSX.utils.decode_range('B2:B3')]
    XLSX.utils.book_append_sheet(book, sheet, 'Equipment')
    const result = parseEquipmentWorkbook(XLSX.write(book, { type: 'array', bookType: 'xlsx' }))
    expect(result.pas.map(p => p.brand)).toEqual(['A', 'B'])
  })

  it('首行品牌与规格表头同名时仍识别为数据', () => {
    const data = parseEquipmentCsv('名称,品牌,型号,规格\n功放,Power,A1,80-1000MHz 100W')
    expect(data.pas).toMatchObject([{ brand: 'Power', model: 'A1', ratedPowerW: 100 }])
  })

  it('CSV 全部规格列保序，支持 Hz 与 kV/m 的共用单位和混合单位', () => {
    const result = parseEquipmentCsv([
      '设备名称,型号,规格,频率,量程,技术指标,参数',
      '场强探头,X,室内,10-500000 Hz,0.1–1 kV/m,三轴,光纤',
      'Field Probe,Y,,50 Hz-2 GHz,0.5 V/m-1.2 kV/m,,',
      '场强探头,Z,,100 Hz-500 Hz,0.2 kV/m-900 V/m,,',
    ].join('\n'))
    expect(result.probes).toMatchObject([
      { spec: '室内 10-500000 Hz 0.1–1 kV/m 三轴 光纤', minMHz: 0.00001, maxMHz: 0.5, minVPerM: 100, maxVPerM: 1000 },
      { minMHz: 0.00005, maxMHz: 2000, minVPerM: 0.5, maxVPerM: 1200 },
      { minMHz: 0.0001, maxMHz: 0.0005, minVPerM: 200, maxVPerM: 900 },
    ])
  })

  it('名称和型号中主设备优先于配套附件，纯附件不受规格备注影响', () => {
    const result = parseEquipmentCsv([
      '设备名称,型号,规格',
      '功率放大器（含定向耦合器）,X,80-1000MHz 100W',
      '宽带放大器,BDC 2 coupler,1-6GHz 200W',
      '天线（含线缆）,RF Cable,1-2GHz',
      '场强探头（含20m光纤线缆）,Y,1-800V/m',
      '附件,Field Probe with cable,1-600V/m',
      '附件,Amplifier with RF switch,1-2GHz 10W',
      '附件,Antenna with cable,1-2GHz',
      '射频线缆,C,用于天线',
    ].join('\n'))
    expect(result.pas.map(p => p.ratedPowerW)).toEqual([100, 200, 10])
    expect(result.antennas.map(a => a.model)).toEqual(['RF Cable', 'Antenna with cable'])
    expect(result.probes.map(p => p.maxVPerM)).toEqual([800, 600])
    expect(result.accessories.map(a => a.kind)).toEqual(['cable'])
  })
})

describe('V3.2 工程参考数据', () => {
  it.each([
    { id: 'bbha-9120j', low: 7, high: 14, end: 6200 },
    { id: 'bbha-9120e', low: 6, high: 12.5, end: 8000 },
  ])('$id 全频段增益在 $low–$high dBi 范围内', ({ id, low, high, end }) => {
    const antenna = SCHWARZBECK_ANTENNAS.find(a => a.id === id)!
    const sim = runPowerSimulation({ points: antenna.points, polarizations: ['H'] })!
    const points = sim.series[0].points
    const gains = points.map(p => p.gainDbi)
    expect(Math.min(...gains)).toBeCloseTo(low, 8)
    expect(Math.max(...gains)).toBeCloseTo(high, 8)
    expect(points.at(-1)?.freqMHz).toBe(end)
    expect(points.find(p => p.freqMHz === 6000)?.gainDbi).toBeCloseTo(high, 8)
  })

  it('IEC 61000-4-3 Ed 4.0 区分均匀域标定和功放线性度校核', () => {
    const iec = RADIATED_IMMUNITY_STANDARDS.find(r => r.standard === 'IEC 61000-4-3 Ed 4.0')!
    expect(iec.calibration).toEqual({
      zh: '替代法（1× 目标场强 CW 标定均匀域，1.8× CW 校核功放线性度）',
      en: 'Substitution (CW UFA calibration at 1× target; PA linearity check at 1.8× / 80% AM peak)',
    })
  })
})
