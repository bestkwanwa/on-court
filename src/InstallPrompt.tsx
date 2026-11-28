import { useEffect, useState } from 'react'
import { Download, X } from 'lucide-react'

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>
}

const DISMISS_KEY = 'oncourt:install-dismissed'

export default function InstallPrompt() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null)
  const [visible, setVisible] = useState(false)
  const [showHelp, setShowHelp] = useState(false)

  useEffect(() => {
    const isStandalone = window.matchMedia('(display-mode: standalone)').matches
      || (window.navigator as Navigator & { standalone?: boolean }).standalone === true
    if (isStandalone || sessionStorage.getItem(DISMISS_KEY)) return

    const onBeforeInstallPrompt = (event: Event) => {
      event.preventDefault()
      setDeferredPrompt(event as BeforeInstallPromptEvent)
      setVisible(true)
    }
    const onAppInstalled = () => {
      setDeferredPrompt(null)
      setVisible(false)
    }
    window.addEventListener('beforeinstallprompt', onBeforeInstallPrompt)
    window.addEventListener('appinstalled', onAppInstalled)
    const timer = window.matchMedia('(max-width: 680px)').matches
      ? window.setTimeout(() => setVisible(true), 2000)
      : null

    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstallPrompt)
      window.removeEventListener('appinstalled', onAppInstalled)
      if (timer !== null) window.clearTimeout(timer)
    }
  }, [])

  const dismiss = () => {
    sessionStorage.setItem(DISMISS_KEY, '1')
    setVisible(false)
  }

  const install = async () => {
    if (!deferredPrompt) {
      setShowHelp(true)
      return
    }
    try {
      await deferredPrompt.prompt()
      await deferredPrompt.userChoice
      setVisible(false)
    } catch {
      setShowHelp(true)
    } finally {
      setDeferredPrompt(null)
    }
  }

  if (!visible) return null

  return (
    <aside className="install-prompt" aria-label="安装 On Court">
      <img src="/icons/icon-192.png" alt="" />
      <div className="install-prompt-copy">
        <strong>安装 On Court</strong>
        <span>添加到主屏幕，更方便地接收上场提醒。</span>
        {showHelp && <p>请使用 Chrome 打开，然后从浏览器菜单选择“安装应用”或“添加到主屏幕”。</p>}
      </div>
      <button className="install-prompt-action" onClick={() => void install()}>
        <Download size={14} />{deferredPrompt ? '安装' : '如何安装'}
      </button>
      <button className="install-prompt-close" onClick={dismiss} aria-label="关闭安装提示"><X size={15} /></button>
    </aside>
  )
}
