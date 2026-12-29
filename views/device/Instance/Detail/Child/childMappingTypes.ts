export type ChildMappingStatus = 'success' | 'error' | 'warning' | 'none'
export type ChildMappingAction = 'unbind' | 'undeploy' | 'deploy' | 'delete'
export interface ChildMappingDevice {
  id: string
  name?: string
  productId?: string
  productName?: string
  parentId?: string
  masterProductId?: string
  mappingId?: string
  registryTime?: number | string
  describe?: string
  state?: { value: string; text?: string }
  Mapping?: ChildMappingDevice
  MappingStatus?: ChildMappingStatus
  MappingError?: string
  Mappingtype?: 'auto'
  action?: string
  loading?: boolean
}
export interface ChildMappingResult { type: 'cloud' | 'edge'; success: boolean; successCount: number; errorMessage?: string }
