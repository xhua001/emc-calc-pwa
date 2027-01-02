import * as XLSX from 'xlsx'
import { FIELD_PROBES } from '../data/fieldProbes'
import { ISO_11452_2_ANTENNAS, RADAR_PULSE_ANTENNAS } from '../data/schwarzbeckAntennas'
import { createCurveSampler, type AntennaPoint } from './powerSimulation'
import { vswr } from './vswr'

interface EquipmentItem {
  name: string
  brand: string
  model: string
  spec: string
  minMHz: number | null
  maxMHz: number | null
  assetCode?: string
  serialNo?: string
  calState?: string
  daysRemaining?: number | null
  assetStatus?: string
  vswr?: number
  bandCalJson?: unknown
}

export interface ImportedPaItem extends EquipmentItem {
  ratedPowerW: number | null
}

export interface ImportedAntennaItem extends EquipmentItem {
  presetId: string | null
  maxPowerW: number | null
  points: AntennaPoint[]
  lossCurve: { freqMHz: number; lossDb: number }[]
  curveSource: 'measured' | 'preset' | 'none'
}

export interface ImportedProbeItem extends EquipmentItem {
  presetId: string | null
  minVPerM: number | null
  maxVPerM: number | null
}

export interface ImportedAccessoryItem extends EquipmentItem {
  kind: 'switch' | 'coupler' | 'cable' | 'power-probe'
  lossDb: number
  lossCurve: { freqMHz: number; lossDb: number }[]
}

export interface EquipmentImportResult {
  sourceType: 'excel' | 'csv' | 'lims'
  pas: ImportedPaItem[]
  antennas: ImportedAntennaItem[]
  probes: ImportedProbeItem[]
  accessories: ImportedAccessoryItem[]
  warnings: string[]
  error: string | null
}

function empty(sourceType: EquipmentImportResult['sourceType']): EquipmentImportResult {
  return { sourceType, pas: [], antennas: [], probes: [], accessories: [], warnings: [], error: null }
}

function finish(result: EquipmentImportResult) {
  if (!result.error && !result.pas.length && !result.antennas.length && !result.probes.length && !result.accessories.length) {
    result.error = '未识别到 EMS 设备，请检查表头和规格 / No EMS equipment found. Check headers and specifications.'
  }
  if (result.error) result.warnings.push(result.error)
  return result
}

function text(value: unknown) {
  return typeof value === 'string' ? value.trim() : Number.isFinite(value) ? String(value) : ''
}

function numeric(input: unknown) {
  const value = text(input)
  if (!/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(value)) return null
  const n = Number(value)
  return Number.isFinite(n) ? n : null
}

function record(data: unknown): data is Record<string, unknown> {
  return !!data && typeof data === 'object' && !Array.isArray(data)
}

const compact = (s: string) => s.normalize('NFKC').toUpperCase().replace(/[^A-Z0-9]/g, '')
const antennas = [...ISO_11452_2_ANTENNAS, ...RADAR_PULSE_ANTENNAS]
const aliases: Record<string, string[]> = {
  'bba-9106': ['BBA9106'], 'vulp-9118e': ['VULP9118E'], 'vulb-9168': ['VULB9168', 'VULB9163'],
  'stlp-9129': ['STLP9129'], 'stlp-9128-esp': ['STLP9128ESP', 'STLP9128'],
  'bbae-9179-9134-4': ['BBAE9179'], 'bbae-6130-9134-4': ['TRI0630', '6130VHBD91344', 'BBAE6130'],
  'bbha-9120k': ['BBHA9120K'], 'sgh-wr650': ['WR650'], 'sgh-wr284': ['WR284'],
}
// JE / DP 必须优先于 J / D。相同组合的巴伦不能单独确定振子。
const antennaKeys = antennas.flatMap(preset =>
  [compact(preset.model), compact(preset.id), ...(aliases[preset.id] ?? [])].map(key => ({ key, preset }))
).sort((a, b) => b.key.length - a.key.length)

const paModels: Record<string, [number, number, number]> = {
  CBA1G1200D: [80, 1000, 1200], CBA6G200D: [800, 6000, 200],
  CBA1G100D: [1, 1000, 100], CBA6G030D: [1000, 6000, 30],
}

function mhz(value: string, unit: string) {
  if (unit === 'hz') return Number(value) / 1e6
  return Number(value) * (unit === 'ghz' ? 1000 : unit === 'khz' ? 0.001 : 1)
}

