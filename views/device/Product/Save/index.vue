<!-- 新增、编辑产品 -->
<template>
    <a-modal
        :maskClosable="false"
        centered
        destroy-on-close
        v-model:open="visible"
        wrap-class-name="product-save-modal"
        @ok="submitData"
        @cancel="close"
        :okText="$t('Save.index.912481-0')"
        :cancelText="$t('Save.index.912481-1')"
        width="min(960px, calc(100vw - 48px))"
        :confirmLoading="loading || draftLoading"
        :ok-button-props="{ disabled: !canSave || draftLoading || !detailReady }"
    >
        <template #title>
            <header class="product-save__title">
                <span class="product-save__title-icon">
                    <AIcon :type="props.isAdd === 2 ? 'EditOutlined' : 'PlusOutlined'" aria-hidden="true" />
                </span>
                <h3>{{ props.title }}</h3>
            </header>
        </template>
        <div class="product-save">
            <a-alert v-if="loadError" type="error" show-icon :message="$t('Product.directory.loadFailed')"><template #action><a-button size="small" :disabled="loading || draftLoading" @click="retry">{{ $t('Product.directory.retry') }}</a-button></template></a-alert>
            <a-form
                class="product-save__form"
                :disabled="draftLoading || !detailReady"
                layout="vertical"
                :model="form"
                :rules="rules"
                ref="formRef"
            >
                <section class="product-save__identity">
                    <div class="product-save__identity-grid">
                        <div class="product-save__photo">
                            <a-form-item class="product-save__photo-item" name="photoUrl">
                                <pro-upload
                                    v-model="form.photoUrl"
                                    :accept="
                                        imageTypes && imageTypes.length
                                            ? imageTypes.toString()
                                            : ''
                                    "
                                />
                            </a-form-item>
                        </div>
                        <div class="product-save__identity-fields">
                            <a-form-item :label="$t('Save.index.912481-4')" name="name">
                                <I18nTextField
                                    v-model:value="form.name"
                                    v-model:i18nMessages="form.i18nMessages"
                                    field="name"
                                    :label="$t('Save.index.912481-4')"
                                    :i18n-max-length="64"
                                    :placeholder="$t('Save.index.912481-5')"
                                />
                            </a-form-item>
                            <a-form-item :label="$t('Save.index.912481-6')" name="classifiedId">
                                <a-tree-select
                                    showSearch
                                    v-model:value="form.classifiedId"
                                    :placeholder="$t('Save.index.912481-7')"
                                    :tree-data="treeList"
                                    @change="valueChange"
                                    allow-clear
                                    :fieldNames="{
                                        label: 'name',
                                        value: 'id',
                                        children: 'children',
                                    }"
                                    :filterTreeNode="
                                        (v, option) => filterSelectNode(v, option, 'name')
                                    "
                                >
                                    <template> </template>
                                </a-tree-select>
                            </a-form-item>
                        </div>
                    </div>
                </section>

                <section class="product-save__fields">
                    <RegistryComponent
                        page-code="device/Product"
                        code="productSave"
                        v-model:value="form.type"
                        :isAdd="props.isAdd"
                        :defaultProductName="productName"
                        @change="typeChange"
                        @submit="chooseCloudProduct"
                    />
                    <a-form-item class="product-save__field product-save__field--full product-save__device-type" :label="$t('Save.index.912481-8')" name="deviceType">
                        <j-card-select
                            v-model:value="form.deviceType"
                            :column="3"
                            :options="deviceList"
                            :disabled="hasAccessConfiguration || form.type === 'template'"
                            @change="changeDeviceType"
                        >
                            <template #itemRender="{node}">
                                <div class="select-item">
                                    <div>
                                        <span>{{ node.label }}</span>
                                        <DocumentHelp code="device/Product" :help-key="`deviceType.${node.value}`" />
                                    </div>
                                    <img :src="getFileReadUrl(node.iconUrl)" alt="">
                                </div>
                            </template>
                        </j-card-select>
                    </a-form-item>
                    <a-form-item class="product-save__field" :label="$t('Save.index.912481-24')" name="manufacturer">
                        <I18nTextField
                            v-model:value="form.manufacturer"
                            v-model:i18nMessages="form.i18nMessages"
                            field="manufacturer"
                            :label="$t('Save.index.912481-24')"
                            :i18n-max-length="64"
                            :placeholder="$t('Save.index.912481-25')"
                        />
                    </a-form-item>
                    <a-form-item class="product-save__field" :label="$t('Save.index.912481-26')" name="model">
                        <I18nTextField
                            v-model:value="form.model"
                            v-model:i18nMessages="form.i18nMessages"
                            field="model"
                            :label="$t('Save.index.912481-26')"
                            :i18n-max-length="64"
                            :placeholder="$t('Save.index.912481-27')"
                        />
                    </a-form-item>
                    <a-form-item class="product-save__field product-save__field--full product-save__description" :label="$t('Save.index.912481-9')" name="describe">
                        <I18nTextField
                            :maxlength="200"
                            showCount
                            :auto-size="{ minRows: 4, maxRows: 5 }"
                            v-model:value="form.describe"
                            v-model:i18nMessages="form.i18nMessages"
                            field="describe"
                            :label="$t('Save.index.912481-9')"
                            :placeholder="$t('Save.index.912481-10')"
                            textarea
                        />
                    </a-form-item>
                </section>
            </a-form>
        </div>
    </a-modal>
    <DialogTips
        v-model:open="createdGuideOpen"
        :product-id="createdGuideState?.id"
        :product-name="createdGuideState?.name"
        :access-provider="createdGuideState?.accessProvider"
        :access-configured="createdGuideState?.accessConfigured"
        :metadata-saved="createdGuideState?.metadataSaved"
        :product-enabled="createdGuideState?.enabled"
        :enabling-product="enablingCreatedProduct"
        :show-batch-import="!isProject"
        @configure-access="configureCreatedProductAccess"
        @configure-metadata="configureCreatedProductMetadata"
        @enable-product="handleEnableCreatedProduct"
        @add-device="addCreatedProductDevice"
        @batch-import="importCreatedProductDevices"
        @skip="skipCreatedProductGuide"
        @defer="closeCreatedProductGuide"
    />
