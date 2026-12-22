<template>
    <a-modal
        :maskClosable="false"
        width="600px"
        :open="true"
        :title="type === 'add' ? $t('IotCard.Save.570033-0') : $t('IotCard.Save.570033-1')"
        :okText="$t('IotCard.Save.570033-2')"
        :cancelText="$t('IotCard.Save.570033-3')"
        @ok="handleOk"
        @cancel="handleCancel"
        :confirmLoading="btnLoading"
    >
        <a-alert v-if="failed" type="error" show-icon :message="$t('Save.index.912481-23')"><template #action><a-button size="small" @click="loadPlatforms">{{ $t('Product.directory.retry') }}</a-button></template></a-alert>
        <div style="margin-top: 10px">
            <a-form
                :layout="'vertical'"
                ref="formRef"
                :rules="rules"
                :model="modelRef"
            >
                <a-form-item :label="$t('IotCard.Save.570033-4')" name="id">
                    <a-input
                        v-model:value="modelRef.id"
                        :placeholder="$t('IotCard.Save.570033-5')"
                        :disabled="type === 'edit'"
                    ></a-input>
                </a-form-item>
                <a-form-item name="iccId">
                    <template #label>
                        <span>
                            ICCID
                            <a-tooltip :title="$t('IotCard.Save.570033-6')">
                                <AIcon
                                    type="QuestionCircleOutlined"
                                    style="margin-left: 2px"
                                />
                            </a-tooltip>
                        </span>
                    </template>
                    <a-input
                        v-model:value="modelRef.iccId"
                        :placeholder="$t('IotCard.Save.570033-7')"
                        :disabled="type === 'edit'"
                    />
                </a-form-item>
                <a-form-item :label="$t('IotCard.Save.570033-8')" name="operatorName">
                  <a-select
                    allowClear
                    showSearch
                    :filter-option="filterOption"
                    :disabled="type === 'edit'"
                    :options="OperatorList"
                    v-model:value="modelRef.operatorName"
                    :placeholder="$t('IotCard.Save.570033-9')"
                    @select='() => {
                      modelRef.platformConfigId = undefined
                    }'
                  >
                  </a-select>
                </a-form-item>
                <a-form-item :label="$t('IotCard.Save.570033-10')" name="platformConfigId">
                    <a-select
                        showSearch
                        :filter-option="filterOption"
                        :disabled="type === 'edit'"
                        allowClear
                        :options="platformConfigList"
                        v-model:value="modelRef.platformConfigId"
                        :placeholder="$t('IotCard.Save.570033-11')"
                    >
                </a-select>
                </a-form-item>


<!--                <a-form-item :label="$t('IotCard.Save.570033-12')" name="cardType">-->
<!--                    <a-select-->
<!--                        allowClear-->
<!--                        showSearch-->
<!--                        :disabled="type === 'edit'"-->
<!--                        :filter-option="filterOption"-->
<!--                        :options="TypeList"-->
<!--                        v-model:value="modelRef.cardType"-->
<!--                        :placeholder="$t('IotCard.Save.570033-13')"-->
<!--                    >-->
<!--                    </a-select>-->
<!--                </a-form-item>-->
                <a-form-item :label="$t('IotCard.Save.570033-14')" name="describe">
                    <a-textarea
                        v-model:value="modelRef.describe"
                        :placeholder="$t('IotCard.Save.570033-15')"
                        showCount
                        :maxlength="200"
                    />
                </a-form-item>
            </a-form>
        </div>
    </a-modal>
</template>

<script setup lang="ts">

import { useIotCardEditor, IotCardEditorProps, type IotCardEditorEvents } from './useIotCardEditor'
const props = defineProps(IotCardEditorProps)
const emit = defineEmits(['change'])
const { failed, platformsLoading, loadPlatforms, OperatorList, TypeList, $t, btnLoading, formRef, modelRef, rules, filterOption, platformConfigList, handleCancel, handleOk } = useIotCardEditor(props, emit)

</script>
