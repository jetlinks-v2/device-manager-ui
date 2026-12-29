<template>
    <a-alert v-if="error" :message="error" type="error" show-icon />
    <div class="editor-box">
        <div class="top">
            <div class="left">
                <span
                    v-for="item in symbolList.filter((_symbol, i) => i <= 3)"
                    :key="item.key"
                    @click="addOperatorValue(item.value)"
                >
                    {{ item.value }}
                </span>
                <span>
                    <a-dropdown
                        :getPopupContainer="getPopupContainer"
                    >
                        <AIcon type="MoreOutlined" />
                        <template #overlay>
                            <a-menu>
                                <a-menu-item
                                    v-for="item in symbolList.filter((_symbol, i) => i > 6)"
                                    :key="item.key"
                                    @click="addOperatorValue(item.value)"
                                >
                                    {{ item.value }}
                                </a-menu-item>
                            </a-menu>
                        </template>
                    </a-dropdown>
                </span>
            </div>
            <div class="right">
                <span v-if="mode !== 'advance'">
                    <a-tooltip :title="!id ? $t('Editor.index.306905-0') : $t('Editor.index.306905-1')">
                        <AIcon
                            type="FullscreenOutlined"
                            :class="!id ? 'disabled' : ''"
                            @click="fullscreenClick"
                        />
                    </a-tooltip>
                </span>
            </div>
        </div>
        <div class="editor">
            <monaco-editor
                v-if="loading"
                v-model:model-value="_value"
                theme="vs"
                ref="editor"
                language="javascript"
                :registrationTypescript="typescriptTip"
                :registrationTips="registrationTips"
                :init="editorInit"
            />
        </div>
    </div>
</template>
<script setup lang="ts">
import { useRuleCodeEditor, type RuleCodeProps } from './useRuleCodeEditor'
defineOptions({ name: 'Editor' })
const props = defineProps<RuleCodeProps>()
const emit = defineEmits<{ change: [value: string]; 'update:value': [value: string] }>()
const { editor, loading, error, typescriptTip, registrationTips, _value, symbolList, editorInit,
  addOperatorValue, fullscreenClick, getPopupContainer } = useRuleCodeEditor(props, emit)
defineExpose({ addOperatorValue })
</script>
<style lang="less" scoped>
.editor-box {
    margin-bottom: 10px;
    border: 1px solid lightgray;

    .top {
        display: flex;
        flex-wrap: wrap;
        justify-content: space-between;
        width: 100%;
        border-bottom: 1px solid lightgray;

        .left {
            display: flex;
            align-items: center;
            width: 60%;
            margin: 0 5px;

            span {
                display: inline-block;
                height: 40px;
                margin: 0 10px;
                line-height: 40px;
                cursor: pointer;
            }
        }

        .right {
            display: flex;
            align-items: center;
            width: 10%;
            margin: 0 5px;

            span {
                margin: 0 5px;
            }
        }

        .disabled {
            color: rgba(#000, 0.5);
            cursor: not-allowed;
        }
    }

    .editor {
        height: 300px;
    }
}
</style>
