import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { i18nText } from '@jetlinks-web-core/components/I18n'
import { useInstanceStore } from '../../../../../../store/instance'
import { createFunctionDrafts, type FunctionDraft } from '../utils/functionDrafts'
import type { MetadataDocument, MetadataItem } from '@jetlinks-web-core/components/Metadata/types'

/** 当前设备的函数草稿只在模型变更时重建，切换语言只更新显示文案。 */
export function useLegacyFunctionDefinitions() {
  const { t, locale } = useI18n(), instance = useInstanceStore(), rows = ref<FunctionDraft[]>([]), error = ref('')
  const activeKey = ref(''), serchName = ref('')
  let definitions: MetadataItem[] = []
  const label = (item: MetadataItem, field: 'name' | 'description') => i18nText(item[field], item.expands?.i18nMessages?.[field], locale.value) || ''
  watch(() => instance.detail?.metadata, source => {
    try { const metadata: MetadataDocument = JSON.parse(source || '{}'); definitions = metadata.functions || []; rows.value = createFunctionDrafts(definitions, label); error.value = '' }
    catch { definitions = []; rows.value = []; error.value = t('ThingModelEditor.saveFailed') }
    activeKey.value = rows.value[0]?.id || ''
  }, { immediate: true })
  watch(locale, () => rows.value.forEach(row => {
    const definition = definitions.find(item => item.id === row.id)
    if (!definition) return
    row.name = label(definition, 'name') || row.id; row.description = label(definition, 'description')
    const inputs: MetadataItem[] = definition.inputs || definition.properties || []
    row.table.forEach(field => { const input = inputs.find(item => item.id === field.id); if (input) { field.name = label(input, 'name') || field.id; field.description = label(input, 'description') } })
  }))
  const filteredFunctions = computed(() => rows.value.filter(item => item.name.includes(serchName.value)))
  watch(serchName, () => { activeKey.value = filteredFunctions.value[0]?.id || '' })
  return { $t: t, rows, activeKey, serchName, filteredFunctions, error }
}
