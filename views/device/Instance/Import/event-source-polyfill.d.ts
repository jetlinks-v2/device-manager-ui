/** 文件导入和地图共享的现有 SSE 依赖，仅补充其实际公开事件契约。 */
declare module 'event-source-polyfill' {
  export interface EventSourceOptions { withCredentials?: boolean; headers?: Record<string, string>; heartbeatTimeout?: number }
  export interface EventSourceErrorEvent extends Event { status?: number; message?: string }
  export class EventSourcePolyfill extends EventTarget {
    constructor(url: string, options?: EventSourceOptions)
    readonly url: string
    readonly readyState: number
    readonly withCredentials: boolean
    readonly CONNECTING: number
    readonly OPEN: number
    readonly CLOSED: number
    onopen: ((event: Event) => void) | null
    onmessage: ((event: MessageEvent<string>) => void) | null
    onerror: ((event: EventSourceErrorEvent) => void) | null
    close(): void
  }
}
