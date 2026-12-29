export interface ChildDeviceChoice {
  id: string
  name?: string
  productId?: string
  productName?: string
  describe?: string
  registryTime?: number | string
  state?: { value: string; text?: string }
}
export interface ChildDevicePageQuery { terms?: { column?: string; termType?: string; type?: string; value?: unknown; terms?: ChildDevicePageQuery['terms'] }[]; [key: string]: unknown }
