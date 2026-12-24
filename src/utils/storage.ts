import { isTool, type ToolId } from '../data/toolCatalog'
import type { Precision } from '../engine'

export interface Settings {
  dark: boolean
  digits: Precision
  scientific: boolean
  impedance: 50 | 75
}
export interface Entry { title: string; time: number; text: string }
export interface LocalData { settings: Settings; favorites: ToolId[]; history: Entry[] }
const key = 'emc.toolbox.v1'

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
