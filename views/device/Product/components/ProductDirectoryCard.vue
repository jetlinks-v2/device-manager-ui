<template>
  <CardSummary
    class="product-directory-card"
    :data="{ title: name, subtitle: product.id }"
    :background-opacity="100"
    @click="emit('view', product.id)"
  >
    <template #avatar
      ><a-avatar class="product-directory-card__avatar" shape="square" :src="product.photoUrl" :size="44" :aria-label="name">
        <template #icon><ObjectTypeIcon type-id="product" /></template>
      </a-avatar></template>
    <template #title
      ><a href="" :title="name" @click.prevent.stop="emit('view', product.id)"
        ><AutoFitText :text="name" :min-size="14" :max-size="16" :tooltip="false" /></a
      ><RegistryComponent page-code="device/Product" code="name-badges" :record="product"
    /></template>
    <template #status
      ><div @click.stop @keydown.stop>
        <a-dropdown :trigger="['click']" placement="bottomRight"
          ><a-button type="text" size="small" :aria-label="t('Product.directory.manageProduct', { name })"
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
              type="text"
              size="small"
              :aria-label="t('Detail.index.478940-10')"
              @click="emit('view', product.id, 'Metadata')"
              ><AIcon type="ApartmentOutlined" /></a-button></a-tooltip
          ><a-tooltip :title="t('Detail.index.478940-11')"
            ><a-button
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
import type { ProductDirectoryItem } from '../hooks/useProductDirectory'
const props = defineProps<{ product: ProductDirectoryItem; actions: any[]; canViewDevices: boolean }>()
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
<style scoped>
.product-directory-card {
  --card-shell-shadow: none;
  --panel-radius: var(--r-3);
  --card-summary-footer-padding: 8px 16px;
  --bg: var(--line);
  border-color: var(--line);
  background: var(--bg-solid);
  border-radius: var(--r-3);
}
.product-directory-card:hover {
  border-color: var(--jet-theme-primary-color-hover, var(--line));
}
.product-directory-card__avatar {
  background: var(--jet-theme-primary-soft);
  color: var(--jet-theme-primary);
  border-radius: var(--r-3);
}
.product-directory-card a {
  color: var(--ink-1);
  text-decoration: none;
  overflow: hidden;
  width: 100%;
  min-width: 0;
  white-space: nowrap;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
}
.product-directory-card__body {
  width: 100%;
  min-width: 0;
}
.product-directory-card__context,
.product-directory-card__attributes,
.product-directory-card__footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  min-width: 0;
}
.product-directory-card__context {
  font-size: var(--fs-12);
  color: var(--ink-2);
}
.product-directory-card__state {
  min-height: 20px;
  font-size: var(--fs-12);
}
.product-directory-card__context > span:first-child {
  display: flex;
  align-items: center;
  gap: var(--space-2);
}
.product-directory-card__access {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  margin-block: var(--space-2);
  min-height: 20px;
  color: var(--ink-2);
  font-size: var(--fs-13);
  line-height: 20px;
}
.product-directory-card__access > .anticon {
  flex: none;
}
.product-directory-card__access > div {
  display: flex;
  align-items: baseline;
  flex: 1;
  min-width: 0;
  gap: var(--space-2);
}
.product-directory-card__access > div > span,
.product-directory-card__access small {
  min-width: 0;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}
.product-directory-card__access > div > span {
  flex: 0 1 auto;
}
.product-directory-card__access small {
  flex: 0 1 auto;
  max-width: 48%;
}
.product-directory-card__access small,
.product-directory-card__attributes {
  font-size: var(--fs-12);
  color: var(--ink-3);
}
.product-directory-card__attributes > span {
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}
.product-directory-card__attributes > span:first-child {
  max-width: 65%;
}
.product-directory-card__attributes > span:last-child {
  max-width: 40%;
}
.product-directory-card__attributes .ant-skeleton {
  max-width: 60%;
}
.product-directory-card__footer {
  width: 100%;
}
.product-device-count {
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
  height: auto;
  padding: 0;
  font-size: var(--fs-12);
  color: var(--ink-2);
}
.product-device-count strong {
  font-size: var(--fs-16);
  color: var(--ink-1);
  font-variant-numeric: tabular-nums;
  font-weight: 500;
}
.product-action-menu {
  display: flex;
  flex-direction: column;
  padding: var(--space-1);
  border-radius: var(--r-2);
  background: var(--bg-elev);
  box-shadow: var(--shadow-2);
}
.product-action-menu .ant-btn {
  text-align: start;
}
</style>
