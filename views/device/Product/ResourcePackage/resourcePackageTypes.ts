import type { ProductItem } from '../typings'

export type ResourceEnum = string | { value?: string; text?: string; name?: string }
export interface ResourceConfiguration {
  host?: string
  port?: number | string
  publicHost?: string
  publicPort?: number | string
  remoteHost?: string
  remotePort?: number | string
  transport?: string
  secure?: boolean
  [key: string]: unknown
}
export interface PackageResource {
  id?: string
  name?: string
  type?: ResourceEnum
  provider?: ResourceEnum
  version?: string
  description?: string
  describe?: string
  shareCluster?: boolean
  configuration?: ResourceConfiguration
  cluster?: { configuration?: ResourceConfiguration }[]
  [key: string]: unknown
}
export interface PackageCategory { id: string; name?: string; children?: PackageCategory[]; [key: string]: unknown }
/** 只记录本地资源引用；包内资源直接由服务端解析 ZIP。 */
export interface ResourceSelection { source: 'LOCAL'; id?: string }
export interface LocalResourceOption { label: string; value: string; type?: string; version?: string; description?: string; resource?: PackageResource }
export interface ResourcePackageProduct extends Omit<Partial<ProductItem>, 'deviceType' | 'configuration'> {
  deviceType?: string
  configuration?: Record<string, unknown>
  [key: string]: unknown
}
