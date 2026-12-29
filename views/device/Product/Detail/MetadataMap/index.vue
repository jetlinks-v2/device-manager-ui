<template>
    <div class="metadata-map">
        <MetadataMappingTable :state="mapping" label-prefix="MetadataMap.index.130045" />
        <div class="right">
            <j-scrollbar>
                <div class="title">{{ $t('MetadataMap.index.130045-8') }}</div>
                <p>
                    {{ $t('MetadataMap.index.130045-9') }}
                    <b>{{ $t('MetadataMap.index.130045-10') }}</b>{{ $t('MetadataMap.index.130045-11') }}
                    <b>{{ $t('MetadataMap.index.130045-12') }}</b
                    >{{ $t('MetadataMap.index.130045-13') }}
                    <b>{{ $t('MetadataMap.index.130045-14') }}</b>{{ $t('MetadataMap.index.130045-15') }}<b>{{ $t('MetadataMap.index.130045-16') }}</b>{{ $t('MetadataMap.index.130045-17') }}
                </p>
                <p>
                    {{ $t('MetadataMap.index.130045-18') }}
                </p>
                <p>
                    {{ $t('MetadataMap.index.130045-19') }}<b>{{ $t('MetadataMap.index.130045-20') }}</b>{{ $t('MetadataMap.index.130045-21') }}<b>{{ $t('MetadataMap.index.130045-22') }}</b>{{ $t('MetadataMap.index.130045-23') }}
                </p>
                <div class="title">{{ $t('MetadataMap.index.130045-24') }}</div>
                <div>
                    <img :src="device.metadataMap" />
                </div>
            </j-scrollbar>
        </div>
    </div>
</template>

<script setup lang="ts">
import { device } from '../../../../../assets'
import { useI18n } from 'vue-i18n'
import MetadataMappingTable from '../../../shared/standard-model/MetadataMappingTable.vue'
import { useProductMetadataMap } from './useProductMetadataMap'
defineOptions({ name: 'MetadataMap' })
const { t: $t } = useI18n()
const mapping = useProductMetadataMap()
</script>

<style scoped lang='less'>
.metadata-map {
    // position: relative;
    min-height: 100%;
    display: flex;
    flex-wrap: wrap;
    min-width: 0;
    gap: 24px;

    .left {
        // margin-right: 44px;
        flex: 1 1 28rem;
        min-width: 0;

        .box {
            height: calc(100vh - 392px);
            overflow: hidden;

            :deep(.metadata-search-row) {
                td {
                    background: #ffff80 !important;
                }
            }
        }
    }

    .right {
        // position: absolute;
        border: 1px solid rgba(0, 0, 0, 0.08);
        min-width: 0;
        flex: 1 1 22rem;
        box-sizing: border-box;
        // top: 0;
        // right: 0;
        padding: 16px;

        img { max-width: 100%; height: auto; }

        .title {
            margin-bottom: 16px;
            color: rgba(#000, 0.85);
            font-weight: bold;

            p {
                initial-letter: 28px;
                color: #666666;
            }
        }
    }

    .metadata-title {
        color: #666666;
    }

    :deep(.ant-table-selection-column) {
        padding: 0;
        label {
            display: none;
        }
    }
}
</style>
