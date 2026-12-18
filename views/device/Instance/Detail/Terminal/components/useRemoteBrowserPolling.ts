import { useRemoteBrowserAddressing } from './useRemoteBrowserAddressing'
import { onlyMessage } from '@jetlinks-web/utils'
import { useI18n } from 'vue-i18n'
import type { BrowserTabState } from './remoteBrowser.types'
import type { Ref } from 'vue'

export function useRemoteBrowserPolling(options: {
  browserTabs: Ref<BrowserTabState[]>
  browserIframeRefs: Ref<Record<string, HTMLIFrameElement>>
  getBrowserTab: (key?: string) => BrowserTabState | undefined
  addressing: ReturnType<typeof useRemoteBrowserAddressing>
}) {
  const { browserTabs, browserIframeRefs, getBrowserTab, addressing } = options
  const { getInputRelativeUrl, resolveTargetUrlFromProxyUrl, shouldSyncInputUrl } = addressing
  const { t: $t } = useI18n()

  let browserUrlSyncTimer: ReturnType<typeof setInterval> | null = null
  const browserLoadTimers: Record<string, ReturnType<typeof setTimeout>> = {}
  const browserDetectPending: Record<string, boolean> = {}
  const clearBrowserLoadDetect = (key?: string) => {
    if (key) {
      if (browserLoadTimers[key]) {
        clearTimeout(browserLoadTimers[key])
        delete browserLoadTimers[key]
      }
      delete browserDetectPending[key]
      return
    }
    Object.keys(browserLoadTimers).forEach((k) => {
      clearTimeout(browserLoadTimers[k])
      delete browserLoadTimers[k]
      delete browserDetectPending[k]
    })
  }
  const startBrowserLoadDetect = (key: string) => {
    const tab = getBrowserTab(key)
    if (!tab) return
    clearBrowserLoadDetect(key)
    browserDetectPending[key] = true
    browserLoadTimers[key] = setTimeout(() => {
      if (tab.loading) {
        tab.error = $t('Terminal.index.remote-17') as string
        tab.loading = false
        tab.syncLocked = false
        onlyMessage($t('Terminal.index.remote-17') as string, 'error')
      }
      browserDetectPending[key] = false
    }, 12000)
  }
  const clearBrowserUrlSync = () => {
    if (browserUrlSyncTimer) {
      clearInterval(browserUrlSyncTimer)
      browserUrlSyncTimer = null
    }
  }
  const syncIframeActualUrl = (tab: BrowserTabState) => {
    const iframe = browserIframeRefs.value[tab.key]
    if (!iframe) return
    try {
      const href = iframe.contentWindow?.location?.href
      if (!href) return
      if (!href.includes('/_proxy/') && tab.proxyBaseUrl) {
        const relative = getInputRelativeUrl(tab)
        const nextSrc = `${tab.proxyBaseUrl}${relative}`
        if (nextSrc !== tab.frameUrl) {
          iframe.setAttribute('src', nextSrc)
          tab.frameUrl = nextSrc
          tab.loading = true
          startBrowserLoadDetect(tab.key)
        }
        return
      }
      const mapped = resolveTargetUrlFromProxyUrl(href, tab.targetOrigin)
      if (mapped && !tab.isEditing && !tab.syncLocked && shouldSyncInputUrl(tab.inputUrl, mapped)) {
        tab.inputUrl = mapped
      }
    } catch (_e) {}
  }
  const startBrowserUrlSync = () => {
    clearBrowserUrlSync()
    browserUrlSyncTimer = setInterval(() => {
      browserTabs.value.forEach((tab) => syncIframeActualUrl(tab))
    }, 600)
  }
  return {
    browserUrlSyncTimer,
    browserLoadTimers,
    browserDetectPending,
    clearBrowserLoadDetect,
    startBrowserLoadDetect,
    clearBrowserUrlSync,
    syncIframeActualUrl,
    startBrowserUrlSync,
  }
}
