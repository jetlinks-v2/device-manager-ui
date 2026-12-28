<template>
  <div class="product-summary">
    <DetailHeader
      variant="summary"
      compact
      :title="name"
      :resource-type="{ icon: typeIcon, label: deviceType }"
      :meta-label="$t('Product.directory.productInfo')"
    >
      <template #icon
        ><a-popover v-if="canUpdate" :open="imageOpen" @open-change="changeImageOpen" trigger="click" placement="bottomLeft"
          ><button
            type="button"
            class="product-summary__image"
            :aria-label="$t('Product.directory.editImage')"
            :disabled="busy"
            :aria-expanded="imageOpen"
          >
            <a-avatar class="product-summary__avatar" shape="square" :src="photo.src.value || undefined"
              :load-error="photo.handleError">
              <template #icon><ObjectTypeIcon type-id="product" /></template>
            </a-avatar><span class="product-summary__image-edit"><AIcon type="EditOutlined" /></span></button
          ><template #content
            ><div class="product-summary__image-editor">
              <pro-upload
                v-model="imageDraft"
                @crop-visible-change="cropping = $event"
                accept="image/png,image/jpeg,image/webp,image/svg+xml"
              /><a-space
                ><a-button size="small" :disabled="busy" @click="imageOpen = false">{{
                  $t('Product.directory.cancel')
                }}</a-button
                ><a-button size="small" type="primary" :loading="busy" @click="saveImage">{{
                  $t('Product.directory.save')
                }}</a-button></a-space
              >
            </div></template
          ></a-popover
        ><a-avatar
          v-else
          class="product-summary__avatar"
          shape="square"
          :src="photo.src.value || undefined"
              :load-error="photo.handleError"
          :aria-label="name"
        ><template #icon><ObjectTypeIcon type-id="product" /></template></a-avatar
      ></template>
      <template #title
        ><I18nTextEditable
          :key="product.id"
          :value="product.name"
          :i18n-messages="product.i18nMessages"
          field="name"
          :label="$t('Product.index.660348-7')"
          :disabled="fieldDisabled('name')"
          :save="(change) => saveField('name', change)"
          save-feedback
          :i18n-max-length="64"
          :fit-min-size="16"
      /></template>
      <template #identifier><DetailIdentifier :value="product.id || ''" @copy="copyProductId" /></template>
      <template #titleExtra
        ><j-permission-button
          v-if="canAction"
          type="text"
          class="product-summary__status"
          :has-permission="canAction"
          :disabled="busy"
          :pop-confirm="stateConfirm"
          ><StatusTag
            appearance="tag"
            :bordered="false"
            :status="product.state === 1 ? 'success' : 'disabled'"
            :text="stateText" /></j-permission-button
        ><StatusTag
          v-else
          appearance="tag"
          :bordered="false"
          :status="product.state === 1 ? 'success' : 'disabled'"
          :text="stateText"
      /></template>
      <template #meta="{ expanded }">
        <DetailMetaItem kind="category" :show-label="expanded" :label="$t('Product.index.660348-36')"
          ><ProductCategoryField
            :key="product.id"
            :value="
              typeof product.classifiedId === 'string' ? product.classifiedId : product.classifiedId?.[0]
            "
            :text="classification"
            :disabled="!canUpdate || busy"
            :save="(id, text) => saveField('classifiedId', { value: id, classifiedName: text })"
        /></DetailMetaItem>
        <DetailMetaItem
          v-for="field in ['manufacturer','model'] as const"
          :key="field"
          :kind="field === 'manufacturer' ? 'brand' : 'model'"
          :show-label="expanded"
          :label="$t(field === 'manufacturer' ? 'Product.detail.brand' : 'Product.detail.model')"
          ><I18nTextEditable
            :key="`${product.id}:${field}`"
            :value="product[field]"
            :i18n-messages="product.i18nMessages"
            :field="field"
            :label="$t(field === 'manufacturer' ? 'Product.detail.brand' : 'Product.detail.model')"
            :placeholder="$t('Product.directory.notSet')"
            :disabled="fieldDisabled(field)"
            :save="(change) => saveField(field, change)"
            save-feedback
            :i18n-max-length="64"
        /></DetailMetaItem>
        <DetailMetaItem
          v-if="canUpdate && !product.accessId && !product.masterProductId"
          kind="access"
          :show-label="expanded"
          :label="$t('Product.index.660348-4')"
          ><a-select
            class="product-summary__type"
            :value="product.deviceType?.value"
            :options="typeOptions"
            :disabled="busy"
            :loading="busy"
            :bordered="false"
            :aria-label="$t('Product.index.660348-4')"
            @change="saveType"
        /></DetailMetaItem>
        <DetailMetaItem kind="description" :show-label="expanded" :label="$t('Product.directory.description')"
          ><a-popover trigger="click" placement="bottomLeft"
            ><a-button type="text" size="small" :aria-label="$t('Product.directory.description')" :title="getI18nText(product, 'describe')">{{
              expanded ? getI18nText(product, 'describe') || $t('Product.directory.notSet') : $t('Product.directory.description')
            }}</a-button
            ><template #content
              ><div class="product-summary__description">
                <I18nTextEditable
                  :key="product.id"
                  :value="product.describe"
                  :i18n-messages="product.i18nMessages"
                  field="describe"
                  textarea
                  :label="$t('Product.directory.description')"
                  :placeholder="$t('Product.directory.notSet')"
                  :disabled="fieldDisabled('describe')"
                  :save="(change) => saveField('describe', change)"
                  save-feedback
                  :i18n-max-length="200"
                /></div></template></a-popover
        ></DetailMetaItem>
      </template>
      <template #actions>
        <a-button
          v-if="canViewDevices && hasDevices"
          type="text"
          class="product-summary__devices tabular-nums"
          :disabled="busy"
          :aria-label="$t('Product.directory.deviceCount', { count: new Intl.NumberFormat(locale).format(product.count || 0) })"
          @click="emit('view-devices')"
          ><AIcon type="ClusterOutlined" />{{
            $t('Product.directory.deviceCount', {
              count: new Intl.NumberFormat(locale).format(product.count || 0),
            })
          }}</a-button
        >
        <DetailActionMenu
          :items="manageMenuItems"
          :trigger-label="$t('Product.directory.manage')"
          :disabled="busy"
          placement="bottomRight"
          @select="handleManageAction"
        />
      </template>
    </DetailHeader>
  </div>
