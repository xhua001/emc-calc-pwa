import type { PowerSimulationResult } from '../engine/powerSimulation'

export function parseLimsParams(url = typeof window === 'undefined' ? '' : window.location.href) {
  if (typeof url !== 'string') return { isEmbedded: false, lang: undefined }
  const [path, hash = ''] = url.split('#')
  const query = (part: string) => new URLSearchParams(part.includes('?') ? part.slice(part.indexOf('?') + 1) : '')
  const search = query(path)
  const route = query(hash)
  const param = (key: string) => route.get(key) ?? search.get(key)
  const lang = param('lang')
  return { isEmbedded: param('embed') === 'lims', lang: lang === 'en' || lang === 'zh' ? lang : undefined } as const
}

// 仅接受完整 HTTP(S) origin，禁止通配符、路径和不透明来源。
function validOrigin(origin: unknown): origin is string {
  if (typeof origin !== 'string') return false
  try {
    const url = new URL(origin)
    return /^https?:$/.test(url.protocol) && url.origin === origin
  } catch {
    return false
  }
}

export const DEFAULT_LIMS_ORIGINS = Object.freeze([...new Set([
  typeof window !== 'undefined' ? window.location.origin : undefined,
  'https://lims.willing01.site',
  import.meta.env?.VITE_LIMS_ORIGIN,
].filter(validOrigin))])

const verifiedParents = new WeakMap<Window, string>()
const parentOrigins = new WeakMap<Window, ReadonlySet<string>>()

function defaultOrigins() {
  // 模块也可能在无 window 的环境中预加载。
  return new Set([window.location.origin, ...DEFAULT_LIMS_ORIGINS].filter(validOrigin))
}

export function subscribeLimsMessages(onEquipment: (rows: unknown[]) => void, trustedOrigins?: string | readonly string[]) {
  if (typeof window === 'undefined' || !window.parent || window.parent === window ||
      typeof onEquipment !== 'function') return () => {}
  const frame = window
  const parent = frame.parent
  const origins = trustedOrigins === undefined ? defaultOrigins() :
    new Set((typeof trustedOrigins === 'string' ? [trustedOrigins] : trustedOrigins).filter(validOrigin))
  parentOrigins.set(parent, origins)
  if (!origins.has(verifiedParents.get(parent) ?? '')) verifiedParents.delete(parent)
  function receive(event: MessageEvent) {
    if (event.source !== parent || !origins.has(event.origin) ||
        event.data?.type !== 'LIMS_LOAD_EQUIPMENT' || !Array.isArray(event.data.payload)) return
    verifiedParents.set(parent, event.origin)
    onEquipment(event.data.payload)
  }
  frame.addEventListener('message', receive)
  return () => {
    frame.removeEventListener('message', receive)
    if (parentOrigins.get(parent) === origins) parentOrigins.delete(parent)
  }
}

export function postSimResultToLims(payload: unknown, targetOrigin?: string) {
  if (typeof window === 'undefined' || !window.parent || window.parent === window ||
      !payload || typeof payload !== 'object') return false
  const parent = window.parent
  const origin = targetOrigin ?? verifiedParents.get(parent)
  if (origin !== undefined && !validOrigin(origin)) return false
  // 未握手时优先使用浏览器提供的直接父源，仍须匹配白名单。
  const allowed = parentOrigins.get(parent) ?? defaultOrigins()
  const ancestor = window.location.ancestorOrigins?.[0]
  if (!origin && (!allowed.size || (ancestor && !allowed.has(ancestor)))) return false
  const target = origin ?? ancestor
  try {
    // 无父源信息时仅向同一父窗口逐一指定目标，浏览器只投递给匹配的源。
    for (const to of target ? [target] : allowed) parent.postMessage({ type: 'EMC_SIM_RESULT', payload }, to)
    return true
  } catch {
    return false
  }
}

export interface LimsExportMetadata {
  assetCodes?: readonly string[]
  equipment?: readonly { assetCode?: string; asset_code?: string }[]
}

function verdict(failures: number, checked: number, total: number) {
  if (failures) return 'fail'
  if (!checked) return 'unchecked'
  return checked === total ? 'pass' : 'partial'
}

export function buildLimsExportPayload(result: PowerSimulationResult, metadata: LimsExportMetadata = {}) {
  if (!result?.summary?.worst || !result.conditions || !Array.isArray(result.series) || !metadata ||
      !Array.isArray(metadata.assetCodes ?? []) || !Array.isArray(metadata.equipment ?? [])) return null
  const codes = [...(metadata.assetCodes ?? []),
    ...(metadata.equipment ?? []).map(e => e?.asset_code ?? e?.assetCode ?? '')]
  if (codes.some(code => typeof code !== 'string')) return null
  const assetCodes = [...new Set(codes.map(code => code.trim()).filter(Boolean))]
  const { conditions, summary } = result
  let total = 0
  let paChecked = 0
  let antennaChecked = 0
  let probeChecked = 0
  let probeExceeded = 0
  const fields = new Set<number>()
  const antennas = new Set<string>()
  const polarizations = new Set<string>()
  for (const series of result.series) {
    if (!series || !Array.isArray(series.points)) return null
    polarizations.add(series.polarization)
    for (const point of series.points) {
      if (!point || Object.values(point).some(v => typeof v === 'number' && !Number.isFinite(v))) return null
      total++
      fields.add(point.targetFieldVPerM)
      antennas.add(point.antennaModel)
      if (point.paRatedW !== null) paChecked++
      if (point.antennaMaxPowerW !== null) antennaChecked++
      if (conditions.fieldProbe && point.probeExceeded !== undefined) probeChecked++
      if (point.probeExceeded) probeExceeded++
    }
  }
  if (!total) return null
  const payload = {
    timestamp: new Date().toISOString(), standard: 'ISO 11452-2',
    equipment: assetCodes.map(asset_code => ({ asset_code })),
    conditions: { ...conditions, polarizations: [...polarizations], targetFieldsVPerM: [...fields],
      antennaModels: [...antennas], spliceFreqsMHz: result.spliceFreqsMHz },
    worst: { ...summary.worst, paRecommendedW: summary.worst.recommendedPaW, paForwardW: summary.worst.pepPowerW },
    checks: {
      pa: verdict(summary.paExceededCount, paChecked, total),
      antenna: verdict(summary.antennaPowerExceededCount, antennaChecked, total),
      probe: verdict(probeExceeded, probeChecked, total),
    },
    counts: { total, paChecked, antennaChecked, probeChecked, paExceeded: summary.paExceededCount,
      antennaExceeded: summary.antennaPowerExceededCount, probeFreqExceeded: summary.probeFreqExceededCount,
      probeFieldExceeded: summary.probeFieldExceededCount, probeMaxPeakFieldVPerM: summary.probeMaxPeakFieldVPerM },
  }
  // 导出独立快照，拒绝循环引用与非有限数被 JSON 静默替换为 null。
  try {
    return JSON.parse(JSON.stringify(payload, (_, value) => {
      if (typeof value === 'number' && !Number.isFinite(value)) throw new RangeError()
      return value
    })) as typeof payload
  } catch {
    return null
  }
}
