import { computed, nextTick, onScopeDispose, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAlertStore } from '@/stores/alertStore'
import { useAdminStore } from '@/stores/adminStore'
import { useConfigStore } from '@/stores/configStore'
import { useFileDataStore } from '@/stores/fileData'
import type { SendType, SentFileRecord, UploadProgress } from '@/types'
import { insertTextAtSelection, readClipboardPaste } from '@/utils/clipboard-paste'
import { getErrorMessage } from '@/utils/common'
import { getStorageUnit } from '@/utils/convert'
import {
  buildSentRecord,
  effectiveMaxSaveSeconds,
  isExpirationWithinLimit
} from '@/utils/send-record'
import { createSentRecordActions } from '@/utils/sent-record-actions'
import { useSendSubmit } from './useSendSubmit'

export function useSendFlow() {
  const { t } = useI18n()
  const alertStore = useAlertStore()
  const adminStore = useAdminStore()
  const configStore = useConfigStore()
  const fileDataStore = useFileDataStore()
  const config = computed(() => configStore.config)
  const sendType = ref<SendType>('file')
  const selectedFile = ref<File | null>(null)
  const selectedFiles = ref<File[]>([])
  const textContent = ref('')
  const expirationMethod = ref(config.value.expire_style[0] || 'day')
  const expirationValue = ref('1')
  const uploadProgress = ref(0)
  const uploadedBytes = ref(0)
  const totalBytes = ref(0)
  const uploadSpeed = ref(0)
  const lastProgressSnapshot = ref({ loaded: 0, time: 0 })
  const showDrawer = ref(false)
  const selectedRecord = ref<SentFileRecord | null>(null)
  const isSubmitting = ref(false)
  let disposed = false
  const sendRecords = computed(() => fileDataStore.shareData)
  const uploadDescription = computed(() =>
    t('send.uploadArea.descriptionWithLimit', {
      size: getStorageUnit(config.value.upload_size)
    })
  )
  const allowedFileTypes = computed(() => {
    const types = config.value.allowed_file_types || ['*']
    const normalized = types.map((type) => String(type).trim()).filter(Boolean)
    return normalized.length > 0 ? normalized : ['*']
  })
  const acceptedTypes = computed(() => {
    if (allowedFileTypes.value.some((type) => type === '*' || type === '*/*')) return '*'

    return allowedFileTypes.value
      .map((type) => {
        const normalizedType = type.toLowerCase()
        if (normalizedType.includes('/')) return normalizedType
        return normalizedType.startsWith('.') ? normalizedType : `.${normalizedType}`
      })
      .join(',')
  })
  const expirationOptions = computed(() =>
    config.value.expire_style.map((value) => ({
      value,
      label: getUnit(value)
    }))
  )
  watch(
    () => config.value.expire_style,
    (expire_style) => {
      if (expire_style.length > 0 && !expire_style.includes(expirationMethod.value)) {
        expirationMethod.value = expire_style[0]
      }
    },
    { immediate: true }
  )
  const notifyCopyResult = (message: string, type: 'success' | 'error') => {
    alertStore.showAlert(message, type)
  }
  const sentRecordActions = createSentRecordActions(notifyCopyResult)
  const { canCancelUpload, cancelUpload, resetPresignUpload, submitFile, submitText } =
    useSendSubmit({
      getMaxFileSize: () => configStore.uploadSizeLimit,
      translate: t,
      onProgress: (progress: UploadProgress) => {
        const now = performance.now()
        if (lastProgressSnapshot.value.time > 0 && now > lastProgressSnapshot.value.time) {
          const deltaBytes = Math.max(0, progress.loaded - lastProgressSnapshot.value.loaded)
          const deltaSeconds = (now - lastProgressSnapshot.value.time) / 1000
          uploadSpeed.value = deltaSeconds > 0 ? deltaBytes / deltaSeconds : 0
        }

        lastProgressSnapshot.value = {
          loaded: progress.loaded,
          time: now
        }
        uploadedBytes.value = progress.loaded
        totalBytes.value = progress.total
        uploadProgress.value = progress.percentage
      }
    })

  // 游客上传关闭且未登录：整页引导登录（发送页在选文件前就展示状态，
  // 避免用户选完文件点上传才收到 403 提示）。后端 403 兜底始终保留。
  const guestUploadBlocked = computed(() => config.value.open_upload === 0 && !adminStore.hasToken)

  const checkOpenUpload = () => {
    if (config.value.open_upload === 0 && !adminStore.hasToken) {
      alertStore.showAlert(t('send.messages.guestUploadDisabled'), 'error')
      return false
    }
    return true
  }

  const resetUploadProgress = () => {
    uploadProgress.value = 0
    uploadedBytes.value = 0
    totalBytes.value = 0
    uploadSpeed.value = 0
    lastProgressSnapshot.value = { loaded: 0, time: 0 }
  }

  const checkFileSize = (file: File) => {
    if (file.size === 0) {
      alertStore.showAlert(t('send.messages.emptyFileError'), 'error')
      return false
    }
    if (file.size > config.value.upload_size) {
      alertStore.showAlert(
        t('send.messages.fileSizeExceeded', { size: getStorageUnit(config.value.upload_size) }),
        'error'
      )
      return false
    }
    return true
  }

  const checkFileType = (file: Pick<File, 'name' | 'type'>) => {
    if (allowedFileTypes.value.some((type) => type === '*' || type === '*/*')) {
      return true
    }

    const fileName = file.name.toLowerCase()
    const mimeType = file.type.toLowerCase()
    const isAllowed = allowedFileTypes.value.some((type) => {
      const rule = type.toLowerCase()
      if (rule.includes('/')) {
        if (rule.endsWith('/*')) {
          return mimeType.startsWith(rule.slice(0, -1))
        }
        return mimeType === rule
      }

      const extension = rule.startsWith('.') ? rule : `.${rule}`
      return fileName.endsWith(extension)
    })

    if (!isAllowed) {
      alertStore.showAlert(
        t('send.messages.fileTypeNotAllowed', { types: allowedFileTypes.value.join(', ') }),
        'error'
      )
    }

    return isAllowed
  }

  const validateFiles = (files: File[]) =>
    checkOpenUpload() &&
    files.every((file) => checkFileSize(file) && checkFileType(file)) &&
    (files.length < 2 || checkFileType({ name: 'files.zip', type: 'application/zip' }))

  const handleCancelUpload = () => {
    cancelUpload()
    selectedFile.value = null
    selectedFiles.value = []
    resetUploadProgress()
  }

  onScopeDispose(() => {
    disposed = true
    cancelUpload()
  })
  watch(
    sendType,
    (type) => {
      if (type === 'text') cancelUpload()
    },
    { flush: 'sync' }
  )
  watch(guestUploadBlocked, (blocked) => {
    if (blocked) handleCancelUpload()
  })

  const handleFilesSelected = (files: File[]) => {
    if (isSubmitting.value || !files.length) return false
    handleCancelUpload()
    if (!validateFiles(files)) return false
    if (files.length === 1) selectedFile.value = files[0]
    else selectedFiles.value = files
    return true
  }

  const handleFileSelected = (file: File) => handleFilesSelected([file])

  const handleFileDrop = (event: DragEvent) => {
    if (event.dataTransfer?.files.length) handleFilesSelected(Array.from(event.dataTransfer.files))
  }

  const handlePaste = (event: ClipboardEvent) => {
    if (isSubmitting.value || guestUploadBlocked.value) return
    const payload = readClipboardPaste(event)
    if (!payload) return
    event.preventDefault()
    if (payload.kind === 'file') {
      if (!handleFileSelected(payload.file)) return
      sendType.value = 'file'
      alertStore.showAlert(
        t('send.messages.fileAddedFromClipboard', { filename: payload.file.name }),
        'success'
      )
      return
    }

    sendType.value = 'text'
    const textarea = document.getElementById('text-content') as HTMLTextAreaElement | null
    if (!textarea) {
      textContent.value += payload.text
      return
    }
    const insertion = insertTextAtSelection({
      text: textContent.value,
      insertText: payload.text,
      selectionStart: textarea.selectionStart,
      selectionEnd: textarea.selectionEnd
    })
    textContent.value = insertion.value
    nextTick(() => {
      textarea.setSelectionRange(insertion.cursor, insertion.cursor)
      textarea.focus()
    })
  }

  const getUnit = (value: string = expirationMethod.value) => {
    switch (value) {
      case 'day':
        return t('send.expiration.units.days')
      case 'hour':
        return t('send.expiration.units.hours')
      case 'minute':
        return t('send.expiration.units.minutes')
      case 'count':
        return t('send.expiration.units.times')
      case 'forever':
        return t('send.expiration.units.forever')
      default:
        return ''
    }
  }

  const handleSubmit = async () => {
    if (isSubmitting.value) return
    isSubmitting.value = true

    try {
      if (sendType.value === 'file' && !selectedFile.value && selectedFiles.value.length === 0) {
        alertStore.showAlert(t('send.messages.selectFile'), 'error')
        return
      }
      if (sendType.value === 'text' && !textContent.value.trim()) {
        alertStore.showAlert(t('send.messages.enterText'), 'error')
        return
      }
      if (!checkOpenUpload()) {
        return
      }
      if (expirationMethod.value !== 'forever' && !expirationValue.value) {
        alertStore.showAlert(t('send.messages.enterExpirationValue'), 'error')
        return
      }

      const maxSeconds = effectiveMaxSaveSeconds(config.value.max_save_seconds)
      if (!isExpirationWithinLimit(expirationMethod.value, expirationValue.value, maxSeconds)) {
        const maxDays = Math.floor(maxSeconds / 86400)
        alertStore.showAlert(t('send.messages.expirationTooLong', { days: maxDays }), 'error')
        return
      }

      const expireValue = expirationValue.value ? parseInt(expirationValue.value) : 1
      let response
      if (sendType.value === 'file') {
        response = await submitFile({
          selectedFile: selectedFile.value,
          selectedFiles: selectedFiles.value,
          expireValue,
          expire_style: expirationMethod.value,
          enable_chunk: Boolean(config.value.enable_chunk),
          validateFiles
        })
        if (!response) handleCancelUpload()
      } else {
        response = await submitText({
          text: textContent.value,
          expireValue,
          expire_style: expirationMethod.value
        })
      }

      if (disposed || !response) return

      if (response?.code === 200) {
        const newRecord = buildSentRecord({
          response,
          sendType: sendType.value,
          textContent: textContent.value,
          selectedFile: selectedFile.value,
          selectedFiles: selectedFiles.value,
          expirationMethod: expirationMethod.value,
          expirationValue: expirationValue.value,
          translate: t,
          getUnit
        })
        fileDataStore.addShareDataRecord(newRecord)
        alertStore.showAlert(
          t('send.messages.sendSuccess', { code: newRecord.retrieveCode }),
          'success'
        )
        selectedFile.value = null
        selectedFiles.value = []
        textContent.value = ''
        resetUploadProgress()
        resetPresignUpload()
        selectedRecord.value = newRecord
        await sentRecordActions.copyLink(newRecord)
      } else {
        throw new Error(t('send.messages.serverError'))
      }
    } catch (error: unknown) {
      if (disposed) return
      alertStore.showAlert(getErrorMessage(error, t('send.messages.sendFailed')), 'error')
    } finally {
      resetUploadProgress()
      isSubmitting.value = false
    }
  }

  const toggleDrawer = () => {
    showDrawer.value = !showDrawer.value
  }

  const viewDetails = (record: SentFileRecord) => {
    selectedRecord.value = record
  }

  const closeDetails = () => {
    selectedRecord.value = null
  }

  const deleteRecord = (id: number) => {
    const index = fileDataStore.shareData.findIndex((record) => record.id === id)
    if (index !== -1) {
      fileDataStore.deleteShareData(index)
    }
  }

  return {
    config,
    guestUploadBlocked,
    sendType,
    selectedFile,
    selectedFiles,
    textContent,
    expirationMethod,
    expirationValue,
    uploadProgress,
    uploadedBytes,
    totalBytes,
    uploadSpeed,
    acceptedTypes,
    showDrawer,
    selectedRecord,
    isSubmitting,
    canCancelUpload,
    handleCancelUpload,
    sendRecords,
    uploadDescription,
    expirationOptions,
    closeDetails,
    deleteRecord,
    copySentRecordCode: sentRecordActions.copyCode,
    copySentRecordLink: sentRecordActions.copyLink,
    copySentRecordWgetCommand: sentRecordActions.copyWgetCommand,
    getQRCodeValue: sentRecordActions.getQRCodeValue,
    getUnit,
    handleFileDrop,
    handleFileSelected,
    handleFilesSelected,
    handlePaste,
    handleSubmit,
    toggleDrawer,
    viewDetails
  }
}
