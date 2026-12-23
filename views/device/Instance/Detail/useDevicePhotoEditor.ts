import type { ExtractPropTypes, SetupContext } from 'vue'
import { computed, reactive, ref, watchEffect } from 'vue'
import { onlyMessage } from '@jetlinks-web/utils'
import { useI18n } from 'vue-i18n'
import { modifyByDeviceId } from '../../../../api/instance'
import { device } from '../../../../assets'
import { fileUpload, getFileReadUrl } from '@jetlinks-web-core/api/comm'
import 'vue-cropper/dist/index.css'

export const DevicePhotoEditorProps = {
  data: {
    type: Object,
    default: undefined,
  },
  /**
   * 当外部直接选择了新图片时，优先使用此 src 作为裁剪输入
   */
  imageSrc: {
    type: String,
    default: undefined,
  },
} as const
export type DevicePhotoEditorProps = ExtractPropTypes<typeof DevicePhotoEditorProps>
export type DevicePhotoEditorEvents = { close: []; save: [] }

/** 管理DevicePhotoEditor的响应式展示状态与交互。 */
export function useDevicePhotoEditor(
  props: Readonly<DevicePhotoEditorProps>,
  emit: SetupContext<DevicePhotoEditorEvents>['emit'],
) {
  const { t: $t } = useI18n()
  const loading = ref(false)
  const imageError = ref(false)
  const modelRef = reactive({
    photoUrl: '',
  })
  watchEffect(() => {
    const photo = props.imageSrc || props.data?.photoUrl || props.data?.devicePhotoUrl || device.deviceCard
    modelRef.photoUrl = photo
    imageError.value = false
  })
  const source = computed(() => getFileReadUrl(modelRef.photoUrl))
  const previewSrc = computed(() => {
    return imageError.value ? device.deviceCard : source.value || device.deviceCard
  })
  const handleCancel = () => {
    emit('close')
  }
  watchEffect(() => {
    const src = source.value
    if (!src) return
    // 预加载一次，确保图片不可访问时可以回退默认图
    const img = new Image()
    img.onload = () => {
      imageError.value = false
    }
    img.onerror = () => {
      imageError.value = true
    }
    img.src = src
  })
  const cropperRef = ref<any>(null)
  const handleOk = async () => {
    const deviceId = props.data?.id
    if (!deviceId) {
      emit('close')
      return
    }

    loading.value = true
    try {
      if (!cropperRef.value) {
        loading.value = false
        return
      }

      cropperRef.value.getCropBlob(async (data: Blob) => {
        try {
          const formData = new FormData()
          formData.append('file', data, new Date().getTime() + '.jpg')
          const uploadResp = await fileUpload(formData)

          if (uploadResp?.success) {
            // fileUpload 通常返回 accessUrl（可直接展示）和 id（file 资源标识）
            const photoUrl = uploadResp.result?.accessUrl || uploadResp.result?.id || modelRef.photoUrl
            if (!photoUrl) return

            const putResp = await modifyByDeviceId(deviceId, { photoUrl })
            if (putResp?.success) {
              onlyMessage($t('Save.index.902471-16'))
              emit('save')
            }
          }
        } finally {
          loading.value = false
        }
      })
    } catch (e) {
      loading.value = false
    }
  }
  return { $t, loading, previewSrc, handleCancel, cropperRef, handleOk }
}
