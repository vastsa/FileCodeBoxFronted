import { computed, getCurrentScope, onScopeDispose, readonly, ref } from 'vue'
import { PresignUploadService } from '@/services'
import type {
  PresignUploadStatus,
  PresignUploadMode,
  PresignInitResponse,
  PresignUploadOptions,
  PresignStatusResponse,
  UploadProgress,
  ExpireStyle,
  AlertType
} from '@/types'
import { getErrorMessage } from '@/utils/common'

export const PRESIGN_UPLOAD_STATUS = {
  IDLE: 'idle',
  INITIALIZING: 'initializing',
  UPLOADING: 'uploading',
  CONFIRMING: 'confirming',
  SUCCESS: 'success',
  ERROR: 'error'
} as const

const DEFAULT_EXPIRE_VALUE = 1
const DEFAULT_EXPIRE_STYLE: ExpireStyle = 'day'

type UsePresignedUploadOptions = {
  getMaxFileSize?: () => number
  notify?: (message: string, type: AlertType) => void
  uploadFailed?: string
}

/** 预签名上传：每次尝试独占自己的控制器和待清理的会话。 */
export function usePresignedUpload(options: UsePresignedUploadOptions = {}) {
  const presignStatus = ref<PresignUploadStatus>(PRESIGN_UPLOAD_STATUS.IDLE)
  const uploadSession = ref<PresignInitResponse | null>(null)
  const uploadProgress = ref<UploadProgress>({ loaded: 0, total: 0, percentage: 0 })
  const uploadedCode = ref('')
  const errorMessage = ref('')
  let active: AbortController | null = null
  let pending: Promise<string | null> | undefined

  const isInitializing = computed(() => presignStatus.value === PRESIGN_UPLOAD_STATUS.INITIALIZING)
  const isUploading = computed(() => presignStatus.value === PRESIGN_UPLOAD_STATUS.UPLOADING)
  const isConfirming = computed(() => presignStatus.value === PRESIGN_UPLOAD_STATUS.CONFIRMING)
  const isSuccess = computed(() => presignStatus.value === PRESIGN_UPLOAD_STATUS.SUCCESS)
  const isError = computed(() => presignStatus.value === PRESIGN_UPLOAD_STATUS.ERROR)
  const currentMode = computed<PresignUploadMode | null>(() => uploadSession.value?.mode ?? null)

  const reset = () => {
    active?.abort()
    active = null
    presignStatus.value = PRESIGN_UPLOAD_STATUS.IDLE
    uploadSession.value = null
    uploadProgress.value = { loaded: 0, total: 0, percentage: 0 }
    uploadedCode.value = ''
    errorMessage.value = ''
  }
  if (getCurrentScope()) onScopeDispose(reset)

  const cancelUpload = async (): Promise<void> => {
    if (!active) return
    reset()
    await pending
  }

  const runUpload = async (
    file: File,
    params: PresignUploadOptions,
    signal: AbortSignal
  ): Promise<string | null> => {
    const expiration = {
      expire_value: params.expireValue ?? DEFAULT_EXPIRE_VALUE,
      expire_style: params.expire_style ?? DEFAULT_EXPIRE_STYLE
    }
    const failed = options.uploadFailed || '上传失败，请重试'
    const onProgress = (progress: UploadProgress) => {
      if (signal.aborted || !isUploading.value || active?.signal !== signal) return
      uploadProgress.value = {
        loaded: Math.max(0, progress.loaded),
        total: Math.max(0, progress.total),
        percentage: Math.min(100, Math.max(0, progress.percentage))
      }
      params.onProgress?.(uploadProgress.value)
    }

    let pendingId: string | undefined
    let publishing = false
    try {
      presignStatus.value = PRESIGN_UPLOAD_STATUS.INITIALIZING
      // 不截断 init 响应：即使已经离开页面，也要收回刚创建的会话。
      const init = await PresignUploadService.initUpload({
        file_name: file.name,
        file_size: file.size,
        ...expiration
      })
      const session = init.detail
      if (init.code !== 200 || !session?.upload_id) throw new Error(init.message || failed)
      pendingId = session.upload_id
      signal.throwIfAborted()
      uploadSession.value = session
      presignStatus.value = PRESIGN_UPLOAD_STATUS.UPLOADING
      let result
      if (session.mode === 'direct') {
        const uploaded = await PresignUploadService.directUploadToS3(
          session.upload_url,
          file,
          onProgress,
          signal
        )
        signal.throwIfAborted()
        if (!uploaded) throw new Error(failed)
        // confirm 可能已经发布分享，必须等它返回再决定是否清理。
        presignStatus.value = PRESIGN_UPLOAD_STATUS.CONFIRMING
        publishing = true
        result = await PresignUploadService.confirmUpload(pendingId, expiration)
      } else {
        publishing = true
        result = await PresignUploadService.proxyUpload(
          pendingId,
          file,
          onProgress,
          session.proxy_upload_url || session.upload_url || session.legacy_proxy_upload_url,
          signal
        )
      }
      // 成功或会话已结束时，即使视图已卸载或缺少取件码也不能再删除。
      if ([200, 404, 409].includes(result.code)) pendingId = undefined
      if (result.code !== 200 || !result.detail?.code) throw new Error(result.message || failed)
      if (signal.aborted) return null
      presignStatus.value = PRESIGN_UPLOAD_STATUS.SUCCESS
      uploadedCode.value = String(result.detail.code)
      uploadProgress.value = { loaded: file.size, total: file.size, percentage: 100 }
      options.notify?.('文件上传成功！', 'success')
      return uploadedCode.value
    } catch (error) {
      const failure = error as { response?: { status: number }; isAxiosError?: boolean }
      if (publishing && pendingId) {
        const status = failure?.response?.status
        if (status === 404 || status === 409) pendingId = undefined
        else if (failure?.isAxiosError && !status) {
          // 发布请求的响应丢失：只清理能确认仍然存在的待上传会话。
          const state = await PresignUploadService.getUploadStatus(pendingId).catch(() => null)
          if (state?.code !== 200 || state.detail?.upload_id !== pendingId) pendingId = undefined
        }
      }
      if (!signal.aborted) {
        presignStatus.value = PRESIGN_UPLOAD_STATUS.ERROR
        uploadSession.value = null
        errorMessage.value = getErrorMessage(error, failed)
        options.notify?.(errorMessage.value, 'error')
      }
      return null
    } finally {
      if (pendingId) {
        // 清理失败由服务端 TTL 兜底，不覆盖原上传错误。
        await PresignUploadService.cancelUpload(pendingId).catch(() => {})
      }
      if (active?.signal === signal) active = null
    }
  }

  const uploadFile = async (
    file: File,
    params: PresignUploadOptions = {}
  ): Promise<string | null> => {
    reset()
    const maxFileSize = options.getMaxFileSize?.()
    if (maxFileSize && file.size > maxFileSize) {
      presignStatus.value = PRESIGN_UPLOAD_STATUS.ERROR
      errorMessage.value = `文件大小不能超过 ${Math.round(maxFileSize / 1024 / 1024)}MB`
      options.notify?.(errorMessage.value, 'error')
      return null
    }
    active = new AbortController()
    pending = runUpload(file, params, active.signal)
    return pending
  }

  const getStatus = async (): Promise<PresignStatusResponse | null> => {
    const id = uploadSession.value?.upload_id
    if (!id) return null
    try {
      const response = await PresignUploadService.getUploadStatus(id)
      if (id !== uploadSession.value?.upload_id || response.code !== 200 || !response.detail) {
        return null
      }
      if (response.detail.is_expired) {
        errorMessage.value = '上传会话已过期'
        options.notify?.(errorMessage.value, 'warning')
      }
      return response.detail
    } catch (error) {
      if (id === uploadSession.value?.upload_id) {
        options.notify?.(
          getErrorMessage(error, options.uploadFailed || '上传失败，请重试'),
          'error'
        )
      }
      return null
    }
  }

  return {
    presignStatus: readonly(presignStatus),
    uploadSession: readonly(uploadSession),
    uploadProgress: readonly(uploadProgress),
    uploadedCode: readonly(uploadedCode),
    errorMessage: readonly(errorMessage),
    isInitializing,
    isUploading,
    isConfirming,
    isSuccess,
    isError,
    currentMode,
    uploadFile,
    cancelUpload,
    getStatus,
    reset
  }
}
