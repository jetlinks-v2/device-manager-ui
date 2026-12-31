import { onScopeDispose, ref, shallowRef, watch, type Ref } from 'vue'
import type { DocumentTarget } from '@device-manager-ui/api/deviceDocuments'
import { deviceDocumentLibraryId, deviceDocumentResourcePreview, deviceDocumentSearch, type DeviceDocumentSearchHit } from './deviceDocumentKnowledge'

const resultLimit = 20
export function useDeviceDocumentSearch(target: Readonly<Ref<DocumentTarget>>) {
  const search = deviceDocumentSearch()
  const Preview = deviceDocumentResourcePreview()
  const text = ref(''), keyword = ref('')
  const loading = ref(false), failed = ref(false)
  const results = shallowRef<DeviceDocumentSearchHit[]>([]), previewId = ref<string>()
  let request: AbortController | undefined
  function clear() {
    request?.abort(); request = undefined
    text.value = keyword.value = ''
    loading.value = failed.value = false
    results.value = []; previewId.value = undefined
  }
  watch([() => target.value.kind, () => target.value.id], clear, { flush: 'sync' })
  onScopeDispose(clear)

  async function run(value = keyword.value) {
    const query = value.trim()
    const { id, kind } = target.value
    if (!query) { clear(); return }
    if (!id || !search) return
    request?.abort()
    const active = new AbortController()
    request = active
    keyword.value = query
    results.value = []; previewId.value = undefined
    loading.value = true; failed.value = false
    try {
      const response = await search({ text: query, resourcesOnly: true, limit: String(resultLimit), params: {
        libraryIds: [deviceDocumentLibraryId], contextObject: { type: kind === 'product' ? 'product' : 'device', id },
      } }, active.signal)
      if (request !== active) return
      results.value = response.results
    } catch {
      if (request === active) failed.value = true
    } finally {
      if (request === active) loading.value = false
    }
  }
  return { available: Boolean(search), text, keyword, results, loading, failed, previewId, Preview, run, clear }
}
