export type BrowserTabState = {
  key: string
  title: string
  inputUrl: string
  frameUrl: string
  frameRenderKey: number
  error: string
  targetOrigin: string
  proxyBaseUrl: string
  loading: boolean
  isEditing: boolean
  syncLocked: boolean
}
export type BrowserPanelProps = {
  deviceId: string
}
