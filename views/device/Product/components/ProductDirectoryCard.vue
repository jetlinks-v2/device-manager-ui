<template>
  <CardSummary
    class="product-directory-card"
    :data="{ title: name, subtitle: product.id }"
    :background-opacity="100"
    @click="emit('view', product.id)"
  >
    <template #avatar
      ><a-avatar class="product-directory-card__avatar" shape="square" :src="getFileReadUrl(product.photoUrl)" :size="44" :aria-label="name">
        <template #icon><ObjectTypeIcon type-id="product" /></template>
      </a-avatar></template>
    <template #title
      ><a href="" data-translate :title="name" @click.prevent.stop="emit('view', product.id)"
        ><AutoFitText :text="name" :min-size="14" :max-size="16" :tooltip="false" /></a
      ><RegistryComponent page-code="device/Product" code="name-badges" :record="product"
    /></template>
    <template #status
      ><div @click.stop @keydown.stop>
        <a-dropdown :trigger="['click']" placement="bottomRight"
          ><a-button
            class="product-directory-card__icon-btn"
            type="text"
            size="small"
            :aria-label="t('Product.directory.manageProduct', { name })"
            ><AIcon type="EllipsisOutlined" /></a-button
          ><template #overlay
            ><div class="product-action-menu">
              <j-permission-button
                v-for="action in actions"
                :key="action.key"
                type="text"
                :has-permission="action.permission || `device/Product:${action.key}`"
                :disabled="action.disabled"
                :pop-confirm="action.popConfirm"
                :danger="action.key === 'delete'"
                @click="action.onClick"
                ><template #icon><AIcon :type="action.icon" /></template
                >{{ action.text }}</j-permission-button
              >
            </div></template
          ></a-dropdown
        >
      </div></template
    >
    <template #meta
      ><div class="product-directory-card__body">
        <div class="product-directory-card__context">
          <span :title="product.deviceType?.text"
            ><AIcon :type="getIotDeviceTypeIcon(product.deviceType?.value)" />{{
              product.deviceType?.text
            }}</span
          ><StatusTag
            class="product-directory-card__state"
            appearance="text"
            :status="product.state === 1 ? 'success' : 'disabled'"
            :text="t(product.state === 1 ? 'Product.directory.enabled' : 'Product.directory.disabled')"
          />
        </div>
        <div class="product-directory-card__access">
          <AIcon :type="detailMetaIcons.access" />
          <div>
            <span :title="getI18nText(product, 'accessName') || product.transportProtocol || t('Product.directory.noAccess')">{{
              getI18nText(product, 'accessName') ||
              product.transportProtocol ||
              t('Product.directory.noAccess')
            }}</span
            ><small v-if="protocol" :title="protocol">{{ protocol }}</small>
          </div>
        </div>
        <div class="product-directory-card__attributes">
          <SkeletonText v-if="product.informationLoading" :width="96" :height="14" /><span
            v-else
            :title="brandModel"
            >{{
              product.informationError
                ? t('Product.directory.informationUnavailable')
                : brandModel || t('Product.directory.noBrandModel')
            }}</span
          ><span :title="classification">{{ classification || t('Product.index.660348-42') }}</span>
        </div>
      </div></template
    >
    <template #footer
      ><div class="product-directory-card__footer" @click.stop @keydown.stop>
        <a-button
          v-if="canViewDevices && product.deviceCount > 0"
          type="text"
          class="product-device-count"
          @click="emit('devices', product.id)"
          ><AIcon type="ClusterOutlined" /><strong>{{ number(product.deviceCount) }}</strong
          >{{ ' ' + t('Product.directory.deviceUnit') }}</a-button
        ><span v-else class="product-device-count"
          ><AIcon type="ClusterOutlined" />{{
            product.deviceCount
              ? t('Product.directory.deviceCount', { count: number(product.deviceCount) })
              : t('Product.directory.noDevices')
          }}</span
        ><a-space :size="2"
          ><a-tooltip :title="t('Detail.index.478940-10')"
            ><a-button
              class="product-directory-card__icon-btn"
              type="text"
              size="small"
              :aria-label="t('Detail.index.478940-10')"
              @click="emit('view', product.id, 'Metadata')"
              ><AIcon type="ApartmentOutlined" /></a-button></a-tooltip
          ><a-tooltip :title="t('Detail.index.478940-11')"
            ><a-button
              class="product-directory-card__icon-btn"
              type="text"
              size="small"
              :aria-label="t('Detail.index.478940-11')"
              @click="emit('view', product.id, 'Device')"
              ><AIcon :type="detailMetaIcons.access" /></a-button></a-tooltip
        ></a-space></div
    ></template>
  </CardSummary>
</template>
<script setup lang="ts">
import { getFileReadUrl } from '@jetlinks-web-core/services/file-address'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import AutoFitText from '@jetlinks-web-core/components/AutoFitText/index.vue'
import SkeletonText from '@jetlinks-web-core/components/SkeletonText/index.vue'
import CardSummary from '@jetlinks-web-core/components/CardBox/CardSummary.vue'
import ObjectTypeIcon from '@jetlinks-web-core/components/IconValue/ObjectTypeIcon.vue'
import { detailMetaIcons } from '@jetlinks-web-core/components/DetailMetaItem'
import StatusTag from '@jetlinks-web-core/components/StatusTag/index.vue'
import { getIotDeviceTypeIcon } from '../../../../hooks/useIotDeviceMeta'
import { getI18nText } from '../../../../utils/i18n'
import type { ProductListAction } from '../services/productListRequest'
import type { ProductDirectoryItem } from '../hooks/useProductDirectory'
const props = defineProps<{ product: ProductDirectoryItem; actions: ProductListAction[]; canViewDevices: boolean }>()
const emit = defineEmits<{ (e: 'view', id: string, tab?: string): void; (e: 'devices', id: string): void }>()
const { t, locale } = useI18n()
const name = computed(() => getI18nText(props.product, 'name') || props.product.id)
const protocol = computed(() => getI18nText(props.product, 'protocolName'))
const classification = computed(() => getI18nText(props.product, 'classifiedName'))
const brandModel = computed(() =>
  [getI18nText(props.product, 'manufacturer'), getI18nText(props.product, 'model')]
    .filter(Boolean)
    .join(' / ')
)
const number = (value: number) => new Intl.NumberFormat(locale.value).format(value)
</script>
<style scoped src="./ProductDirectoryCard.css"></style>