function specifications(input: string) {
  const src = input.normalize('NFKC').toLowerCase().replace(/[−‐‑–—~～至]/g, '-')
    .replace(/\bto\b/g, '-').replace(/(\d),(?=\d{3}(?:\D|$))/g, '$1')
  // (70)80-3000(4000) MHz 的标称范围为 80–3000，扩展端点保留在 spec。
  const band = src.match(/(?<![\d.\-e])(\d+(?:\.\d+)?)\s*([kmg]?hz)?\s*-\s*(\d+(?:\.\d+)?)\s*(?:\(\s*\d+(?:\.\d+)?\s*\)\s*)?([kmg]?hz)/)
  const power = src.match(/(?<![\d.\-e])(\d+(?:\.\d+)?)\s*(k?)w(?![a-z])/)
  const range = src.match(/(?<![\d.\-e])(\d+(?:\.\d+)?)\s*(?:(k?)v\s*\/\s*m)?\s*-\s*(\d+(?:\.\d+)?)\s*(k?)v\s*\/\s*m/)
  const min = band && mhz(band[1], band[2] ?? band[4])
  const max = band && mhz(band[3], band[4])
  const watts = power && Number(power[1]) * (power[2] ? 1000 : 1)
  const low = range && Number(range[1]) * ((range[2] ?? range[4]) ? 1000 : 1)
  const high = range && Number(range[3]) * (range[4] ? 1000 : 1)
  const validBand = min !== null && max !== null && min > 0 && min <= max && Number.isFinite(max)
  const validRange = low !== null && high !== null && low >= 0 && low < high && Number.isFinite(high)
  return {
    minMHz: validBand ? min : null, maxMHz: validBand ? max : null,
    watts: watts && watts > 0 && Number.isFinite(watts) ? watts : null,
    minVPerM: validRange ? low : null, maxVPerM: validRange ? high : null,
    invalid: (band && !validBand) || (range && !validRange) || (power && (!watts || !Number.isFinite(watts))),
  }
}

// LIMS 通常保存按频段划分的不确定度 {u,k}。只把具有实际频点和明确单位的字段当成实测值。
function calibration(data: unknown) {
  const af = new Map<number, AntennaPoint>()
  const loss = new Map<number, number>()
  function read(value: unknown, key = '', depth = 0) {
    if (depth > 8) return
    if (Array.isArray(value)) {
      for (const row of value) read(row, '', depth + 1)
      return
    }
    if (!record(value)) return
    const freqMHz = numeric(value.freqMHz ?? value.freq_mhz ?? value.frequency_mhz ?? key.replace(/\s*MHz$/i, ''))
    if (freqMHz !== null && freqMHz > 0) {
      const afH = numeric(value.afH ?? value.afDbPerM ?? value.af_db_per_m ?? value.af_db_m ?? value.af)
      const afV = numeric(value.afV ?? value.af_v)
      const lossDb = numeric(value.lossDb ?? value.loss_db ?? value.insertion_loss_db ?? value.cableLossDb)
      if (lossDb !== null && lossDb >= 0) loss.set(freqMHz, lossDb)
      if (afH !== null) af.set(freqMHz, { freqMHz, afH, ...(afV === null ? {} : { afV }) })
    }
    for (const [k, v] of Object.entries(value)) if (typeof v === 'object') read(v, k, depth + 1)
  }
  read(data)
  const points = [...af.values()].sort((a, b) => a.freqMHz - b.freqMHz)
  const lossCurve = [...loss].map(([freqMHz, lossDb]) => ({ freqMHz, lossDb })).sort((a, b) => a.freqMHz - b.freqMHz)
  return { points, lossCurve }
}

type Row = Omit<EquipmentItem, 'minMHz' | 'maxMHz'>

function identifyMain(value: string) {
  const id = compact(value)
  if (/场强探头|电场探头|field\s*probe|RSS\s*\d|HI[- ]?6|FL\s*70|EP[- ]?60/i.test(value)) return 'probe'
  if (antennaKeys.some(a => id.includes(a.key)) || /天线|antenna|STLP|BBHA|BBAE|HPBA|EFG|VULP|VULB|SBA\s*\d|喇叭/i.test(value)) return 'antenna'
  if (/放大器|功放|amplifier|\bPA\b|\b(?:CBA|BBA)(?![a-z])/i.test(value)) return 'pa'
  return null
}

function identifyAccessory(value: string) {
  if (/功率(?:探头|传感器)|power\s*(?:probe|sensor|head)|\bRPR\s*\d/i.test(value)) return 'power-probe'
  if (/射频开关|开关矩阵|(?:RF|coaxial)\s*switch|RFSU/i.test(value)) return 'switch'
  if (/定向耦合器|耦合器|coupler|BDC\s*\d/i.test(value)) return 'coupler'
  if (/线缆|射频电缆|同轴电缆|cable/i.test(value)) return 'cable'
  return null
}

