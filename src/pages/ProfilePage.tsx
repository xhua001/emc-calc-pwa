import { useI18n } from '../i18n'
import { useState } from 'react'
import { ChevronRight, Copy, HardDrive, Trash2 } from 'lucide-react'
import { Choices, Panel, useSettings } from '../components/FormulaField'
import { tools, type ToolId } from '../data/toolCatalog'
import type { LocalData, Settings } from '../utils/storage'

const offlineEn: Record<string, string> = {
  '单文件离线版已就绪，可在本机无网环境使用。': 'Single-file offline build is ready; works without network.',
  '客户端已内置全部离线资源，无需联网即可使用。': 'The app includes all resources for offline use.',
  '开发环境未注册离线服务。': 'Offline service is disabled in development.',
  '当前环境不支持离线缓存，请使用支持 PWA 的浏览器和安全连接。': 'Offline caching requires a PWA browser and secure connection.',
  '离线资源已缓存，可在本机使用。': 'Offline resources are cached on this device.',
  '部分资源尚未缓存，请联网后刷新。': 'Some resources are missing. Refresh when online.',
  '未能确认离线缓存，请在安全连接下联网刷新。': 'Cache status unknown. Refresh over a secure connection.',
  '正在检查离线资源…': 'Checking offline resources…',
}

interface Props {
  data: LocalData
  update: (value: Partial<Settings>) => void
  open: (id: ToolId) => void
  clear: () => void
  copy: (text: string) => void
  offline: string
}
function Toggle({ label, checked, change }: { label: string; checked: boolean; change: () => void }) {
  return <button className="toggle" role="switch" aria-checked={checked} onClick={change}>{label}<span/></button>
}
export function ProfilePage({ data, update, open, clear, copy, offline }: Props) {
  const { t } = useI18n()
  const s = useSettings()
  const [confirming, confirm] = useState(false)
  return <>
    <Panel title={t('显示与计算', 'Display and calculations')}>
      <div className="setting"><span>{t('语言', 'Language')}</span>
        <Choices<Settings['lang']> label={t('语言', 'Language')} value={s.lang}
          options={[['zh', '中'], ['en', 'EN']]} onChange={lang => update({ lang })}/>
      </div>
      <div className="setting"><span>{t('小数位数', 'Decimal places')}</span>
        <Choices<Settings['digits']> label={t('小数位数', 'Decimal places')} value={s.digits} options={[[2,'2'], [3,'3'], [4,'4']]} onChange={digits => update({ digits })}/>
      </div>
      <Toggle label={t('科学计数法', 'Scientific notation')} checked={s.scientific} change={() => update({ scientific: !s.scientific })}/>
      {!s.scientific && <p>{t('非零结果若按当前精度会显示为零，自动改用科学计数法。', 'Small values that would round to zero use scientific notation.')}</p>}
      <div className="setting"><span>{t('默认系统阻抗', 'Default impedance')}</span>
        <Choices<Settings['impedance']> label={t('默认系统阻抗', 'Default impedance')} value={s.impedance} options={[[50,'50 Ω'], [75,'75 Ω']]} onChange={impedance => update({ impedance })}/>
      </div>
      <Toggle label={t('暗室深色模式', 'Darkroom mode')} checked={s.dark} change={() => update({ dark: !s.dark })}/>
      <p>{t('固定阻抗的校准夹具、探头和接收机按各自条件计算。', 'Fixtures, probes and receivers with fixed impedances use their own values.')}</p>
    </Panel>
    <Panel title={t('我的收藏', 'Favorites')}>
      {data.favorites.length ? data.favorites.map(id =>
        <button className="favorite-row" key={id} onClick={() => open(id)}>{t(tools[id].title, tools[id].titleEn)}<ChevronRight size={17}/></button>)
        : <p>{t('点击工具右上角的星标即可收藏并置顶。', 'Select the star on a tool to pin it.')}</p>}
    </Panel>
    <Panel title={t('计算历史', 'History')} aside={data.history.length > 0 &&
      <button className="link danger" onClick={() => confirm(true)}><Trash2 size={16}/>{t('清空', 'Clear')}</button>}>
      {confirming && <div className="confirm">
        <p>{t('清空本机全部计算历史？清空后无法恢复。', 'Delete all local history? This cannot be undone.')}</p>
        <div className="line">
          <button className="link" onClick={() => confirm(false)}>{t('取消', 'Cancel')}</button>
          <button className="link danger" onClick={() => { clear(); confirm(false) }}>{t('确认清空', 'Confirm deletion')}</button>
        </div>
      </div>}
      <p>{t('保存或复制结果后自动记录，仅保留最近 30 条。', 'The last 30 saved or copied results are kept.')}</p>
      {data.history.map((entry, index) => <details className="history" key={entry.time + '-' + index}>
        <summary><strong>{entry.title}</strong><small>{new Date(entry.time).toLocaleString(t('zh-CN', 'en-GB'))}</small></summary>
        <pre>{entry.text}</pre>
        <button className="link" onClick={() => copy(entry.text)}><Copy size={16}/>{t('复制此记录', 'Copy entry')}</button>
      </details>)}
    </Panel>
    <Panel title={t('离线 PWA', 'Offline PWA')} aside={<HardDrive size={19}/>}>
      <p role="status">{t(offline, offlineEn[offline] ?? offline)}</p>
      <p>{t('收藏、设置和历史保存在当前浏览器，清除站点数据会一并移除。', 'Favorites, preferences and history are stored in this browser. Clearing site data removes them.')}</p>
    </Panel>
  </>
}
