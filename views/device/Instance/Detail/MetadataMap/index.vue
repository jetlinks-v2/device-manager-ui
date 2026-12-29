<template>
    <div class="metadata-map">
        <MetadataMappingTable :state="mapping" label-prefix="MetadataMap.index.431828" />
        <div class="right">
            <j-scrollbar>
                <div class="title">{{ $t('MetadataMap.index.431828-8') }}</div>
                <p>
                    {{ $t('MetadataMap.index.431828-9') }}
                    <b>{{ $t('MetadataMap.index.431828-10') }}</b>{{ $t('MetadataMap.index.431828-11') }}
                    <b>{{ $t('MetadataMap.index.431828-12') }}</b
                    >{{ $t('MetadataMap.index.431828-13') }}
                </p>
              <p>
                {{ $t('MetadataMap.index.130045-18') }}
              </p>
                <p>
                    {{ $t('MetadataMap.index.431828-15') }}<b>{{ $t('MetadataMap.index.431828-16') }}</b>{{ $t('MetadataMap.index.431828-17') }}<b>{{ $t('MetadataMap.index.431828-18') }}</b>{{ $t('MetadataMap.index.431828-19') }}
                </p>
                <div class="title">{{ $t('MetadataMap.index.431828-20') }}</div>
                <div>
                    <img :src="device.metadataMap" />
                </div>
            </j-scrollbar>
        </div>
    </div>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { device } from '../../../../../assets'
import MetadataMappingTable from '../../../shared/standard-model/MetadataMappingTable.vue'
import { useDeviceMetadataMap } from './useDeviceMetadataMap'
defineOptions({ name: 'MetadataMap' })
const { t: $t } = useI18n()
const mapping = useDeviceMetadataMap()
</script>

<style scoped lang='less'>
.metadata-map {
    --metadata-mapping-table-height: calc(100vh - 388px);
    min-height: 100%;
    display: flex;
    gap: 24px;

    .left {
        flex: 1;
        height: 100%;

        .box {
            height: calc(100vh - 388px);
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
        min-height: 100%;
        min-width: 410px;
        width: 33.33333%;
        // top: 0;
        // right: 0;
        padding: 16px;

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
