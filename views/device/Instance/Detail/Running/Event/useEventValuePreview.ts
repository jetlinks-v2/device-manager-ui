import { getFileReadUrl } from '@jetlinks-web-core/services/file-address'
import { onDeactivated, onScopeDispose, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { onlyMessage } from '@jetlinks-web/utils'
import { proxyUrl } from '../../../../../../api/instance'
import { useInstanceStore } from '../../../../../../store/instance'
import { eventBase64Blob, eventMimeType } from './eventValueFormat'
import type { useEventValueDisplay } from './useEventValueDisplay'

/** 文件预览持有 Blob URL 和代理请求代次，关闭作用域后不再创建对象 URL。 */
export function useEventValuePreview(display: ReturnType<typeof useEventValueDisplay>) {
  const { t } = useI18n(), instance = useInstanceStore()
  const previewVisible = ref(false), previewSrc = ref(''), previewType = ref<'image' | 'video' | 'pdf' | 'json' | 'text'>('text'), pendingAction = ref(''), error = ref('')
  const urls = new Set<string>()
  let generation = 0, disposed = false
  const clear = () => { generation++; pendingAction.value = ''; previewVisible.value = false; previewSrc.value = ''; error.value = ''; for (const url of urls) window.URL.revokeObjectURL(url); urls.clear() }
  const blobUrl = (blob: Blob) => { const url = window.URL.createObjectURL(blob); urls.add(url); return url }
  const resolveSource = async (version: number) => {
    const source = display.fileSource.value
    if (!source) return ''
    if (display.bodyType.value === 'base64') {
      if (source.startsWith('data:')) return source
      return blobUrl(eventBase64Blob(source, eventMimeType(display.fileCategory.value)))
    }
    if (instance.current.accessProvider === 'agent-device-gateway' && /^https?:\/\//.test(source)) {
      const id = instance.current.deviceType?.value === 'childrenDevice' ? instance.current.parentId : instance.current.id
      if (!id) return ''
      const blob: Blob = await proxyUrl(id, source)
      if (disposed || version !== generation) return ''
      return blobUrl(blob)
    }
    return getFileReadUrl(source)
  }
  const run = async (action: 'preview' | 'open') => {
    if (pendingAction.value) return
    const version = generation
    pendingAction.value = action; error.value = ''
    try {
      const source = await resolveSource(version)
      if (disposed || version !== generation) return
      if (!source) throw new Error(t('Property.ValueRender.865445-1'))
      if (action === 'open') window.open(source, '_blank', 'noopener,noreferrer')
      else { previewSrc.value = source; previewType.value = display.fileCategory.value === 'img' ? 'image' : display.fileCategory.value === 'video' ? 'video' : display.fileCategory.value === 'pdf' ? 'pdf' : 'text'; previewVisible.value = true }
    } catch (reason) {
      if (!disposed && version === generation) { error.value = reason instanceof Error ? reason.message : t('Property.ValueRender.865445-1'); onlyMessage(error.value, 'error') }
    } finally { if (!disposed && version === generation) pendingAction.value = '' }
  }
  watch([display.fileSource, display.bodyType, display.fieldId, display.fileCategory, () => instance.current.id], clear)
  onDeactivated(clear)
  onScopeDispose(() => { disposed = true; clear() })
  return { previewVisible, previewSrc, previewType, pendingAction, error,
    openPreview: () => { if (display.canPreview.value) return run('preview') }, openInNewPage: () => run('open'),
    openDetail: () => { previewType.value = ['object', 'array', 'geoPoint'].includes(display.valueType.value) ? 'json' : 'text'; previewVisible.value = true } }
}