</template>
<script setup lang="ts">
import { useFileReadImage } from '@jetlinks-web-core/hooks/useFileReadImage'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import useClipboard from 'vue-clipboard3'
import { onlyMessage } from '@jetlinks-web-core/utils'
import { DetailActionMenu, type DetailActionMenuItem } from '@jetlinks-web-core/components'
import type { ProductItem } from '../../typings'
import { getI18nText } from '../../../../../utils/i18n'
import { getIotDeviceTypeIcon } from '../../../../../hooks/useIotDeviceMeta'
import DetailHeader, { DetailIdentifier } from '@jetlinks-web-core/components/DetailHeader'
import DetailMetaItem from '@jetlinks-web-core/components/DetailMetaItem'
import StatusTag from '@jetlinks-web-core/components/StatusTag/index.vue'
import ObjectTypeIcon from '@jetlinks-web-core/components/IconValue/ObjectTypeIcon.vue'
import { I18nTextEditable } from '@jetlinks-web-core/components/I18n'
import ProductCategoryField from './ProductCategoryField.vue'
import type { ProductHeaderChange } from '../productHeader'
export type { ProductHeaderChange } from '../productHeader'
const props = defineProps<{
  product: Partial<ProductItem>
  canUpdate: boolean
  canAction?: boolean
  canDelete?: boolean
  canExport?: boolean
  exportSupported?: boolean
  canViewDevices: boolean
  busy: boolean
  savingField?: string
  saveField: (field: string, change: ProductHeaderChange) => Promise<boolean>
}>()
const emit = defineEmits<{
  (e: 'toggle-state'): void
  (e: 'delete'): void
  (e: 'view-devices'): void
  (e: 'export'): void
}>()
const { t: $t, locale } = useI18n(),
  { toClipboard } = useClipboard()
const name = computed(() => getI18nText(props.product, 'name') || props.product.id || '')
const classification = computed(() => getI18nText(props.product, 'classifiedName'))
const deviceType = computed(() => props.product.deviceType?.text || '')
const typeIcon = computed(() => getIotDeviceTypeIcon(props.product.deviceType?.value))
const hasDevices = computed(() => Number(props.product.count ?? 0) > 0)
const exportEnabled = computed(() => props.exportSupported ?? props.canExport ?? false)
const stateText = computed(() =>
  $t(props.product.state === 1 ? 'Product.directory.enabled' : 'Product.directory.disabled')
)
const stateConfirm = computed(() => ({
  title: $t(props.product.state === 1 ? 'Detail.index.478940-0' : 'Detail.index.478940-1'),
  onConfirm: () => emit('toggle-state'),
}))
const manageMenuItems = computed<DetailActionMenuItem[]>(() => [
  {
    key: 'export',
    label: $t('Product.index.660348-14'),
    icon: 'ExportOutlined',
    permission: 'device/Product:export',
    hidden: !exportEnabled.value,
  },
  {
    key: 'toggle-state',
    label: props.product.state === 1 ? $t('Detail.index.478940-3') : $t('Product.index.660348-16'),
    icon: props.product.state === 1 ? 'StopOutlined' : 'CheckCircleOutlined',
    permission: 'device/Product:action',
    popConfirm: stateConfirm.value,
  },
  {
    key: 'delete',
    label: $t('Product.index.660348-20'),
    icon: 'DeleteOutlined',
    permission: 'device/Product:delete',
    danger: true,
    separated: true,
    disabled: props.product.state !== 0,
    tooltip: props.product.state !== 0 ? $t('Product.index.660348-21') : undefined,
    popConfirm: {
      title: $t('Product.index.660348-22'),
      onConfirm: () => emit('delete'),
    },
  },
])
function handleManageAction(key: string) {
  if (key === 'export') emit('export')
}
const typeOptions = computed(() => [
  { value: 'device', label: $t('Save.index.912481-11') },
  { value: 'childrenDevice', label: $t('Save.index.912481-13') },
  { value: 'gateway', label: $t('Save.index.912481-15') },
])
const fieldDisabled = (field: string) => !props.canUpdate || (props.busy && props.savingField !== field)
const imageOpen = ref(false),
  imageDraft = ref('')
const cropping = ref(false)
// 裁剪弹窗挂在 body 上，点击确定时不能让外层编辑框先关闭。
function changeImageOpen(open: boolean) {
  if (cropping.value) return
  if (open) imageDraft.value = props.product.photoUrl || ''
  imageOpen.value = open
}
async function saveImage() {
  if (await props.saveField('photoUrl', { value: imageDraft.value })) imageOpen.value = false
}
async function saveType(value: unknown) {
  return props.saveField('deviceType', { value })
}
async function copyProductId() {
  if (!props.product.id) return
  await toClipboard(props.product.id)
  onlyMessage($t('IotDeviceDetail.accessDetail.copied'))
}

const photo = useFileReadImage(() => props.product.photoUrl)
</script>
<style scoped src="./productDetailSummary.css"></style>
