import { isTool, type ToolId } from '../data/toolCatalog'
import type { Precision } from '../engine'
import type { AntennaTableOptions } from '../engine/powerSimulation'
import { parseLimsParams } from './limsBridge'
import type { Lang } from '../i18n'

export interface Settings {
  lang: Lang
  dark: boolean
  digits: Precision
  scientific: boolean
  impedance: 50 | 75
}
export interface Entry { title: string; time: number; text: string }
export interface LocalData { settings: Settings; favorites: ToolId[]; history: Entry[] }
const key = 'emc.toolbox.v1'
const antennaKey = 'emc.toolbox.custom-antennas.v1'

// Retain the original table and import settings so edits never round-trip through displayed AF.
export interface CustomAntenna extends AntennaTableOptions {
  id: string
  model: string
  text: string
  maxPowerW?: number
}

function isCustomAntenna(value: unknown): value is CustomAntenna {
  if (!value || typeof value !== 'object') return false
  const a = value as Partial<CustomAntenna>
  return typeof a.id === 'string' && a.id.startsWith('custom-') &&
    typeof a.model === 'string' && !!a.model.trim() && typeof a.text === 'string' && !!a.text.trim() &&
    (a.maxPowerW === undefined || (Number.isFinite(a.maxPowerW) && a.maxPowerW > 0)) &&
    (a.valueKind === undefined || a.valueKind === 'af' || a.valueKind === 'gainDbi') &&
    (a.freqUnit === undefined || ['auto', 'MHz', 'GHz'].includes(a.freqUnit))
}

export function loadCustomAntennas(): CustomAntenna[] {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(antennaKey) ?? '[]')
    return Array.isArray(stored) ? stored.filter(isCustomAntenna) : []
  } catch { return [] }
}

export function saveCustomAntennas(items: readonly CustomAntenna[]): boolean {
  try {
    if (!items.every(isCustomAntenna)) return false
    localStorage.setItem(antennaKey, JSON.stringify(items))
    return true
  } catch { return false }
}

function isEntry(item: unknown): item is Entry {
  return !!item && typeof item === 'object' && 'time' in item && typeof item.time === 'number'
    && Number.isFinite(new Date(item.time).valueOf()) && 'title' in item && typeof item.title === 'string'
    && 'text' in item && typeof item.text === 'string'
}

export function loadData(): LocalData {
  let data: Partial<LocalData> | null
  try { data = JSON.parse(localStorage.getItem(key) ?? '{}') }
  catch { data = null }
  const settings = data?.settings
  return {
    settings: {
      lang: parseLimsParams().lang ?? (settings?.lang === 'en' ? 'en' : 'zh'),
      digits: settings?.digits === 3 || settings?.digits === 4 ? settings.digits : 2,
      dark: settings?.dark === true,
      scientific: settings?.scientific === true,
      impedance: settings?.impedance === 75 ? 75 : 50,
    },
    favorites: Array.isArray(data?.favorites) ? [...new Set(data.favorites.filter(isTool))] : [],
    history: Array.isArray(data?.history) ? data.history.filter(isEntry).slice(0, 30) : [],
  }
}

export function saveData(data: LocalData) {
  try { localStorage.setItem(key, JSON.stringify(data)); return true }
  catch { return false }
}

export async function copyText(text: string) {
  try { await navigator.clipboard.writeText(text); return true }
  catch {
    const el = document.createElement('textarea')
    el.value = text
    el.readOnly = true
    el.style.cssText = 'position:fixed;top:0;left:0;opacity:0'
    const previous = document.activeElement
    try {
      document.body.append(el)
      el.select()
      el.setSelectionRange(0, text.length)
      return document.execCommand('copy')
    } catch { return false }
    finally {
      el.remove()
      if (previous instanceof HTMLElement) previous.focus({ preventScroll: true })
    }
  }
}
