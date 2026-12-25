<template>
  <DefineSectionTitle v-slot="{ title, icon }"><h3 class="product-device-access__section-title"><AIcon :type="icon" aria-hidden="true" />{{ title }}</h3></DefineSectionTitle>
  <a-alert v-if="accessError" type="error" :message="$t('GatewayEditor.loadFailed')" show-icon>
    <template #action><a-button size="small" @click="getData">{{ $t('GatewayEditor.retry') }}</a-button></template>
  </a-alert>
  <a-skeleton v-if="accessLoading && !access.id" active :paragraph="{ rows: 5 }" class="product-device-access__loading" />
  <div v-else-if="!access.id && !accessError" class="product-device-access__empty">
    <j-empty><template #description>
      <span v-if="!isProject">{{ $t('DeviceAccess.index.594346-0') }}<j-permission-button type="link" has-permission="device/Product:update" @click="showModal">{{ $t('DeviceAccess.index.594346-1') }}</j-permission-button>{{ $t('DeviceAccess.index.594346-2') }}</span>
      <span v-else>{{ $t('DeviceAccess.index.594346-3') }}</span>
    </template></j-empty>
  </div>
  <div v-else-if="access.id" class="product-device-access">
    <header class="product-device-access__summary">
      <div class="product-device-access__summary-main">
        <AccessMethodSummary prominent :summary="{ name: getI18nText(access, 'name'), description: getI18nText(access, 'description') || dataSource.find(item => item?.id === access?.provider)?.description }" />
        <p v-if="tooltip" class="product-device-access__constraint"><AIcon type="LockOutlined" />{{ tooltip }}</p>
      </div>
      <div class="product-device-access__summary-actions">
        <j-permission-button v-if="!isProject" type="text" size="small" has-permission="device/Product:update"
          :tooltip="{ title: tooltip }" :disabled="checkDisabled" @click="showDevice"><AIcon type="SwapOutlined" />{{ $t('DeviceAccess.index.594346-5') }}</j-permission-button>
        <a-button type="text" size="small" :aria-expanded="!panel.collapsed.value" :aria-controls="helpId"
          @click="panel.toggle"><AIcon type="InfoCircleOutlined" />{{ $t('Product.access.explanation') }}</a-button>
      </div>
    </header>
    <div ref="body" class="product-device-access__body" :class="{ 'product-device-access__body--with-help': !compact && !panel.collapsed.value }">
      <main class="product-device-access__configuration" :aria-label="$t('Detail.index.478940-11')">
        <a-skeleton v-if="accessLoading" active :paragraph="{ rows: 5 }" />
        <template v-else>
          <section class="product-device-access__section">
            <header class="product-device-access__section-heading"><SectionTitle :title="$t('Product.access.connection')" icon="ApiOutlined" /><a-button type="text" size="small" :aria-label="$t('Product.access.explainConnection')" @click="openHelp('connection')"><AIcon type="InfoCircleOutlined" /></a-button></header>
            <template v-if="access.provider === 'composite-device-gateway'">
              <a-collapse v-model:activeKey="activeKey" ghost>
                <a-collapse-panel v-for="item in access.configuration?.gateways || []" :key="item.id">
                  <template #header><AccessMethodSummary :summary="{ name: getI18nText(item, 'name'), protocol: getI18nText(item.protocolDetail, 'name') }" /></template>
                  <AccessConnectionInfo :connection="connection(item)" />
                </a-collapse-panel>
              </a-collapse>
            </template>
            <AccessConnectionInfo v-else :connection="connection(access)" :has-document="!!protocolDocument" @document="protocolOpen = true" />
          </section>
          <section class="product-device-access__section">
            <header class="product-device-access__section-heading">
              <SectionTitle :title="$t('Product.access.parameters')" icon="ControlOutlined" />
              <a-button type="text" size="small" :aria-label="$t('Product.access.explainParameters')" @click="openHelp('parameters')"><AIcon type="InfoCircleOutlined" /></a-button>
              <j-permission-button v-if="!isProject && hasParameters && !parametersEditing" type="text" size="small" class="product-device-access__edit" has-permission="device/Product:update" :disabled="editingDisabled" @click="editParameters"><AIcon type="EditOutlined" />{{ $t('Product.access.editParameters') }}</j-permission-button>
            </header>
            <a-form v-if="productTypes.length" ref="pluginFormRef" :model="productData" layout="vertical">
              <a-form-item name="id" :label="$t('DeviceAccess.index.594346-9')" :rules="[{ required: true, message: $t('DeviceAccess.index.594346-10') }]">
                <span v-if="!canEdit">{{ productTypes.find(item => item.value === productData.id)?.label || productData.id || $t('Product.directory.notSet') }}</span>
                <a-select v-else v-model:value="productData.id" :disabled="editingDisabled" :options="productTypes" @focus="beginParameters" @change="productTypeChange" :placeholder="$t('DeviceAccess.index.594346-10')" />
              </a-form-item>
            </a-form>
            <template v-if="access.provider === 'composite-device-gateway'">
              <section v-for="item in access.configuration?.gateways || []" :key="item.id" class="product-device-access__channel">
                <h4 v-if="hasConfiguration(item.transportDetail?.allConfig)">{{ getI18nText(item, 'name') }}</h4>
                <ProductAccessFields ref="formRef" :groups="item.transportDetail?.allConfig || []" :model-value="formData.data" @change="updateParameters" @edit="beginParameters" :readonly="!canEdit" :disabled="editingDisabled" />
              </section>
            </template>
            <ProductAccessFields v-else ref="formRef" :groups="metadata" :model-value="formData.data" @change="updateParameters" @edit="beginParameters" :readonly="!canEdit" :disabled="editingDisabled" />
            <p v-if="!hasParameters" class="product-device-access__help product-device-access__no-parameters"><AIcon type="CheckCircleOutlined" aria-hidden="true" />{{ $t('Product.access.noParameters') }}</p>
            <p class="product-device-access__help product-device-access__authentication"><AIcon type="KeyOutlined" aria-hidden="true" />{{ $t('Product.access.authenticationHint') }}
              <a-button v-if="canViewDevices" type="text" size="small" @click="$emit('view-devices')">{{ $t('Product.access.viewDeviceAccess') }}</a-button>
            </p>
            <footer v-if="!isProject && (parametersEditing || parametersDirty)" class="product-device-access__actions">
              <j-permission-button type="primary" size="small" has-permission="device/Product:update" :loading="submitLoading" :disabled="editingDisabled || accessError" @click="submitDevice">{{ $t('Product.access.saveParameters') }}</j-permission-button>
              <a-button type="text" size="small" :disabled="editingDisabled" @click="cancelParameters">{{ $t('Product.directory.cancel') }}</a-button>
              <span class="product-device-access__help">{{ $t('Product.access.parameterSaveHint') }}</span>
            </footer>
          </section>
          <section class="product-device-access__section">
            <header class="product-device-access__section-heading"><SectionTitle :title="$t('Product.access.storage')" icon="DatabaseOutlined" /><a-button type="text" size="small" :aria-label="$t('Product.access.explainStorage')" @click="openHelp('storage')"><AIcon type="InfoCircleOutlined" /></a-button><span class="product-device-access__feedback"><SaveFeedback :state="storage.feedback.value" /></span></header>
            <a-skeleton v-if="storage.loading.value" active :paragraph="{ rows: 1 }" :title="false" />
            <template v-else>
              <a-alert v-if="storage.failed.value" type="error" :message="$t('Product.access.policiesFailed')" show-icon><template #action><a-button size="small" @click="storage.reload">{{ $t('GatewayEditor.retry') }}</a-button></template></a-alert>
              <InlineEditForm :groups="storage.groups.value" :messages="messages" :submit="storage.save" @change="storage.change" @cancel="storage.resetFeedback">
                <template #display="{ field }"><span class="product-device-access__policy-value"><AIcon :type="storage.presentation.value.icon" aria-hidden="true" />{{ field.displayValue }}</span></template>
                <template #editor="{ value, update, commit, cancel, disabled, loading, inputId, labelId, describedBy, error }">
                    <div class="product-device-access__policy-editor">
                      <a-select class="product-device-access__policy-select" :id="inputId" :value="typeof value === 'string' ? value : undefined" :placeholder="$t('Product.access.defaultPolicy')" :options="storage.options.value.map(item => ({ value: item.id, label: item.name }))" :disabled="disabled" :loading="loading" :aria-labelledby="labelId" :aria-describedby="describedBy" :status="error ? 'error' : undefined" default-open @change="update" />
                      <a-space><a-button size="small" :disabled="disabled" @click="cancel">{{ $t('Product.directory.cancel') }}</a-button><a-button type="primary" size="small" :disabled="disabled || value === storage.saved.value" :loading="loading" @click="commit">{{ $t('Product.access.confirmChange') }}</a-button></a-space>
                      <a-alert v-if="value !== storage.saved.value" class="product-device-access__policy-warning" type="warning" show-icon :message="$t('DeviceAccess.index.594346-15')" />
                    </div>
                </template>
              </InlineEditForm>
            </template>
          </section>
        </template>
      </main>
      <div v-show="!compact && !panel.collapsed.value" ref="inlineHelp" class="product-device-access__help-target" />
      <a-drawer :open="compact && panel.overlayOpen.value" placement="right" :width="drawerWidth" :get-container="false"
        :root-style="{ position: 'absolute' }" :body-style="{ padding: 0 }" :closable="false" force-render :destroy-on-close="false" @close="closeHelp"><div ref="drawerHelp" /></a-drawer>
      <Teleport v-if="helpTarget" :to="helpTarget"><div :id="helpId"><ProductAccessHelp :content="help" :has-document="!!protocolDocument" @close="closeHelp" @document="protocolOpen = true" /></div></Teleport>
    </div>
  </div>
  <JlDrawerShell v-model:open="protocolOpen" :title="protocolName || $t('IotDeviceAccess.protocol.tab')" :width="720" icon="FileTextOutlined">
    <IotDeviceAccessGuideAside embedded :show-access-guide="false" :protocol-document="protocolDocument" />
  </JlDrawerShell>
  <AccessModal v-if="!isProject && visible" :product-id="productStore.current.id" :deviceType="productStore.current.deviceType?.value" :accessId="accessId" :providersList="dataSource" @cancel="visible = false" @submit="checkAccess" />
  <MetaDataModal v-if="!isProject && metadataVisible && metadataModalCacheData" :data="metadataModalCacheData" @cancel="metadataVisible = false; metadataModalCacheData = undefined" @submit="MetaDataModalSubmit" />
