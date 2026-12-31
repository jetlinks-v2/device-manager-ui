import { computed } from 'vue'
import type { FileReadSource } from '@jetlinks-web-core/services/file-address'
import { useI18n } from 'vue-i18n'
import { type IotDeviceProductTemplate } from '@device-manager-ui/api/device'
import { normalizeDeviceTypeValue } from '@device-manager-ui/utils/deviceType'
import type { CardSummaryData } from '@jetlinks-web-core/components'

interface DeviceLibraryCardProps {
  template: IotDeviceProductTemplate
  imageSource?: FileReadSource
  selected: boolean
  disabled: boolean
  compactMeta: boolean
  showDescription?: boolean
}

const categoryIcons: Record<string, string> = {
  video: 'VideoCameraOutlined',
  meter: 'DashboardOutlined',
  sensor: 'AppstoreOutlined',
  industrial: 'ClusterOutlined',
  integration: 'ApiOutlined',
}

export const deviceLibraryCategoryIcon = (category?: IotDeviceProductTemplate['category']) =>
  categoryIcons[category || 'integration'] || categoryIcons.integration

/** 将设备库和项目产品的展示字段适配为统一摘要卡，不执行请求或修改外部状态。 */
export function useDeviceLibraryCard(props: DeviceLibraryCardProps) {
  const { t } = useI18n()
  // 优先使用平铺标签，兼容仅返回分组标签的产品，并去除重复值。
  const tags = computed(() => {
    const groupedTags = props.template.tagGroups?.flatMap((group) => group.values ?? []) ?? []
    const values = props.template.tags?.length ? props.template.tags : groupedTags
    return [...new Set(values.map((value) => String(value || '').trim()).filter(Boolean))]
  })
  const visibleTags = computed(() => tags.value.slice(0, 3))
  const hiddenTagCount = computed(() => Math.max(tags.value.length - visibleTags.value.length, 0))
  const tagTooltip = computed(() => tags.value.join('、'))
  const cardData = computed<CardSummaryData>(() => {
    const deviceType = t('IotDeviceList.deviceType.' + normalizeDeviceTypeValue(props.template.displayDeviceType || props.template.deviceType))
    const accessMode = props.template.accessName || props.template.accessProvider || '--'
    return {
      title: props.template.name,
      subtitle: props.compactMeta ? [deviceType, accessMode].filter(Boolean).join(' · ') : deviceType,
      description: props.showDescription === false ? '' : (props.template.summary || ''),
      avatar: {
        src: props.template.photoUrl?.trim() || undefined,
        imageSource: props.imageSource,
        // Avatar 图片加载失败时使用分类图标作为回退。
        icon: deviceLibraryCategoryIcon(props.template.category),
        alt: t('IotDeviceList.iconAlt', { name: props.template.name }),
      },
      status: props.selected
        ? { text: t('IotDeviceList.add.selected'), tone: 'info' }
        : props.disabled
          ? { text: t('IotDeviceList.add.unselectableTemplate'), tone: 'default' }
          : undefined,
      meta: props.compactMeta ? [] : [
        { key: 'device-type', label: t('IotDeviceList.add.deviceType'), value: deviceType, icon: 'AppstoreOutlined' },
        { key: 'access-mode', label: t('IotDeviceList.add.accessMode'), value: accessMode, icon: 'ApiOutlined' },
      ],
    }
  })

  return { cardData, visibleTags, hiddenTagCount, tagTooltip }
}
