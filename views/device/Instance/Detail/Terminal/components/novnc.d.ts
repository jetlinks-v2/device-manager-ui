declare module '@novnc/novnc/lib/rfb' {
  /** noVNC 当前被终端使用的公开契约，保持原库运行时入口。 */
  export default class RFB extends EventTarget {
    constructor(target: HTMLElement, url: string)
    scaleViewport: boolean
    clipViewport: boolean
    resizeSession: boolean
    sendCredentials(credentials: { username?: string; password?: string }): void
    disconnect(): void
  }
}
