/// <reference types="vite/client" />
import { createRoot } from 'react-dom/client'
import App from './App'
import './styles/theme.css'

const root = createRoot(document.getElementById('root')!)
function render(offline: string) {
  root.render(<App offline={offline}/>)
}

async function enableOffline() {
  if (location.protocol === 'file:') return render('单文件离线版已就绪，可在本机无网环境使用。')
  const isCapacitorNative = Boolean((window as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.())
  if (isCapacitorNative) return render('客户端已内置全部离线资源，无需联网即可使用。')
  if (!import.meta.env.PROD) return render('开发环境未注册离线服务。')
  if (!('serviceWorker' in navigator) || !('caches' in window)) {
    return render('当前环境不支持离线缓存，请使用支持 PWA 的浏览器和安全连接。')
  }
  try {
    const hadController = Boolean(navigator.serviceWorker.controller)
    let refreshing = false
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!hadController || refreshing) return
      refreshing = true
      location.reload()
    })
    await navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' })
    await navigator.serviceWorker.ready
    // sw.js precaches the shell only. Capture Vite's hashed assets on the first visit too.
    const assets = Array.from(document.querySelectorAll<HTMLScriptElement | HTMLLinkElement>(
      'script[type="module"][src],link[rel="stylesheet"],link[rel="modulepreload"]'
    ), el => el instanceof HTMLScriptElement ? el.src : el.href)
      .filter(url => new URL(url).origin === location.origin)
    const cache = await caches.open('emc-calc-pwa-v5')
    const check = async (url: string) => !!(await cache.match(url))
    await Promise.all(assets.map(async url => { if (!await check(url)) await cache.add(url) }))
    const ready = (await Promise.all(['/', '/index.html', ...assets].map(check))).every(Boolean)
    render(ready ? '离线资源已缓存，可在本机使用。' : '部分资源尚未缓存，请联网后刷新。')
  } catch {
    render('未能确认离线缓存，请在安全连接下联网刷新。')
  }
}
render('正在检查离线资源…')
void enableOffline()
