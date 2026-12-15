import type { Component } from 'vue'
import { componentsRegistry, type RegistryAction } from '@jetlinks-web-core/utils/components-registry'
import type { useDiagnosticsAccess } from './views/link/diagnostics/useDiagnosticsAccess'

const page = 'link/RuntimeMonitor'
const slot = 'node-diagnostic-tabs'
const builtInTools = ['overview', 'jvm', 'mbean', 'logs'] as const
const reserved = new Set<string>([...builtInTools, 'sessions'])
type DiagnosticsAccess = ReturnType<typeof useDiagnosticsAccess>['value']
type TabPermission = 'query' | 'monitor' | 'logs'
const tabPermissions = new Set<unknown>(['query', 'monitor', 'logs'])

interface DiagnosticTabExtension {
  code: string
  labelKey: string
  component: Component
}

export type DiagnosticTab = (DiagnosticTabExtension & { label?: never }) | ({
  code: typeof builtInTools[number]
  component?: never
} & ({ labelKey: string; label?: never } | { label: string; labelKey?: never }))

/** 在 getRegisterComponents 中返回该项。页签激活时才挂载组件，并传入 nodeId、scopeKey、preferenceKey、active。 */
export function registerNodeDiagnosticTab(tab: DiagnosticTabExtension & { permission: TabPermission; order?: number }): RegistryAction {
  return {
    targetPage: page, targetModule: slot, code: tab.code, component: tab.component, order: tab.order,
    extraOptions: { labelKey: tab.labelKey, permission: tab.permission },
  }
}

export function availableDiagnosticTabs(access: DiagnosticsAccess): DiagnosticTab[] {
  if (!access.enter) return []
  const tabs: DiagnosticTab[] = [{ code: 'overview', labelKey: 'runtimeDiagnostics.overview' }]
  if (access.threads || access.jfr || access.heap) tabs.push({ code: 'jvm', labelKey: 'runtimeDiagnostics.performance' })
  if (access.monitor) tabs.push({ code: 'mbean', label: 'MBean' })
  if (access.logs) tabs.push({ code: 'logs', labelKey: 'runtimeDiagnostics.logs' })

  const claimed = new Set(reserved)
  for (const entry of [...componentsRegistry.getRegistry(`${page}:${slot}`)].sort((a, b) => (a.order ?? 0) - (b.order ?? 0))) {
    const { code, component, extraOptions } = entry
    const labelKey = extraOptions?.labelKey
    const permission = extraOptions?.permission
    if (!component || claimed.has(code) || !/^[a-z][a-z0-9-]{0,63}$/.test(code)
      || typeof labelKey !== 'string' || !labelKey || !tabPermissions.has(permission) || !access[permission as TabPermission]) continue
    claimed.add(code)
    tabs.push({ code, labelKey, component })
  }
  return tabs
}
