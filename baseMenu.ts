import baseMenu from './baseMenu.json'
import p from './package.json'
import { metricMenuCatalog } from './metricMenu'

type MenuItem = {
  code?: string
  owner?: string
  children?: MenuItem[]
  options?: Record<string, unknown>
  [key: string]: unknown
}

const handleMenu = (menus: MenuItem[], inheritedRuntime = false): MenuItem[] => menus.map(item => {
  const isRuntime = inheritedRuntime || item.owner === 'iot' || item.owner === 'app'

  return {
    ...item,
    children: item.children ? handleMenu(item.children, isRuntime) : undefined,
    options: { appName: p.id || p.name, ...item.options },
    ...(isRuntime ? { runtime: true } : {}),
  }
})

export default () => {
  return handleMenu(metricMenuCatalog(baseMenu))
}
