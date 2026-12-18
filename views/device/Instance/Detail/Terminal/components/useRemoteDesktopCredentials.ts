import { onlyMessage } from '@jetlinks-web/utils'
import RFB from '@novnc/novnc/lib/rfb'
import { useI18n } from 'vue-i18n'
import { ref } from 'vue'
import { computed } from 'vue'
import { nextTick } from 'vue'
import type { Ref } from 'vue'

export function useRemoteDesktopCredentials(options: {
  client: () => InstanceType<typeof RFB> | null
  contentRef: Ref<HTMLElement | null>
  connecting: Ref<boolean>
  clearConnectTimeout: () => void
  handleDisconnect: () => void
}) {
  const { contentRef, connecting, clearConnectTimeout, handleDisconnect } = options
  const { t: $t } = useI18n()

  const authModalVisible = ref(false)
  const authSubmitting = ref(false)
  const authUsername = ref('')
  const authPassword = ref('')
  const credentialTypes = ref<string[]>([])
  const authPasswordInputRef = ref<HTMLInputElement | null>(null)
  const needUsername = computed(() => credentialTypes.value.includes('username'))
  const needPassword = computed(() => credentialTypes.value.includes('password'))
  const onCredentialsRequired = (e: CustomEvent<{ types?: string[] }>) => {
    clearConnectTimeout()
    connecting.value = false
    credentialTypes.value = Array.isArray(e.detail?.types) ? e.detail.types : ['password']
    authUsername.value = ''
    authPassword.value = ''
    authModalVisible.value = true
    nextTick(() => {
      if (needUsername.value) {
        const inputs = contentRef.value?.querySelectorAll<HTMLInputElement>('.auth-os-input')
        inputs?.[0]?.focus()
      } else {
        authPasswordInputRef.value?.focus()
      }
    })
  }
  const focusPasswordOrSubmit = () => {
    if (needPassword.value && authPasswordInputRef.value) {
      authPasswordInputRef.value.focus()
    } else {
      submitCredentials()
    }
  }
  const submitCredentials = () => {
    const rfb = options.client()
    if (!rfb) return
    if (needPassword.value && !authPassword.value.trim()) {
      onlyMessage($t('Terminal.index.remote-39') as string, 'warning')
      return
    }
    authSubmitting.value = true
    try {
      const credentials: Record<string, string> = {}
      if (needUsername.value) {
        credentials.username = authUsername.value.trim()
      }
      if (needPassword.value) {
        credentials.password = authPassword.value
      }
      rfb.sendCredentials(credentials)
      authModalVisible.value = false
      authSubmitting.value = false
    } catch (_e) {
      authSubmitting.value = false
      onlyMessage($t('Terminal.index.remote-40') as string, 'error')
    }
  }
  const cancelCredentials = () => {
    authModalVisible.value = false
    authSubmitting.value = false
    authUsername.value = ''
    authPassword.value = ''
    credentialTypes.value = []
    if (options.client()) handleDisconnect()
  }
  return {
    authModalVisible,
    authSubmitting,
    authUsername,
    authPassword,
    credentialTypes,
    authPasswordInputRef,
    needUsername,
    needPassword,
    onCredentialsRequired,
    focusPasswordOrSubmit,
    submitCredentials,
    cancelCredentials,
  }
}
