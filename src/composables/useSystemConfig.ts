import { computed, ref, shallowRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { ConfigService } from '@/services'
import { useAlertStore } from '@/stores/alertStore'
import { useConfigStore } from '@/stores/configStore'
import type { ConfigState } from '@/types'
import { DEFAULT_CONFIG_STATE, toPublicConfig } from '@/utils/config-storage'
import { getErrorMessage } from '@/utils/common'
import {
  buildConfigSubmitPayload,
  bytesToFileSizeForm,
  fileSizeFormToBytes,
  secondsToSaveTimeForm,
  type FileSizeUnit,
  type SaveTimeUnit
} from '@/utils/config-form'

type ConfigFlagKey =
  | 'enable_chunk'
  | 's3_proxy'
  | 'open_upload'
  | 'show_admin_addr'
  | 'mcp_require_token'

const SECONDS_PER_DAY = 24 * 60 * 60
const LEGACY_ADMIN_PASSWORD = 'FileCodeBox' + '2023'

export function useSystemConfig() {
  const { t } = useI18n()
  const alertStore = useAlertStore()
  const configStore = useConfigStore()

  const config = ref<ConfigState>({ ...DEFAULT_CONFIG_STATE })
  const isRefreshing = ref(false)
  const isSaving = ref(false)
  const loadFailed = ref(false)
  const savedValues = shallowRef<Record<string, string> | null>(null)
  const fileSize = ref(1)
  const sizeUnit = ref<FileSizeUnit>('MB')
  const storage_limit = ref(0)
  const storageLimitUnit = ref<FileSizeUnit>('GB')
  const saveTime = ref(1)
  const saveTimeUnit = ref<SaveTimeUnit>('天')
  const adminSessionDays = ref(30)

  const isLoading = computed(() => isRefreshing.value || isSaving.value)
  const isConfigLoaded = computed(() => savedValues.value !== null)
  const payload = computed(() => ({
    ...buildConfigSubmitPayload(
      config.value,
      { value: fileSize.value, unit: sizeUnit.value },
      { value: saveTime.value, unit: saveTimeUnit.value }
    ),
    admin_session_expire: adminSessionDays.value * SECONDS_PER_DAY,
    storage_limit: fileSizeFormToBytes(storage_limit.value, storageLimitUnit.value)
  }))

  const changes = computed<Partial<ConfigState>>(() => {
    const saved = savedValues.value
    if (!saved) return {}
    return Object.fromEntries(
      Object.entries(payload.value).filter(([key, value]) => JSON.stringify(value) !== saved[key])
    )
  })
  const isDirty = computed(() => Object.keys(changes.value).length > 0)

  const errors = computed(() => {
    const result: Partial<Record<keyof ConfigState, string>> = {}
    const { admin_token, upload_size, storage_limit, max_save_seconds } = payload.value
    const password = admin_token.trim()
    if (admin_token && (Array.from(password).length < 8 || password === LEGACY_ADMIN_PASSWORD)) {
      result.admin_token = t('manage.settings.invalidPassword')
    }
    const days = adminSessionDays.value
    if (!Number.isSafeInteger(days) || days < 1 || days > 365) {
      result.admin_session_expire = t('admin.settings.sessionDurationHelp')
    }
    if (!Number.isSafeInteger(upload_size) || upload_size <= 0) {
      result.upload_size = t('manage.settings.invalidFileSize')
    }
    if (!Number.isSafeInteger(storage_limit) || storage_limit < 0) {
      result.storage_limit = t('manage.settings.invalidStorageLimit')
    }
    if (
      !Number.isSafeInteger(saveTime.value) ||
      !Number.isSafeInteger(max_save_seconds) ||
      max_save_seconds <= 0
    ) {
      result.max_save_seconds = t('manage.settings.invalidSaveTime')
    }
    for (const key of ['upload_minute', 'upload_count', 'error_minute', 'error_count'] as const) {
      if (!Number.isSafeInteger(payload.value[key]) || payload.value[key] <= 0) {
        result[key] = t('manage.settings.positiveInteger')
      }
    }
    return result
  })
  const canSave = computed(
    () =>
      isConfigLoaded.value && !isLoading.value && isDirty.value && !Object.keys(errors.value).length
  )

  const syncConfigForm = (data: ConfigState) => {
    config.value = {
      ...DEFAULT_CONFIG_STATE,
      ...data,
      allowed_file_types: toPublicConfig(data).allowed_file_types ?? ['*'],
      code_generate_type: data.code_generate_type === 'secret' ? 'secret' : 'number',
      admin_token: ''
    }
    for (const key of ['s3_secret_access_key', 'aws_session_token', 'webdav_password', 'onedrive_password'] as const) {
      config.value[`has_${key}`] = Boolean(data[`has_${key}`] || data[key])
      config.value[`clear_${key}`] = false
      config.value[key] = ''
    }
    const sizeForm = bytesToFileSizeForm(config.value.upload_size)
    fileSize.value = sizeForm.value
    sizeUnit.value = sizeForm.unit
    const storageLimitForm = bytesToFileSizeForm(config.value.storage_limit)
    storage_limit.value = storageLimitForm.value
    storageLimitUnit.value = storageLimitForm.unit
    const saveTimeForm = secondsToSaveTimeForm(config.value.max_save_seconds)
    saveTime.value = saveTimeForm.value
    saveTimeUnit.value = saveTimeForm.unit
    adminSessionDays.value = config.value.admin_session_expire / SECONDS_PER_DAY

    // Snapshot normalized field values separately, including mutable arrays and the 0 = 7 days alias.
    savedValues.value = Object.fromEntries(
      Object.entries(payload.value).map(([key, value]) => [key, JSON.stringify(value)])
    )
  }

  const refreshConfig = async () => {
    if (isLoading.value) return
    isRefreshing.value = true
    loadFailed.value = false
    savedValues.value = null
    try {
      const { code, detail } = await ConfigService.getConfig()
      // The public cache has no storage settings and cannot be used as an editing baseline.
      if (code !== 200 || typeof detail?.file_storage !== 'string') {
        throw new Error(t('manage.settings.loadFailed'))
      }
      syncConfigForm(detail)
      const notifyMessage = configStore.applyRemoteConfig(toPublicConfig(config.value))
      if (notifyMessage) alertStore.showAlert(notifyMessage, 'success')
    } catch {
      savedValues.value = null
      loadFailed.value = true
      alertStore.showAlert(t('manage.settings.loadFailed'), 'error')
    } finally {
      isRefreshing.value = false
    }
  }

  const submitConfig = async (): Promise<boolean> => {
    if (!canSave.value) return false
    const patch = changes.value
    isSaving.value = true
    try {
      const response = await ConfigService.updateConfig(patch)
      if (response.code !== 200) {
        throw new Error(response.message || t('manage.systemSettings.saveFailed'))
      }
      syncConfigForm(response.detail?.file_storage ? response.detail : { ...config.value, ...patch })
      configStore.updateConfig(toPublicConfig(config.value))
      alertStore.showAlert(t('manage.systemSettings.saveSuccess'), 'success')
      return true
    } catch (error) {
      alertStore.showAlert(getErrorMessage(error, t('manage.systemSettings.saveFailed')), 'error')
      return false
    } finally {
      isSaving.value = false
    }
  }

  const toggleConfigFlag = (key: ConfigFlagKey) => {
    config.value[key] = config.value[key] === 1 ? 0 : 1
  }

  return {
    config,
    isRefreshing,
    isSaving,
    isDirty,
    isConfigLoaded,
    loadFailed,
    errors,
    canSave,
    fileSize,
    sizeUnit,
    storage_limit,
    storageLimitUnit,
    saveTime,
    saveTimeUnit,
    adminSessionDays,
    refreshConfig,
    submitConfig,
    toggleConfigFlag
  }
}
