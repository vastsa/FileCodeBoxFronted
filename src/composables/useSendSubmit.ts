import { computed, ref, shallowRef } from 'vue'
import { FileService, uploadChunkedFile } from '@/services'
import type { ApiResponse, ExpireStyle, UploadProgress } from '@/types'
import { packFilesAsZip } from '@/utils/file-processing'
import { usePresignedUpload } from './usePresignedUpload'

type Translate = (key: string, params?: Record<string, string | number | undefined>) => string

type UseSendSubmitOptions = {
  getMaxFileSize: () => number
  translate: Translate
  onProgress: (progress: UploadProgress) => void
}

type SubmitFileOptions = {
  selectedFile: File | null
  selectedFiles: File[]
  expireValue: number
  expire_style: string
  enable_chunk: boolean
  validateFiles: (files: File[]) => boolean
}

type SubmitTextOptions = {
  text: string
  expireValue: number
  expire_style: string
}

export function useSendSubmit(options: UseSendSubmitOptions) {
  const presign = usePresignedUpload({
    getMaxFileSize: options.getMaxFileSize,
    uploadFailed: options.translate('send.messages.uploadFailed')
  })
  const active = shallowRef<AbortController | null>(null)
  const resumableId = ref<string | null>(null)
  const completing = ref(false)
  const canCancelUpload = computed(
    () => !!(active.value || resumableId.value) && !completing.value && !presign.isConfirming.value
  )

  let releasing: Promise<unknown> | undefined
  const discardResumable = () => {
    const id = resumableId.value
    resumableId.value = null
    if (id) releasing = FileService.cancelChunkUpload(id).catch(() => {})
    return releasing
  }

  const cancelUpload = () => {
    if (active.value) {
      active.value.abort()
      presign.reset()
    } else {
      void discardResumable()
    }
  }

  const submitFile = async ({
    selectedFile,
    selectedFiles,
    expireValue,
    expire_style,
    enable_chunk,
    validateFiles
  }: SubmitFileOptions): Promise<ApiResponse | null> => {
    const files = selectedFile ? [selectedFile] : selectedFiles
    if (!files.length || !validateFiles(files)) return null
    const controller = new AbortController()
    const { signal } = controller
    active.value = controller
    try {
      // 快速重选同一个文件时，等上一个 DELETE 结束再申请会话。
      if (releasing) await releasing
      if (signal.aborted) return null
      let file = files[0]
      if (files.length > 1) {
        file = await packFilesAsZip(files)
        if (signal.aborted || !validateFiles([file])) return null
      }
      if (enable_chunk) {
        const result = await uploadChunkedFile(file, {
          expireValue,
          expire_style,
          signal,
          onResumable: (id) => {
            resumableId.value = id
          },
          onCompleting: () => {
            completing.value = true
          },
          onProgress: (progress) => {
            if (active.value === controller && !signal.aborted) options.onProgress(progress)
          },
          messages: {
            initFailed: options.translate('send.messages.initChunkUploadFailed'),
            chunkFailed: (index) => options.translate('send.messages.chunkUploadFailed', { index }),
            completeFailed: options.translate('send.messages.completeUploadFailed')
          }
        })
        return signal.aborted ? null : result
      }

      if (resumableId.value) await discardResumable()
      if (signal.aborted) return null
      const code = await presign.uploadFile(file, {
        expireValue,
        expire_style: expire_style as ExpireStyle,
        onProgress: options.onProgress
      })
      if (signal.aborted) return null
      if (!code)
        throw new Error(
          presign.errorMessage.value || options.translate('send.messages.uploadFailed')
        )
      return { code: 200, detail: { code, name: file.name } }
    } catch (error) {
      if (signal.aborted) return null
      throw error
    } finally {
      // 重试时在打包、哈希或 init 返回前取消，旧的可续传会话也要释放。
      if (signal.aborted) await discardResumable()
      active.value = null
      completing.value = false
    }
  }

  const submitText = ({ text, expireValue, expire_style }: SubmitTextOptions) =>
    FileService.uploadText(text, expireValue, expire_style)

  return {
    canCancelUpload,
    cancelUpload,
    resetPresignUpload: presign.reset,
    submitFile,
    submitText
  }
}