const estimatedLoss = { 'power-probe': 0, switch: 0.5, coupler: 0.5, cable: 1.5 }

function classify(row: Row, result: EquipmentImportResult) {
  const { name, brand, model, spec } = row
  const label = row.assetCode || model || name
  if ((!name && !model && !spec) || /合计|总计|小计|汇总|报价总额|条款|subtotal|grand total|terms and conditions/i.test(name)) return
  // 逐列判别，防止 J 与下一列的首字母 E 合并成 JE，也避免配套设备备注改变主设备类别。
  const fields = [model, name, brand, spec]
  const kind = identifyMain(model) ?? identifyMain(name) ?? identifyAccessory(model) ?? identifyAccessory(name)
    ?? identifyAccessory(brand) ?? identifyMain(brand) ?? identifyAccessory(spec) ?? identifyMain(spec)
  if (!kind) return
  const keys = fields.map(compact)
  const parsed = specifications([spec, name, model].join(' '))
  if (parsed.invalid) result.warnings.push(label + ' 规格值无效 / Invalid specification')
  const base = { ...row, minMHz: parsed.minMHz, maxMHz: parsed.maxMHz }
  if (kind === 'probe') {
    const probe = FIELD_PROBES.find(p => keys.some(k => k.includes(compact(p.model).replace(/SET$/, ''))))
    result.probes.push({ ...base, presetId: probe?.id ?? null,
      minMHz: parsed.minMHz ?? probe?.minMHz ?? null, maxMHz: parsed.maxMHz ?? probe?.maxMHz ?? null,
      minVPerM: parsed.minVPerM ?? probe?.minVPerM ?? null, maxVPerM: parsed.maxVPerM ?? probe?.maxVPerM ?? null })
  } else if (kind === 'antenna') {
    const preset = keys.map(k => antennaKeys.find(a => k.includes(a.key))?.preset).find(Boolean)
    const cal = calibration(row.bandCalJson)
    const measured = cal.points.length > 0
    const maxPowerW = parsed.watts ?? preset?.maxPowerW ?? null
    const source = measured ? cal.points : preset?.points ?? []
    const sampleAf = createCurveSampler(source)
    const sampleLoss = createCurveSampler(cal.lossCurve.map(p => ({ freqMHz: p.freqMHz, afH: 0, cableLossDb: p.lossDb })))
    const frequencies = new Set([...source, ...cal.lossCurve].map(p => p.freqMHz))
    const points: AntennaPoint[] = []
    for (const f of [...frequencies].sort((a, b) => a - b)) {
      const p = sampleAf?.(f)
      if (p) points.push({ ...p, antennaModel: model || preset?.model || name, maxPowerW: maxPowerW ?? undefined,
        vswr: row.vswr ?? p.vswr, cableLossDb: sampleLoss?.(f)?.cableLossDb })
    }
    if (!points.length) result.warnings.push(label + ' 其他天线，请补充校准曲线 / Antenna curve required')
    result.antennas.push({ ...base, presetId: preset?.id ?? null, points, maxPowerW, lossCurve: cal.lossCurve,
      curveSource: measured ? 'measured' : preset ? 'preset' : 'none',
      minMHz: measured ? points[0].freqMHz : parsed.minMHz ?? points[0]?.freqMHz ?? null,
      maxMHz: measured ? points[points.length - 1].freqMHz : parsed.maxMHz ?? points.at(-1)?.freqMHz ?? null })
  } else if (kind === 'pa') {
    const paKey = Object.keys(paModels).find(k => keys.some(id => id.includes(k)))
    const ref = paKey ? paModels[paKey] : null
    const pa = { ...base, minMHz: parsed.minMHz ?? ref?.[0] ?? null, maxMHz: parsed.maxMHz ?? ref?.[1] ?? null,
      ratedPowerW: parsed.watts ?? ref?.[2] ?? null }
    if (!pa.minMHz || !pa.maxMHz || !pa.ratedPowerW) result.warnings.push(label + ' 功放规格缺失 / Incomplete PA ratings')
    result.pas.push(pa)
  } else {
    const { lossCurve } = calibration(row.bandCalJson)
    // 多点曲线同时保留最大实测插损，供仅支持固定损耗的表单保守估算。
    const lossDb = lossCurve.length ? lossCurve.reduce((max, p) => Math.max(max, p.lossDb), 0) : estimatedLoss[kind]
    result.accessories.push({ ...base, kind, lossDb: kind === 'power-probe' ? 0 : lossDb, lossCurve })
  }
}

