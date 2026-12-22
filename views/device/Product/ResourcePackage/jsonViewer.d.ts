declare module 'vue3-json-viewer' {
  import type { DefineComponent } from 'vue'
  export const JsonViewer: DefineComponent<{ value?: object | string | number | boolean; copyable?: boolean | { copyText?: string; copiedText?: string }; expanded?: boolean; expandDepth?: number; boxed?: boolean }>
}
