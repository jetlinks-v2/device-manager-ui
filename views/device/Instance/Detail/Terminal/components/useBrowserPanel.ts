import { useRemoteBrowserPolling } from './useRemoteBrowserPolling'
import { useRemoteBrowserAddressing } from './useRemoteBrowserAddressing'
import { randomString, onlyMessage } from '@jetlinks-web/utils'
import { getRemoteProxyUrl } from '../../../../../../api/instance'
import { useI18n } from 'vue-i18n'
import { ref } from 'vue'
import { onMounted } from 'vue'
import { onBeforeUnmount } from 'vue'
import { nextTick } from 'vue'
import type { BrowserTabState, BrowserPanelProps } from './remoteBrowser.types'
export type { BrowserPanelProps } from './remoteBrowser.types'
/**
 * 远程浏览器会话拥有代理 key、标签页、地址历史和 iframe 引用，地址解析与远程轮询由并列子会话负责。
 * 设备、标签页或目标 URL 变化时旧代理与轮询结果不能写回当前页，关闭和卸载释放 iframe 引用及轮询。
 * 当前消费树未包 KeepAlive，若后续引入停用/恢复需补充 onDeactivated/onActivated 会话边界；组件不直接请求 API。
 */
export function useBrowserPanel(props: Readonly<BrowserPanelProps>) {
  const { t: $t } = useI18n()
  const proxyKey = ref('')
  const addressing = useRemoteBrowserAddressing(props, proxyKey)
  const {
    getEncodedRemoteOrigin,
    buildProxyBaseUrl,
    resolveTargetUrlFromProxyUrl,
    normalizeUrlForCompare,
    shouldSyncInputUrl,
    normalizeInputToUrl,
    getInputRelativeUrl,
  } = addressing
  const browserHistory = ref<string[]>([])
  const browserIframeRefs = ref<Record<string, HTMLIFrameElement>>({})
  const REMOTE_HISTORY_KEY = 'device_terminal_remote_browser_history'
  const createBrowserTab = (): BrowserTabState => ({
    key: randomString(8),
    title: $t('Terminal.index.remote-20') as string,
    inputUrl: '',
    frameUrl: '',
    frameRenderKey: 0,
    error: '',
    targetOrigin: '',
    proxyBaseUrl: '',
    loading: false,
    isEditing: false,
    syncLocked: false,
  })
  const browserTabs = ref<BrowserTabState[]>([createBrowserTab()])
  const activeBrowserTabKey = ref(browserTabs.value[0].key)
  const showBrowserMask = (tab: BrowserTabState) => !tab.frameUrl && !tab.error
  const getBrowserHistoryOptions = (inputUrl: string) => {
    const text = inputUrl.trim().toLowerCase()
    return browserHistory.value
      .filter((item) => !text || item.toLowerCase().includes(text))
      .map((item) => ({ value: item }))
  }
  const getBrowserTab = (key?: string) => {
    const targetKey = key || activeBrowserTabKey.value
    return browserTabs.value.find((item) => item.key === targetKey)
  }
  const {
    browserUrlSyncTimer,
    browserLoadTimers,
    browserDetectPending,
    clearBrowserLoadDetect,
    startBrowserLoadDetect,
    clearBrowserUrlSync,
    syncIframeActualUrl,
    startBrowserUrlSync,
  } = useRemoteBrowserPolling({ browserTabs, browserIframeRefs, getBrowserTab, addressing })
  const addBrowserTab = () => {
    const tab = createBrowserTab()
    browserTabs.value.push(tab)
    activeBrowserTabKey.value = tab.key
  }
  const removeBrowserTab = (key: string) => {
    if (browserTabs.value.length === 1) return
    clearBrowserLoadDetect(key)
    delete browserIframeRefs.value[key]
    const idx = browserTabs.value.findIndex((item) => item.key === key)
    browserTabs.value = browserTabs.value.filter((item) => item.key !== key)
    if (activeBrowserTabKey.value === key) {
      const next = browserTabs.value[Math.max(0, idx - 1)] || browserTabs.value[0]
      activeBrowserTabKey.value = next.key
    }
  }
  const onBrowserTabEdit = (targetKey: string | number | MouseEvent | KeyboardEvent, action: 'add' | 'remove') => {
    if (action === 'add') return addBrowserTab()
    if (typeof targetKey === 'string') removeBrowserTab(targetKey)
  }
  const setBrowserIframeRef = (el: any, key: string) => {
    if (el) browserIframeRefs.value[key] = el as HTMLIFrameElement
    else delete browserIframeRefs.value[key]
  }
  const buildRemoteFrameUrl = (targetUrl: URL, tab: BrowserTabState) => {
    const base = buildProxyBaseUrl(targetUrl)
    if (!base) return ''
    tab.proxyBaseUrl = base
    const pathname = targetUrl.pathname.replace(/^\/+/, '')
    return `${base}${pathname}${targetUrl.search}${targetUrl.hash}`
  }
  const ensureProxyKey = async (force = false) => {
    if (!props.deviceId) return
    if (!force && proxyKey.value) return
    const resp = await getRemoteProxyUrl(props.deviceId)
    proxyKey.value = resp?.result || ''
  }
  const saveBrowserHistory = (url: string) => {
    if (!url) return
    const next = [url, ...browserHistory.value.filter((item) => item !== url)].slice(0, 20)
    browserHistory.value = next
    localStorage.setItem(REMOTE_HISTORY_KEY, JSON.stringify(next))
  }
  const clearBrowserHistory = () => {
    browserHistory.value = []
    localStorage.removeItem(REMOTE_HISTORY_KEY)
  }
  const onBrowserInputFocus = (key: string) => {
    const tab = getBrowserTab(key)
    if (tab) tab.isEditing = true
  }
  const onBrowserInputBlur = (key: string) => {
    const tab = getBrowserTab(key)
    if (tab) {
      setTimeout(() => {
        tab.isEditing = false
      }, 120)
    }
  }
  const onBrowserInputChange = (key: string, value: string) => {
    const tab = getBrowserTab(key)
    if (!tab) return
    tab.inputUrl = value
    if (tab.isEditing) tab.syncLocked = true
  }
  const onBrowserHistorySelect = (key: string, value: string) => {
    const tab = getBrowserTab(key)
    if (!tab) return
    tab.inputUrl = value
    tab.isEditing = false
    tab.syncLocked = false
    handleOpenBrowser(key)
  }
  const parseInputUrl = (tab: BrowserTabState) => {
    const raw = normalizeInputToUrl(tab.inputUrl)
    if (!raw) {
      onlyMessage($t('Terminal.index.remote-4') as string)
      return null
    }
    tab.inputUrl = raw
    const targetUrl = new URL(raw)
    if (!/^https?:$/.test(targetUrl.protocol)) {
      tab.error = $t('Terminal.index.remote-5') as string
      return null
    }
    return targetUrl
  }
  const handleOpenBrowser = async (key?: string) => {
    const tab = getBrowserTab(key)
    if (!tab) return
    try {
      tab.isEditing = false
      // 导航完成前禁止 syncIframeActualUrl 用旧 iframe 地址覆盖地址栏（回车/访问与历史选中一致）
      tab.syncLocked = true
      tab.loading = true
      tab.error = ''
      const targetUrl = parseInputUrl(tab)
      if (!targetUrl) {
        tab.loading = false
        tab.syncLocked = false
        return
      }
      // 每次点击「访问」都强制重新申请密钥，避免旧 key 过期后无法刷新
      await ensureProxyKey(true)
      if (!proxyKey.value) {
        tab.error = $t('Terminal.index.remote-6') as string
        tab.loading = false
        tab.syncLocked = false
        return
      }
      saveBrowserHistory(targetUrl.href)
      tab.inputUrl = targetUrl.href
      tab.targetOrigin = `${targetUrl.protocol}//${targetUrl.host}`
      tab.title = targetUrl.host
      const nextFrameUrl = buildRemoteFrameUrl(targetUrl, tab)
      if (nextFrameUrl === tab.frameUrl) {
        tab.frameRenderKey += 1
        await nextTick()
        const iframe = browserIframeRefs.value[tab.key]
        if (iframe) iframe.setAttribute('src', nextFrameUrl)
        startBrowserLoadDetect(tab.key)
        return
      }
      tab.frameUrl = nextFrameUrl
      startBrowserLoadDetect(tab.key)
    } catch (_e) {
      tab.error = $t('Terminal.index.remote-7') as string
      tab.loading = false
      tab.syncLocked = false
    }
  }
  const handleOpenNewWindow = async (key?: string) => {
    const tab = getBrowserTab(key)
    if (!tab) return
    try {
      const iframe = browserIframeRefs.value[tab.key]
      const currentFrameProxyUrl = iframe?.contentWindow?.location?.href
      if (currentFrameProxyUrl && currentFrameProxyUrl.includes('/_proxy/')) {
        window.open(currentFrameProxyUrl, '_blank')
        return
      }
      const targetUrl = parseInputUrl(tab)
      if (!targetUrl) return
      await ensureProxyKey(true)
      if (!proxyKey.value) {
        tab.error = $t('Terminal.index.remote-6') as string
        return
      }
      saveBrowserHistory(targetUrl.href)
      tab.inputUrl = targetUrl.href
      tab.targetOrigin = `${targetUrl.protocol}//${targetUrl.host}`
      tab.title = targetUrl.host
      window.open(buildRemoteFrameUrl(targetUrl, tab), '_blank')
    } catch (_e) {
      tab.error = $t('Terminal.index.remote-7') as string
    }
  }
  const handleBrowserFrameLoad = (key: string) => {
    const tab = getBrowserTab(key)
    const iframe = browserIframeRefs.value[key]
    if (!tab || !iframe) return
    try {
      tab.loading = false
      if (browserDetectPending[key]) {
        onlyMessage($t('Terminal.index.remote-18') as string, 'success')
        browserDetectPending[key] = false
      }
      clearBrowserLoadDetect(key)
      const loadedHref = iframe.contentWindow?.location?.href || ''
      const src = iframe.getAttribute('src') || tab.frameUrl
      if (!src || !loadedHref) return
      const currentPath = (iframe.contentWindow?.location?.pathname || '').replace(/^\/+/, '')
      const currentSearch = iframe.contentWindow?.location?.search || ''
      const currentHash = iframe.contentWindow?.location?.hash || ''

      if (!loadedHref.includes('/_proxy/') && tab.proxyBaseUrl) {
        const relative = getInputRelativeUrl(tab) || `${currentPath}${currentSearch}${currentHash}`
        const nextSrc = `${tab.proxyBaseUrl}${relative}`
        iframe.setAttribute('src', nextSrc)
        tab.frameUrl = nextSrc
        tab.loading = true
        startBrowserLoadDetect(key)
        return
      }

      if (!loadedHref.startsWith(src)) {
        const srcPrefix = src.split('/').slice(0, 7).join('/')
        const hrefPrefix = loadedHref.split('/').slice(0, 7).join('/')
        if (srcPrefix !== hrefPrefix) {
          const nextSrc = `${tab.proxyBaseUrl || src}${currentPath}${currentSearch}${currentHash}`
          iframe.setAttribute('src', nextSrc)
          tab.frameUrl = nextSrc
          tab.loading = true
          startBrowserLoadDetect(key)
          return
        }
      }

      const targetUrl = resolveTargetUrlFromProxyUrl(loadedHref, tab.targetOrigin)
      if (targetUrl) {
        if (!tab.isEditing && !tab.syncLocked && shouldSyncInputUrl(tab.inputUrl, targetUrl)) {
          tab.inputUrl = targetUrl
        }
        saveBrowserHistory(targetUrl)
      }
    } catch (_e) {
      tab.loading = false
      clearBrowserLoadDetect(key)
    } finally {
      // 若未再次进入 loading（子流程里会改 src 并置 loading），允许地址栏与 iframe 同步
      if (!tab.loading) {
        tab.syncLocked = false
      }
    }
  }
  onMounted(() => {
    const localHistory = localStorage.getItem(REMOTE_HISTORY_KEY)
    if (localHistory) {
      try {
        const list = JSON.parse(localHistory)
        if (Array.isArray(list)) browserHistory.value = list.filter((item) => typeof item === 'string')
      } catch (_e) {
        browserHistory.value = []
      }
    }
    startBrowserUrlSync()
  })
  onBeforeUnmount(() => {
    clearBrowserLoadDetect()
    clearBrowserUrlSync()
  })
  return {
    $t,
    browserTabs,
    activeBrowserTabKey,
    showBrowserMask,
    getBrowserHistoryOptions,
    onBrowserTabEdit,
    setBrowserIframeRef,
    clearBrowserHistory,
    onBrowserInputFocus,
    onBrowserInputBlur,
    onBrowserInputChange,
    onBrowserHistorySelect,
    handleOpenBrowser,
    handleOpenNewWindow,
    handleBrowserFrameLoad,
  }
}
