import { computed, onScopeDispose, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { useI18n } from 'vue-i18n'
import type { Key } from 'ant-design-vue/es/_util/type'
import { cloneDeep, omit } from 'lodash-es'
import { downloadJson } from '@jetlinks-web-core/utils'
import { onlyMessage } from '@jetlinks-web-core/utils/comm'
import { useInstanceStore } from '../../../../../store/instance'
import { useProductStore } from '../../../../../store/product'
import { convertMetadata, getCodecs, detail as productDetail } from '../../../../../api/product'
import type { MetadataDocument } from '@jetlinks-web-core/components/Metadata/types'

/** 文本导出只隐藏规则编辑草稿，保留原始模型的其它扩展。 */
export function metadataText(value: string): string {
  const document: MetadataDocument = JSON.parse(value || '{}')
  const result = cloneDeep(document)
  result.properties = result.properties?.map(item => ({ ...item, expands: item.expands?.virtualRule ? omit(item.expands, ['virtualRule']) : item.expands }))
  return JSON.stringify(result)
}

/** 管理文本查看、格式转换和导出；过期转换不能覆盖当前格式或对象。 */
export function useMetadataText(props: { visible: boolean; type: 'product' | 'device' }, emit: (event: 'update:visible', value: boolean) => void) {
  const { t } = useI18n(), route = useRoute(), instance = useInstanceStore(), product = useProductStore()
  const loading = ref(false), error = ref(''), monacoValue = ref(''), format = ref<Key>('jetlinks')
  const rows = ref<Array<{ id: string; name: string }>>([])
  const codecs = computed(() => [{ id: 'jetlinks', name: t('Cat.index.300353-7') }, ...rows.value])
  const _visible = computed({ get: () => props.visible, set: value => emit('update:visible', value) })
  const current = computed(() => props.type === 'device' ? instance.current : product.current)
  const metadata = computed(() => current.value.metadata || '{}')
  let version = 0, disposed = false
  const close = () => { version++; emit('update:visible', false) }
  async function handleConvertMetadata(key: Key) {
    format.value = key
    const generation = ++version
    loading.value = true
    error.value = ''
    try {
      let source = metadata.value
      if (props.type === 'product' && key === 'jetlinks') {
        const result = await productDetail(String(current.value.id || route.params.id))
        if (!result.success && result.status !== 200) throw new Error(t('ThingModelEditor.saveFailed'))
        source = result.result.metadata
      }
      if (key === 'alink') {
        const result = await convertMetadata('to', 'alink', JSON.parse(source))
        if (!result.success && result.status !== 200) throw new Error(t('ThingModelEditor.saveFailed'))
        source = JSON.stringify(result.result)
      } else source = metadataText(source)
      if (!disposed && generation === version && props.visible) monacoValue.value = source
    } catch (reason) { if (!disposed && generation === version) error.value = reason instanceof Error ? reason.message : t('ThingModelEditor.saveFailed') }
    finally { if (!disposed && generation === version) loading.value = false }
  }
  async function loadCodecs() {
    try { const result = await getCodecs(); if (!disposed && result.status === 200) rows.value = result.result }
    catch (reason) { if (!disposed) error.value = reason instanceof Error ? reason.message : t('ThingModelEditor.saveFailed') }
  }
  const handleExport = () => {
    try { downloadJson(JSON.parse(monacoValue.value), t('Cat.index.300353-5', [current.value.name]), 'YYYY/MM/DD') }
    catch { onlyMessage(t('Cat.index.300353-6'), 'error') }
  }
  watch(() => [props.visible, props.type, current.value.id, metadata.value], () => {
    version++
    if (props.visible) void handleConvertMetadata(format.value)
  }, { immediate: true })
  void loadCodecs()
  onScopeDispose(() => { disposed = true; version++ })
  return { $t: t, _visible, loading, error, monacoValue, codecs, close, handleExport, handleConvertMetadata }
}
