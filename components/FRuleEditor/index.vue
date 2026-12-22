<template>
    <a-modal
        :zIndex="1072"
        :mask-closable="false"
        open
        width="1300px"
        :title="$t('FRuleEditor.index.911643-0')"
        centered
        :destroyOnClose="true"
        :dialogStyle="{
          zIndex: 1072
        }"
        :getContainer="modalContainer"
        @cancel="handleCancel"
    >
        <div class="header" v-if="virtualRule?.windowType && virtualRule?.windowType !== 'undefined'">
            <div class="header-item">
                {{
                    virtualRule?.windowType === 'time' ? $t('FRuleEditor.index.911643-1') : $t('FRuleEditor.index.911643-2')
                }}
            </div>
            <div class="header-item">
                <div>{{ $t('FRuleEditor.index.911643-3') }} <span>{{ aggType || '--' }}</span></div>
                <div>{{ $t('FRuleEditor.index.911643-4') }}({{ $t('FRuleEditor.index.911643-5') }})：<span>{{ virtualRule?.window?.span || '--' }}</span></div>
                <div>{{ $t('FRuleEditor.index.911643-6') }}({{ $t('FRuleEditor.index.911643-5') }}): <span>{{ virtualRule?.window?.every || '--' }}</span></div>
            </div>
        </div>
        <div class="box">
            <div class="left">
                <div>
                  <Editor
                    ref="editor"
                    mode="advance"
                    key="advance"
                    v-model:value="_value"
                    :tips="tips"
                  />
                </div>
                <div style="margin-top: 10px;">
                  <Debug
                    :virtualRule="{
                        ...virtualRule,
                        script: _value,
                    }"
                    :propertiesOptions="propertiesOptions"
                    :id="id"
                  />
                </div>
            </div>
            <div class="right">
              <Operator :id="id" :propertiesOptions="propertiesOptions" @add-operator-value="addOperatorValue" />
            </div>
        </div>
        <template #footer>
            <a-space>
                <a-button @click="handleCancel">{{ $t('FRuleEditor.index.911643-7') }}</a-button>
                <a-button @click="handleOk" type="primary">{{ $t('FRuleEditor.index.911643-8') }}</a-button>
            </a-space>
        </template>
    </a-modal>
</template>
<script setup lang="ts">
import Editor from './Editor/index.vue'
import Debug from './Debug/index.vue'
import Operator from './Operator/index.vue'
import { useRuleEditorSession, type RuleEditorProps } from './useRuleEditorSession'
defineOptions({ name: 'FRuleEditor' })
const props = defineProps<RuleEditorProps>()
const emit = defineEmits<{ save: [value: string | undefined]; close: [] }>()
const { modalContainer, $t, _value, tableWrapperRef, tips, aggType, editor, handleCancel, handleOk,
  addOperatorValue } = useRuleEditorSession(props, emit)
</script>
<style lang="less" scoped>
.header {
    margin-bottom: 20px;
    .header-item {
        display: flex;
        gap: 24px;

        div span {
            color: rgba(0, 0, 0, 0.8);
        }
    }
}
.box {
    display: flex;
    justify-content: flex-start;
    width: 100%;

    .left {
        width: 75%;
    }

    .right {
        flex: 1 1 0;
        margin-left: 10px;
        padding-left: 10px;
        border-left: 1px solid lightgray;
    }
}
</style>
