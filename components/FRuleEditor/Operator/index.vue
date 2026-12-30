<template>
    <a-alert v-if="error" :message="error" type="error" show-icon />
    <div class="operator-box">
        <div class="left">
            <a-input-search
                @search="search"
                allow-clear
                :placeholder="$t('Operator.index.745665-0')"
            />
            <div class="tree">
                <j-scrollbar>
                    <AutoTree
                        :field-names="{ title: 'name', key: 'id' }"
                        :tree-data="data"
                        :show-line="{ showLeafIcon: false }"
                        :show-icon="true"
                        :height="0"
                        :virtual="false"
                        density="compact"
                        v-model:expandedKeys="expandedKeys"
                        @select="selectTree"
                    >
                        <template #title="node">
                            <div class="node">
                                <div style="max-width: 160px">
                                    <j-ellipsis>{{ node.name }}</j-ellipsis>
                                </div>
                                <div
                                    :class="
                                        !node.isLeaf
                                            ? 'parent'
                                            : 'add'
                                    "
                                >
                                    <a-popover
                                        v-if="node.type === 'property'"
                                        :overlayStyle="{
                                            zIndex: 1200,
                                        }"
                                        placement="right"
                                        :title="$t('Operator.index.745665-1')"
                                        :getPopupContainer="getPopupContainer"
                                    >
                                        <template #content>
                                            <a-space direction="vertical">
                                                <a-tooltip
                                                    placement="right"
                                                    :title="$t('Operator.index.745665-2')"
                                                >
                                                    <a-button
                                                        type="text"
                                                        @click="
                                                            recentClick(node)
                                                        "
                                                    >
                                                        {{ $t('Operator.index.745665-3') }}
                                                    </a-button>
                                                </a-tooltip>
                                                <a-tooltip
                                                    placement="right"
                                                    :title="$t('Operator.index.745665-4')"
                                                >
                                                    <a-button
                                                        @click="lastClick(node)"
                                                        type="text"
                                                    >
                                                        {{ $t('Operator.index.745665-5') }}
                                                    </a-button>
                                                </a-tooltip>
                                            </a-space>
                                        </template>
                                        <a class="has-property">{{ $t('Operator.index.745665-6') }}</a>
                                    </a-popover>
                                    <a-popover
                                        v-else-if="node.type === 'tags'"
                                        :overlayStyle="{
                                            zIndex: 1200,
                                        }"
                                        placement="right"
                                        :title="$t('Operator.index.745665-1')"
                                        :getPopupContainer="getPopupContainer"
                                    >
                                        <template #content>
                                            <a-space direction="vertical">
                                                <a-tooltip
                                                    placement="right"
                                                    :title="$t('Operator.index.745665-2')"
                                                >
                                                    <a-button
                                                        type="text"
                                                        @click="
                                                            recentTagsClick(node)
                                                        "
                                                    >
                                                        {{ $t('Operator.index.745665-7') }}
                                                    </a-button>
                                                </a-tooltip>
                                            </a-space>
                                        </template>
                                        <a class="has-property">{{ $t('Operator.index.745665-6') }}</a>
                                    </a-popover>
                                    <a
                                        class="no-property"
                                        v-else
                                        @click.stop="addClick(node)"
                                    >
                                        {{ $t('Operator.index.745665-6') }}
                                    </a>
                                </div>
                            </div>
                        </template>
                    </AutoTree>
                </j-scrollbar>
            </div>
        </div>
        <div class="right">
            <j-markdown :source="item?.description || ''"></j-markdown>
        </div>
    </div>
</template>
<script setup lang="ts">
import { useRuleOperators } from './useRuleOperators'
import type { MetadataItem } from '@jetlinks-web-core/components/Metadata/types'
defineOptions({ name: 'Operator' })
const props = defineProps<{ id?: string; propertiesOptions?: MetadataItem[] }>()
const emit = defineEmits<{ addOperatorValue: [value: string] }>()
const { $t, item, data, expandedKeys, search, selectTree, loading, error, recentTagsClick,
  recentClick, lastClick, addClick, getPopupContainer } = useRuleOperators(props, emit)
</script>
<style lang="less" scoped>
.border {
    margin-top: 10px;
    padding: 10px;
    border-top: 1px solid lightgray;
}

.operator-box {
    width: 100%;
    display: flex;
    flex-direction: column;
    gap: 12px;
    height: 100%;

    .left,
    .right {
        width: 270px;
        //height: 350px;
        height: calc(50% - 7px);
        border: 1px solid lightgray;
    }

    .left {
        padding: 10px;
        //margin-right: 10px;
        .tree {
            height: 300px;
            //overflow-y: auto;

            .node {
                display: flex;
                justify-content: space-between;
                width: 190px;

                .parent {
                    display: none;
                }
            }
        }
    }

    .right {
        padding: 20px;
    }
}
</style>
<style>
.rule-popover {
    z-index: 1200;
}
</style>