const headers = {
  name: /^(?:(?:仪器)?设备名称|仪器名称|产品名称|名称|(?:equipment|item|product)?name|equipment|description|item)$/i,
  spec: /^(?:(?:主要)?(?:技术)?(?:规格(?:说明|描述|参数)?|参数|指标)|(?:工作)?(?:频率|频段)(?:范围)?|(?:场强|测量)?量程|(?:额定|输出)?功率|(?:technical)?spec(?:s|ifications?)?|specsnote|parameters?|frequency(?:range|band)?|(?:field|measurement)?range|(?:rated|output)?power)$/i,
  brand: /^(?:品牌|厂商|制造商|厂家|生产厂家|brand|make|manufacturer)$/i,
  model: /^(?:设备型号|型号|型号规格|规格型号|model(?:no|number)?|type)$/i,
  assetCode: /^(?:资产编号|设备编号|assetcode)$/i,
  serialNo: /^(?:序列号|serialno|sn)$/i,
}

type SingleColumn = Exclude<keyof typeof headers, 'spec'>
type Columns = Partial<Record<SingleColumn, number>> & { spec: number[] }

function expandMerges(sheet: XLSX.WorkSheet, range: XLSX.Range) {
  for (const { s, e } of sheet['!merges'] ?? []) {
    const first = sheet[XLSX.utils.encode_cell(s)]
    if (first?.v == null || first.v === '') continue
    // 限制在已检查的有效区域内，保留合并区内原有的非空值（包括 0）。
    for (let r = Math.max(s.r, range.s.r); r <= Math.min(e.r, range.e.r); r++) {
      for (let c = Math.max(s.c, range.s.c); c <= Math.min(e.c, range.e.c); c++) {
        const address = XLSX.utils.encode_cell({ r, c })
        const cell = sheet[address]
        if (cell?.v == null || cell.v === '') sheet[address] = { t: first.t, v: first.v }
      }
    }
  }
}

function scanSheet(sheet: XLSX.WorkSheet, result: EquipmentImportResult) {
  if (!sheet?.['!ref']) return
  const range = XLSX.utils.decode_range(sheet['!ref'])
  if ((range.e.c - range.s.c + 1) * (range.e.r - range.s.r + 1) > 5000000) {
    result.warnings.push('工作表区域过大，请缩小有效区域 / Sheet range too large')
    return
  }
  expandMerges(sheet, range)
  const rows = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, raw: true, blankrows: false, defval: '' })
  let columns: Columns | undefined
  let previousHeader = false
  for (const row of rows) {
    const cells = row.map(text)
    if (/^(?:商务条款|付款方式|报价说明|terms and conditions|payment terms)/i.test(cells.find(Boolean) ?? '')) {
      columns = undefined
      previousHeader = false
      continue
    }
    const candidate: Columns = { spec: [] }
    cells.forEach((cell, i) => {
      const names = cell.normalize('NFKC').replace(/[\s._:：]+/g, '').split(/[\/()]/)
      for (const key of Object.keys(headers) as (keyof typeof headers)[]) {
        if (!names.some(s => headers[key].test(s))) continue
        if (key === 'spec') candidate.spec.push(i)
        else candidate[key] = i
      }
    })
    const hasIdentity = candidate.name !== undefined || candidate.model !== undefined
    const hasOtherColumn = candidate.spec.length > 0 || Object.keys(candidate).length > 2
    // 两行表头的上层可能横跨多个规格列，下层仅有部分可识别的子标题。
    if (previousHeader && columns && (hasIdentity || candidate.spec.length) &&
        (candidate.name === columns.name || (candidate.name === undefined && !cells[columns.name ?? -1])) &&
        (candidate.model === columns.model || (candidate.model === undefined && !cells[columns.model ?? -1]))) {
      const spec = [...new Set([...columns.spec, ...candidate.spec])].sort((a, b) => a - b)
      columns = { ...columns, ...candidate, spec }
      continue
    }
    if (hasIdentity && hasOtherColumn) {
      columns = candidate
      previousHeader = true
      continue
    }
    previousHeader = false
    const active = columns
    if (!active) continue
    const get = (key: SingleColumn) => cells[active[key] ?? -1] ?? ''
    const name = get('name')
    const model = get('model')
    const spec = active.spec.map(i => cells[i]).filter(Boolean).join(' ')
    const brand = get('brand')
    if (!model && !spec && !brand) continue
    classify({ name, model, spec, brand, assetCode: get('assetCode'), serialNo: get('serialNo') }, result)
  }
}

