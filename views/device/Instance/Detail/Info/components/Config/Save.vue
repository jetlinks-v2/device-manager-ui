<template>
    <a-drawer placement="right" :closable="false" :open="true">
        <template #title>
            <div
                style="
                    display: flex;
                    justify-content: space-between;
                    align-items: center;
                "
            >
                <span
                    ><AIcon
                        type="CloseOutlined"
                        style="margin-right: 5px"
                        @click="onClose"
                    />{{ $t('Config.Save.696838-0') }}</span
                >
                <a-button type="primary" :loading="saving" @click="saveBtn">{{ $t('Config.Save.696838-1') }}</a-button>
            </div>
        </template>
        <a-alert v-if="failed" type="error" show-icon :message="$t('Product.directory.loadFailed')" />
        <a-form layout="vertical" ref="formRef" :model="modelRef">
            <a-collapse v-if="access.provider === 'composite-device-gateway'" v-model:activeKey="activeKey">
                <a-collapse-panel v-for="gateway in gatewaysDetail" :key="gateway.id">
                  <template #header>
                    <j-ellipsis>{{ gateway.name }}</j-ellipsis>
                  </template>
                    <template v-if="gateway.transportDetail?.allConfig?.length" v-for="(item, index) in gateway.transportDetail.allConfig || []" :key="index">
                        <a-form-item
                            v-for="i in item.properties"
                            :name="i.property"
                            :key="i.property"
                            :required="!!i.type.expands?.required"
                            :rules="getRules(i)"
                        >
                            <template #label>
                                <span style="margin-right: 5px">{{ i.name }}</span>
                                <a-tooltip v-if="i.description" :title="i.description"
                                    ><AIcon type="QuestionCircleOutlined"
                                /></a-tooltip>
                            </template>
                            <j-value-item
                                v-model:modelValue="modelRef[i.property]"
                                :itemType="i.type.type"
                                :options="getOptions(i)"
                                :extraProps="i.type.expands || {}"
                            />
                        </a-form-item>
                    </template>
                    <j-empty v-else :description="$t('Config.index.926765-11')"></j-empty>
                </a-collapse-panel>
            </a-collapse>
            <template v-else v-for="(item, index) in config || []" :key="index">
                <a-form-item
                    v-for="i in item.properties"
                    :name="i.property"
                    :key="i.property"
                    :required="!!i.type.expands?.required"
                    :rules="getRules(i)"
                >
                    <template #label>
                        <span style="margin-right: 5px">{{ i.name }}</span>
                        <a-tooltip v-if="i.description" :title="i.description"
                            ><AIcon type="QuestionCircleOutlined"
                        /></a-tooltip>
                    </template>
                    <j-value-item
                        v-model:modelValue="modelRef[i.property]"
                        :itemType="i.type.type"
                        :options="getOptions(i)"
                    />
                </a-form-item>
            </template>
        </a-form>
    </a-drawer>
</template>

<script setup lang="ts">

import { useDeviceConfigurationEditor, DeviceConfigurationEditorProps, type DeviceConfigurationEditorEvents } from './useDeviceConfigurationEditor'
const props = defineProps(DeviceConfigurationEditorProps)
const emit = defineEmits(['close', 'save'])
const { saving, failed, $t, formRef, modelRef, activeKey, getOptions, getRules, onClose, saveBtn } = useDeviceConfigurationEditor(props, emit)

</script>
