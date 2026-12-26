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

// 默认同源。跨域嵌入只允许调用方明确配置的父站 origin，不信任 URL 传入的来源。
function parentOrigin(trustedOrigin?: string) {
  if (typeof window === 'undefined' || !window.parent || window.parent === window) return null
  const origin = trustedOrigin ?? window.location.origin
  try {
    const url = new URL(origin)
    return /^https?:$/.test(url.protocol) && url.origin === origin ? origin : null
  } catch {
    return null
  }
}

export function subscribeLimsMessages(onEquipment: (rows: unknown[]) => void, trustedOrigin?: string) {
  const origin = parentOrigin(trustedOrigin)
  if (!origin || typeof onEquipment !== 'function') return () => {}
  function receive(event: MessageEvent) {
    if (event.source !== window.parent || event.origin !== origin ||
        event.data?.type !== 'LIMS_LOAD_EQUIPMENT' || !Array.isArray(event.data.payload)) return
    onEquipment(event.data.payload)
  }
  window.addEventListener('message', receive)
  return () => window.removeEventListener('message', receive)
}

export function postSimResultToLims(payload: unknown, trustedOrigin?: string) {
  const origin = parentOrigin(trustedOrigin)
  if (!origin || !payload || typeof payload !== 'object') return false
  try {
    window.parent.postMessage({ type: 'EMC_SIM_RESULT', payload }, origin)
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
    worst: summary.worst,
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