</template>

<script setup lang="ts">
import { getFileReadUrl } from '@jetlinks-web-core/services/file-address'
import DialogTips from '../DialogTips/index.vue'
import { I18nTextField } from '@jetlinks-web-core/components'
import DocumentHelp from '@jetlinks-web-core/components/DocumentHelp'
import { filterSelectNode } from '@jetlinks-web-core/utils'
import { useProductSave } from './useProductSave'
const props = withDefaults(defineProps<{ title?: string; isAdd?: number }>(), { title: '', isAdd: 0 })
const emit = defineEmits<{ success: [] }>()
const {
  $t, canSave, hasAccessConfiguration, loading, treeList, visible, formRef, form, productName, imageTypes, deviceList, rules,
  valueChange, typeChange, chooseCloudProduct, show, close, submitData, changeDeviceType, loadError, detailReady, draftLoading, retry,
  createdGuideOpen, createdGuideState, enablingCreatedProduct, resumeCreatedProductGuide,
  resumePendingCreatedProductGuide, closeCreatedProductGuide, skipCreatedProductGuide,
  configureCreatedProductAccess, configureCreatedProductMetadata, handleEnableCreatedProduct,
  addCreatedProductDevice, importCreatedProductDevices, isProject,
} = useProductSave(props, () => emit('success'))
defineExpose({ show, resumeGuide: resumeCreatedProductGuide, resumePendingGuide: resumePendingCreatedProductGuide })
</script>
<style scoped lang="less" src="./productSave.less"></style>