</template>
<script lang="ts" setup>
import { inject, onScopeDispose } from 'vue'
import { createReusableTemplate } from '@vueuse/core'
import AccessModal from './accessModal.vue'
import MetaDataModal from './metadataModal.vue'
import ProductAccessFields from './ProductAccessFields.vue'
import ProductAccessHelp from './ProductAccessHelp.vue'
import AccessMethodSummary from '../../../components/AccessMethodSummary.vue'
import AccessConnectionInfo from '../../../components/AccessConnectionInfo.vue'
import IotDeviceAccessGuideAside from '@device-manager-ui/views/device/list/components/device-detail/IotDeviceAccessGuideAside.vue'
import { InlineEditForm } from '@jetlinks-web-core/components/InlineEditForm'
import SaveFeedback from '@jetlinks-web-core/components/Editable/SaveFeedback.vue'
import JlDrawerShell from '@jetlinks-web-core/components/JlDrawerShell/index.vue'
import { getI18nText } from '../../../../../utils/i18n'
import { productAccessSelectorRegisterKey } from '../hooks/useProductDetailOnboarding'
import { useProductDeviceAccess } from './hooks/useProductDeviceAccess'
import { useProductAccessOverview } from './hooks/useProductAccessOverview'
defineOptions({ name: 'AccessConfig' })
defineEmits<{ (event: 'view-devices'): void }>()
const hasConfiguration = (groups?: Array<{ properties?: unknown[] }>) => groups?.some(group => group.properties?.length)
const [DefineSectionTitle, SectionTitle] = createReusableTemplate<{ title: string; icon: string }>()
const state = useProductDeviceAccess()
const { productStore, formRef, visible, access, accessId, metadata, dataSource, protocolDocument, storage, activeKey, form, formData, productTypes, productData, pluginFormRef, parametersDirty, parametersEditing, beginParameters, cancelParameters, editParameters, updateParameters, metadataVisible, metadataModalCacheData, submitLoading, accessLoading, accessError, getData, showModal, showDevice, checkAccess, productTypeChange, submitDevice, MetaDataModalSubmit, tooltip, checkDisabled } = state
const { body, inlineHelp, drawerHelp, helpId, compact, helpTarget, drawerWidth, panel, help, protocolOpen, isProject, canEdit, editingDisabled, hasParameters, protocolName, messages, connection, openHelp, closeHelp, canViewDevices } = useProductAccessOverview(state)
const openAccessSelector = () => { if (!isProject) showDevice() }
const registerAccessSelector = inject(productAccessSelectorRegisterKey, undefined)
if (registerAccessSelector) {
  const unregister = registerAccessSelector(openAccessSelector)
  onScopeDispose(unregister)
}
defineExpose({ openAccessSelector })
</script>
<style lang="less" scoped src="./index.less"></style>
