import { getFileReadUrl } from '@jetlinks-web-core/services/file-address'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { onlyMessage } from '@jetlinks-web/utils'
import { getType } from './index'
import type { HistoryProperty } from './Detail/propertyHistoryModel'
export interface PropertyValueRecord { formatValue?: unknown; [key: string]: unknown }
export interface PropertyValueProps { data: HistoryProperty; value: PropertyValueRecord; type: string }

/** 属性值展示只派生文本与弹窗意图，保持文件预览格式限制。 */
export function usePropertyValueDisplay(props: PropertyValueProps) {
  const { t } = useI18n(), visible = ref(false), _types = ref('')
  const fileValue = computed(() => typeof props.value.formatValue === 'string' ? props.value.formatValue : '')
  const getDetail = (category: string) => {
    const value = fileValue.value
    if (category === 'obj') { _types.value = 'obj'; visible.value = true; return }
    if (document.location.protocol === 'https:' && getFileReadUrl(value).startsWith('http:')) { onlyMessage(t('Property.ValueRender.865445-0'), 'error'); return }
    if (category === 'video' && ['.rmvb', '.mvb'].some(item => value.includes(item))) { onlyMessage(t('Property.ValueRender.865445-2'), 'error'); return }
    _types.value = (category === 'img' ? ['.jpg', '.png', '.jpeg'] : ['.m3u8', '.flv', '.mp4']).find(item => value.includes(item)) || '--'
    visible.value = true
  }
  return { visible, _types, fileValue, getDetail, _type: computed(() => getType(fileValue.value)),
    valueClass: computed(() => props.type === 'card' ? 'cardValue' : 'otherValue'),
    empty: computed(() => props.value.formatValue === undefined || props.value.formatValue === null || props.value.formatValue === '') }
}
