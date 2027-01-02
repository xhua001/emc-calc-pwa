import { useEffect, useRef, useState, type ComponentType } from 'react'
import { ArrowLeftRight, BookOpen, LayoutGrid, Moon, Sun, UserRound, X } from 'lucide-react'
import { I18nProvider, useI18n, type Lang } from './i18n'
import { parseLimsParams } from './utils/limsBridge'
import { RadarPulse } from './pages/calculators/RadarPulse'
import { CalculatorShell, type RecordResult } from './components/CalculatorShell'
import { Preferences } from './components/FormulaField'
import { isTool, tools, type ToolId } from './data/toolCatalog'
import { copyText, loadData, saveData, type Settings } from './utils/storage'
import { HomePage } from './pages/HomePage'
import { QuickConvertPage } from './pages/QuickConvertPage'
import { StandardsPage } from './pages/StandardsPage'
import { ProfilePage } from './pages/ProfilePage'
import { BasicUnits } from './pages/calculators/BasicUnits'
import { ImmunityModulation } from './pages/calculators/ImmunityModulation'
import { Antenna } from './pages/calculators/Antenna'
import { Vswr } from './pages/calculators/Vswr'
import { Wavelength } from './pages/calculators/Wavelength'
import { RfSelection } from './pages/calculators/RfSelection'
import { EmField } from './pages/calculators/EmField'
import { BciProbe } from './pages/calculators/BciProbe'
import { CurrentProbe } from './pages/calculators/CurrentProbe'
import { TemGtem } from './pages/calculators/TemGtem'
import { LongWire } from './pages/calculators/LongWire'
import { DistanceLimit } from './pages/calculators/DistanceLimit'
import { PowerSimulation, type SimulationStart } from './pages/calculators/PowerSimulation'

interface CalculatorProps {
  record: RecordResult
  initial?: SimulationStart
  openSimulation: (start: SimulationStart) => void
}
const calculators: Record<ToolId, ComponentType<CalculatorProps>> = {
  'basic-units': BasicUnits, 'immunity-modulation': ImmunityModulation, antenna: Antenna,
  vswr: Vswr, wavelength: Wavelength, 'rf-selection': RfSelection, 'em-field': EmField,
  'bci-probe': BciProbe, 'current-probe': CurrentProbe, 'tem-gtem': TemGtem,
  'long-wire': LongWire, 'distance-limit': DistanceLimit, 'power-simulation': PowerSimulation,
  'radar-pulse': RadarPulse,
}
const tabs = [
  ['home', '工具箱', 'Toolbox', LayoutGrid], ['quick', '常用换算', 'Quick convert', ArrowLeftRight],
  ['standards', '标准速查', 'Standards', BookOpen], ['profile', '我的', 'Settings', UserRound],
] as const
type Page = typeof tabs[number][0] | ToolId
function currentPage(): Page {
  const hash = location.hash.slice(1).split('?')[0]
  return isTool(hash) ? hash : tabs.find(([id]) => id === hash)?.[0] ?? 'home'
}

function route(page: Page) {
  const query = location.hash.indexOf('?')
  return '#' + page + (query < 0 ? '' : location.hash.slice(query))
}

// Keep the host query and the hash route intact when changing an explicit URL preference.
function syncLanguageParam(lang: Lang) {
  const current = parseLimsParams().lang
  if (!current || current === lang) return
  const url = new URL(location.href)
  const [path, query] = url.hash.split('?')
  const params = new URLSearchParams(query)
  if (params.has('lang')) {
    params.set('lang', lang)
    url.hash = path + '?' + params
  } else url.searchParams.set('lang', lang)
  try { history.replaceState(history.state, '', url) } catch { /* Some file:// contexts deny history writes. */ }
}

// loadData applies URL overrides. Keep the stored language intact when saving other embedded settings.
function saveEmbeddedData(data: ReturnType<typeof loadData>) {
  try {
    const stored = JSON.parse(localStorage.getItem('emc.toolbox.v1') ?? '{}')
    return saveData({ ...data, settings: { ...data.settings, lang: stored?.settings?.lang } })
  } catch { return false }
}

export default function App({ offline }: { offline: string }) {
  const [data, setData] = useState(loadData)
  return <I18nProvider lang={data.settings.lang}>
    <Preferences.Provider value={data.settings}>
      <Workspace {...{ data, setData, offline }}/>
    </Preferences.Provider>
  </I18nProvider>
}