function parseSheets(input: string | ArrayBuffer, sourceType: 'csv' | 'excel') {
  const result = empty(sourceType)
  try {
    const book = XLSX.read(input, { type: sourceType === 'csv' ? 'string' : 'array', raw: true,
      cellFormula: false, cellHTML: false, bookVBA: false })
    for (const name of book.SheetNames) scanSheet(book.Sheets[name], result)
  } catch {
    result.error = '无法读取设备表，请检查文件格式 / Cannot read equipment file'
  }
  return finish(result)
}

export function parseEquipmentWorkbook(buffer: ArrayBuffer) {
  if (!(buffer instanceof ArrayBuffer) || !buffer.byteLength) {
    return finish({ ...empty('excel'), error: '工作簿无效 / Invalid workbook' })
  }
  return parseSheets(buffer, 'excel')
}

export function parseEquipmentCsv(csv: string) {
  if (typeof csv !== 'string' || !csv.trim()) return finish({ ...empty('csv'), error: 'CSV 为空 / Empty CSV' })
  // SheetJS 的分隔文本解析保留引号内换行、逗号、双引号及空列，避免按行切分。
  return parseSheets(csv.replace(/^\uFEFF/, ''), 'csv')
}

function readCalibration(input: unknown) {
  if (input == null || input === '') return undefined
  try {
    const value: unknown = typeof input === 'string' ? JSON.parse(input) : input
    if (!record(value) && !Array.isArray(value)) return null
    // 仅复制 JSON 数据。JSON.parse 也会把 1e999 解析成非有限数，不能直接透传。
    return JSON.parse(JSON.stringify(value, (_, v) => {
      if (typeof v === 'number' && !Number.isFinite(v)) throw new RangeError()
      return v
    })) as unknown
  } catch {
    return null
  }
}

export function parseLimsEquipmentJson(jsonTextOrArray: string | unknown[]) {
  const result = empty('lims')
  let rows: unknown
  try {
    rows = typeof jsonTextOrArray === 'string' ? JSON.parse(jsonTextOrArray) : jsonTextOrArray
  } catch {
    result.error = 'LIMS JSON 格式错误 / Invalid LIMS JSON'
    return finish(result)
  }
  if (!Array.isArray(rows)) {
    result.error = 'LIMS 需要设备数组 / Expected EquipmentOut[]'
    return finish(result)
  }
  for (const [i, item] of rows.entries()) {
    if (!record(item)) {
      result.warnings.push('#' + (i + 1) + ' 无效设备记录 / Invalid equipment record')
      continue
    }
    const assetCode = text(item.asset_code)
    const model = text(item.model_no)
    const name = text(item.name)
    const label = assetCode || model || name || '#' + (i + 1)
    const calState = text(item.cal_state)
    const assetStatus = text(item.asset_status)
    const daysRemaining = numeric(item.days_remaining)
    const ratio = numeric(item.vswr)
    const bandCalJson = readCalibration(item.band_cal_json)
    const warn = (message: string) => result.warnings.push(label + ' ' + message)
    if (bandCalJson === null) warn('分段校准数据无效 / Invalid band calibration')
    if (item.days_remaining != null && daysRemaining === null) warn('校准天数无效 / Invalid days remaining')
    if (/过期|逾期|expired|overdue/i.test(calState) || (daysRemaining !== null && daysRemaining < 0)) {
      warn('校准过期 / Calibration expired')
    } else if (/即将|soon/i.test(calState)) warn('校准即将到期 / Calibration due soon')
    if (/维修|repair|maintenance/i.test(assetStatus)) warn('设备维修中 / Under repair')
    else if (item.is_active === false || /停用|禁用|报废|inactive|disabled|retired|out.of.service/i.test(assetStatus)) {
      warn('设备停用 / Equipment disabled')
    } else if (/校准中|under[ _-]?calibration|calibrating|^calibration$/i.test(assetStatus)) warn('设备校准中 / Under calibration')
    else if (/^inactive$/i.test(calState)) warn('校准信息未核验 / 缺少校准日期 (INACTIVE) / Calibration unverified or date missing')
    const validRatio = ratio !== null && vswr('vswr', ratio) !== null
    if (!validRatio && item.vswr != null) warn('驻波比无效 / Invalid VSWR')
    classify({ assetCode, name, model, serialNo: text(item.serial_no), brand: text(item.manufacturer),
      spec: text(item.specs_note), vswr: validRatio ? ratio : undefined, bandCalJson,
      calState, daysRemaining, assetStatus }, result)
  }
  return finish(result)
}
