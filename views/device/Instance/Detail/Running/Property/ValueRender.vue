<template>
    <div class="value">
        <div
            v-if="empty"
            :class="valueClass"
        >
            {{ $t('comm.table.empty-2') }}
        </div>
        <div v-else-if="_data.data?.valueType?.type === 'file'">
            <template v-if="data?.valueType?.bodyType === 'base64'">
                <div :class="valueClass" v-if="!!_type">
                    <Image
                        v-if="_type === 'img'"
                        :src="value?.formatValue"
                    />
                    <Image v-else :src="imgMap.get(_type)"/>
                </div>
                <div v-else :class="valueClass">
                    <Image :src="imgMap.get('other')" />
                </div>
            </template>
            <div
                v-else-if="data?.valueType?.bodyType === $t('Detail.Table.181708-1')"
                :class="valueClass"
            >
                <Image :src="imgMap.get('other')" />
            </div>
            <template v-else>
                <template
                    v-if="
                        imgList.some((item) =>
                            fileValue.includes(item),
                        )
                    "
                >
                    <div :class="valueClass" @click="getDetail('img')">
                        <Image :src="value?.formatValue" />
                    </div>
                </template>
                <template
                    v-else-if="
                        videoList.some((item) =>
                            fileValue.includes(item),
                        )
                    "
                >
                    <div :class="valueClass" @click="getDetail('video')">
                        <Image :src="imgMap.get('video')" />
                    </div>
                </template>
                <template
                    v-else-if="
                        fileList.some((item) =>
                            fileValue.includes(item),
                        )
                    "
                >
                    <div :class="valueClass">
                        <Image
                            :src="
                                imgMap.get(
                                    fileList
                                        .find((item) =>
                                            fileValue.includes(item),
                                        )
                                        ?.slice(1) || 'other',
                                )
                            "
                        />
                    </div>
                </template>
                <template v-else>
                    <div :class="valueClass">
                        <Image :src="imgMap.get('other')" />
                    </div>
                </template>
            </template>
        </div>
        <div
            v-else-if="_data.data?.valueType?.type === 'object'"
            @click="getDetail('obj')"
            :class="valueClass"
        >
            <Image :src="imgMap.get('obj')" />
        </div>
        <div
            v-else-if="
                _data.data?.valueType?.type === 'geoPoint' ||
                _data.data?.valueType?.type === 'array'
            "
            :class="valueClass"
        >
            <div style='width: 100%; white-space: normal;'>
                <j-ellipsis>{{ JSON.stringify(value?.formatValue) }}</j-ellipsis>
            </div>
        </div>
        <div v-else :class="valueClass">
          <div style='width: 100%;white-space: normal;'>
            <j-ellipsis>
              {{ String(value?.formatValue) }}
            </j-ellipsis>
          </div>
        </div>
        <ValueDetail
            v-if="visible"
            :type="_types"
            :value="value"
            @close="visible = false"
        />
    </div>
</template>

<script lang="ts" setup>
import ValueDetail from './ValueDetail.vue'
import { imgMap, imgList, videoList, fileList } from './index'
import { usePropertyValueDisplay, type PropertyValueProps } from './usePropertyValueDisplay'
const _data = withDefaults(defineProps<Partial<PropertyValueProps>>(), { data: () => ({}), value: () => ({}), type: 'card' })
const { visible, _types, fileValue, getDetail, _type, valueClass, empty } = usePropertyValueDisplay(_data)
</script>

<style lang="less" scoped>
.value {
    display: flex;
    align-items: center;
    width: 100%;

    .cardValue {
        display: flex;
        align-items: center;
        width: 100%;
        height: 60px;
        overflow: hidden;
        color: #323130;
        font-weight: 700;
        font-size: 24px;
        white-space: nowrap;
        text-overflow: ellipsis;

        :deep(.image-container) {
            width: 100%;
            height: 100%;
            img {
                width: 60px;
            }
        }
    }

    .otherValue {
        :deep(.image-container) {
            width: 100%;
            height: 100%;
            img {
                width: 40px;
            }
        }
    }
}
</style>
