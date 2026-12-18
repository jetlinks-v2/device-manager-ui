import { getBaseApi } from '@jetlinks-web-core/utils'
import type { BrowserTabState, BrowserPanelProps } from './remoteBrowser.types'
import type { Ref } from 'vue'

export function useRemoteBrowserAddressing(props: Readonly<BrowserPanelProps>, proxyKey: Ref<string>) {
  const getEncodedRemoteOrigin = (url: URL) => window.btoa(`${url.protocol}//${url.host}`)
  const buildProxyBaseUrl = (targetUrl: URL) => {
    if (!props.deviceId || !proxyKey.value) return ''
    const apiBase = getBaseApi()
    const encodedOrigin = getEncodedRemoteOrigin(targetUrl)
    return `${window.location.origin}${apiBase}/edge/device/${props.deviceId}/_proxy/${proxyKey.value}/${encodedOrigin}/`
  }
  const resolveTargetUrlFromProxyUrl = (proxyUrl: string, fallbackOrigin = '') => {
    try {
      const loaded = new URL(proxyUrl, window.location.origin)
      const parts = loaded.pathname.split('/').filter(Boolean)
      const proxyIndex = parts.findIndex((item) => item === '_proxy')
      if (proxyIndex === -1 || parts.length < proxyIndex + 3) return ''
      const encodedOrigin = parts[proxyIndex + 2]
      const targetOrigin = window.atob(encodedOrigin || '') || fallbackOrigin
      const relativePath = parts.slice(proxyIndex + 3).join('/')
      return `${targetOrigin}/${relativePath}${loaded.search}${loaded.hash}`
    } catch (_e) {
      return ''
    }
  }
  const normalizeUrlForCompare = (url: string) => {
    try {
      const parsed = new URL(url)
      const pathname = parsed.pathname === '/' ? '/' : parsed.pathname.replace(/\/+$/, '')
      return `${parsed.protocol}//${parsed.host}${pathname}${parsed.search}${parsed.hash}`
    } catch (_e) {
      return url.trim()
    }
  }
  const shouldSyncInputUrl = (currentUrl: string, nextUrl: string) => {
    if (!nextUrl) return false
    return normalizeUrlForCompare(currentUrl) !== normalizeUrlForCompare(nextUrl)
  }
  const normalizeInputToUrl = (raw: string) => {
    const value = raw.trim()
    if (!value) return value
    if (/^[a-zA-Z][a-zA-Z\d+\-.]*:\/\//.test(value)) return value
    return `http://${value}`
  }
  const getInputRelativeUrl = (tab: BrowserTabState) => {
    try {
      const u = new URL(normalizeInputToUrl(tab.inputUrl))
      const p = (u.pathname || '/').replace(/^\/+/, '')
      return `${p}${u.search}${u.hash}`
    } catch (_e) {
      return ''
    }
  }
  return {
    getEncodedRemoteOrigin,
    buildProxyBaseUrl,
    resolveTargetUrlFromProxyUrl,
    normalizeUrlForCompare,
    shouldSyncInputUrl,
    normalizeInputToUrl,
    getInputRelativeUrl,
  }
}