function Workspace({ data, setData, offline }: {
  data: ReturnType<typeof loadData>
  setData: React.Dispatch<React.SetStateAction<ReturnType<typeof loadData>>>
  offline: string
}) {
  const { t, lang } = useI18n()
  const [embedded, setEmbedded] = useState(() => parseLimsParams().isEmbedded)
  const [embedTab, setEmbedTab] = useState<'standards' | 'profile'>()
  const appTitle = t('EMC 便捷电磁计算工具箱', 'EMC Engineering Toolbox')
  const [page, setPage] = useState(currentPage)
  const chosenLang = useRef<Lang>()
  const [start, setStart] = useState<SimulationStart>()
  const initialData = useRef(!embedded && parseLimsParams().lang ? null : data)
  const [query, setQuery] = useState('')
  const [notice, setNotice] = useState('')
  const [manual, setManual] = useState('')
  const [temporary, setTemporary] = useState(false)
  const timer = useRef<number>()
  const scrollPosition = useRef(0)
  const dialog = useRef<HTMLDialogElement>(null)
  const { settings, favorites } = data
  const id = isTool(page) ? page : null
  const Calculator = id && calculators[id]
  const tab = embedTab ?? (id ? 'home' : page)
  const activeTab = tabs.find(([key]) => key === tab) ?? tabs[0]
  const tabName = t(activeTab[1], activeTab[2])

  useEffect(() => {
    const navigate = () => {
      const next = currentPage()
      const params = parseLimsParams()
      setEmbedded(params.isEmbedded)
      setEmbedTab(undefined)
      // The host owns the embedded route. Seed its language only on entry.
      if (chosenLang.current) {
        if (!params.isEmbedded) syncLanguageParam(chosenLang.current)
      } else if (embedded !== params.isEmbedded || (!params.isEmbedded && params.lang)) {
        const lang = params.lang ?? loadData().settings.lang
        setData(prev => prev.settings.lang === lang ? prev : { ...prev, settings: { ...prev.settings, lang } })
      }
      setPage(next)
      window.requestAnimationFrame(() => window.scrollTo(0, next === 'home' ? scrollPosition.current : 0))
    }
    window.addEventListener('hashchange', navigate)
    window.addEventListener('popstate', navigate)
    return () => {
      window.removeEventListener('hashchange', navigate)
      window.removeEventListener('popstate', navigate)
    }
  }, [embedded, setData])
  useEffect(() => {
    // Only seed the first mount from module 2. Shell reset restores the ISO defaults.
    if (page === 'power-simulation') setStart(undefined)
  }, [page])
  useEffect(() => {
    document.documentElement.lang = lang === 'zh' ? 'zh-CN' : 'en'
    document.title = (id && !embedTab ? t(tools[id].title, tools[id].titleEn) : tabName) + ' · ' + appTitle
  }, [lang, t, id, embedTab, tabName, appTitle])
  useEffect(() => {
    document.documentElement.dataset.theme = settings.dark ? 'dark' : 'light'
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', settings.dark ? '#0E1512' : '#008143')
  }, [settings.dark])
  useEffect(() => {
    if (data === initialData.current) return
    setTemporary(!(embedded && !chosenLang.current ? saveEmbeddedData(data) : saveData(data)))
  }, [data, embedded])
  useEffect(() => {
    const el = dialog.current
    if (!manual || !el || el.open) return
    if (typeof el.showModal === 'function') el.showModal()
    else el.setAttribute('open', '')
  }, [manual])

  function open(tool: ToolId) {
    setEmbedTab(undefined)
    if (page === 'home') scrollPosition.current = window.scrollY
    if (page === tool) return window.scrollTo(0, 0)
    history.pushState({ fromToolbox: true }, '', route(tool))
    setPage(tool)
    window.scrollTo(0, 0)
  }
  function back() {
    if (history.state?.fromToolbox) history.back()
    else location.hash = route('home')
  }
  function update(value: Partial<Settings>) {
    if (value.lang) {
      chosenLang.current = value.lang
      if (!embedded) syncLanguageParam(value.lang)
    }
    setData(prev => ({ ...prev, settings: { ...prev.settings, ...value } }))
  }
  function toggleFavorite(tool: ToolId) {
    setData(prev => ({ ...prev, favorites: prev.favorites.includes(tool)
      ? prev.favorites.filter(x => x !== tool) : [tool, ...prev.favorites] }))
  }
  function notify(text: string) {
    window.clearTimeout(timer.current)
    setNotice(text)
    timer.current = window.setTimeout(() => setNotice(''), 2200)
  }
  async function copy(text: string) {
    if (await copyText(text)) notify(t('已复制到剪贴板', 'Copied to clipboard'))
    else setManual(text)
  }
  const record: RecordResult = (title, text, shouldCopy) => {
    const entry = { title, text, time: Date.now() }
    setData(prev => ({ ...prev, history: [entry, ...prev.history].slice(0, 30) }))
    if (shouldCopy) void copy(text)
    else notify(t('已加入计算历史', 'Saved to history'))
  }
  const navigation = <nav aria-label={t('主导航', 'Main navigation')}>
    {tabs.map(([key, zh, en, Icon]) => <a key={key} href={route(key)} aria-current={tab === key ? 'page' : undefined}
      onClick={() => { scrollPosition.current = 0; window.scrollTo(0, 0) }}>
      <Icon size={22}/>{t(zh, en)}
    </a>)}
  </nav>
  const switches = <div className="switches">
    <button className="language" aria-label={t('切换到英文', 'Switch to Chinese')}
      onClick={() => update({ lang: lang === 'zh' ? 'en' : 'zh' })}>
      <span aria-current={lang === 'zh'}>中</span> / <span aria-current={lang === 'en'}>EN</span>
    </button>
    <button className="icon theme" aria-label={t('暗室深色模式', 'Darkroom mode')}
      title={t('暗室深色模式', 'Darkroom mode')} aria-pressed={settings.dark} onClick={() => update({ dark: !settings.dark })}>
      {settings.dark ? <Sun size={21}/> : <Moon size={21}/>}
    </button>
  </div>
  const storageWarning = temporary && <p className="hint error">
    {t('本机存储不可用，当前改动仅在本次打开期间保留。', 'Local storage unavailable. Changes last for this session only.')}
  </p>
  const profile = <ProfilePage {...{ data, update, open, copy, offline }}
    clear={() => setData(prev => ({ ...prev, history: [] }))}/>
  function toggleEmbedTab(next: typeof embedTab) {
    setEmbedTab(embedTab === next || page === next ? undefined : next)
    window.scrollTo(0, 0)
  }
  return <div className={embedded ? 'app embedded' : 'app'}>
    {embedded ? <header className="embed-bar">
      {tabs.map(([key, zh, en, Icon]) => {
        if (key !== 'profile' && key !== 'standards') return null
        const label = t(key === 'profile' ? '设置' : zh, en)
        return <button key={key} className="embed-tab" aria-label={label} title={label}
          aria-pressed={tab === key} onClick={() => toggleEmbedTab(key)}>
          <Icon size={18}/><span>{label}</span>
        </button>
      })}
      {embedTab && <button className="icon" aria-label={t('返回原页面', 'Return to previous page')}
        onClick={() => toggleEmbedTab(undefined)}><X size={18}/></button>}
      {switches}
    </header> : <>
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-label">DEKRA · EMC</div>
          <strong>{t('电磁计算工具箱', 'Engineering Toolbox')}</strong>
        </div>
        {navigation}
        <h2>{t('收藏工具', 'Favorites')}</h2>
        <div className="shortcuts">
          {!favorites.length && <p>{t('点击工具上的星标即可添加。', 'Star a tool to pin it here.')}</p>}
          {favorites.map(key => {
            const tool = tools[key]
            return <button key={key} aria-current={key === page ? 'page' : undefined} onClick={() => open(key)}>
              <tool.icon size={18}/>{t(tool.title, tool.titleEn)}
            </button>
          })}
        </div>
        {switches}
      </aside>
      {navigation}
    </>}
    {!embedded && <header className={page === 'home' ? 'brand home' : 'brand'}>
      <svg className="trace" viewBox="0 0 260 100" aria-hidden="true">
        <path d="M0 55H28L32 45L38 67L45 52H70L78 32L85 78L91 52H121L129 11L135 91L143 52H175L181 35L187 70L194 52H224L229 44L234 60L239 52H260"/>
      </svg>
      <div className="line">
        <div>
          {page === 'home' && <div className="brand-label">EMC TOOLBOX</div>}
          {page === 'home' ? <h1 className="brand-title">{appTitle}</h1>
            : <div className="brand-title">{appTitle}</div>}
        </div>
        {switches}
      </div>
    </header>}
    {/* Keep the calculator and its LIMS subscription mounted while viewing settings or standards. */}
    {embedTab && <main>
      {storageWarning}
      <h1>{tabName}</h1>
      {embedTab === 'profile' ? profile : <StandardsPage/>}
    </main>}
    <main style={embedTab ? { display: 'none' } : undefined}>
      {storageWarning}
      {page === 'home' && <h1 className="workspace-title">{tabName}</h1>}
      {!id && page !== 'home' && <h1>{tabName}</h1>}
      {page === 'home' && <HomePage {...{ query, setQuery, open, favorites, toggleFavorite }}/>}
      {page === 'quick' && <QuickConvertPage record={record}/>}
      {page === 'standards' && <StandardsPage/>}
      {page === 'profile' && profile}
      {id && Calculator && <CalculatorShell key={id} {...{ id, back, record, favorites, toggleFavorite }}>
        <Calculator record={record} initial={start} openSimulation={seed => {
          setStart(seed)
          open('power-simulation')
        }}/>
      </CalculatorShell>}
    </main>
    {notice && <div className="toast" role="status">{notice}</div>}
    {manual && <dialog ref={dialog} onClose={() => setManual('')}>
      <div className="line"><h2>{t('请长按或选中后复制', 'Select or long-press to copy')}</h2><button className="icon" aria-label={t('关闭', 'Close')} onClick={() => setManual('')}><X/></button></div>
      <textarea readOnly value={manual} onFocus={e => e.currentTarget.select()}/>
    </dialog>}
  </div>
}
