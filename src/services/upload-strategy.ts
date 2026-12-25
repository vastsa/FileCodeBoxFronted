import { FileService } from './file'
import type {
  ApiResponse,
  ChunkUploadInitResponse,
  FileUploadResponse,
  UploadProgress
} from '@/types'
import { calculateFileHash } from '@/utils/file-processing'

const CHUNK_SIZE = 5 * 1024 * 1024

type ChunkedUploadOptions = {
  expireValue: number
  expire_style: string
  signal?: AbortSignal
  onResumable?: (uploadId: string | null) => void
  onCompleting?: () => void
  onProgress?: (progress: UploadProgress) => void
  messages?: {
    initFailed?: string
    chunkFailed?: (index: number) => string
    completeFailed?: string
  }
}

type ChunkedUploadResult = ChunkUploadInitResponse | FileUploadResponse

export const uploadChunkedFile = async (
  file: File,
  options: ChunkedUploadOptions
): Promise<ApiResponse<ChunkedUploadResult>> => {
  const { signal, messages } = options
  const fileHash = await calculateFileHash(file, signal)
  signal?.throwIfAborted()
  // 初始化可能已经预留配额，即使用户中途取消，也需要等到 ID 才能释放。
  const initResponse = await FileService.initChunkUpload({
    file_name: file.name,
    file_size: file.size,
    chunk_size: CHUNK_SIZE,
    file_hash: fileHash
  })
  const detail = initResponse.detail
  const initFailed = messages?.initFailed || 'Init chunk upload failed'
  if (initResponse.code !== 200 || !detail) throw new Error(initFailed)
  options.onResumable?.(null)
  if (detail.existed) return initResponse
  const uploadId = detail.upload_id
  if (!uploadId) throw new Error(initFailed)

  let completedBytes = 0
  let failureCode: number | undefined
  let completing = false
  try {
    signal?.throwIfAborted()
    const chunkSize = detail.chunk_size ?? CHUNK_SIZE
    const chunks = Math.ceil(file.size / chunkSize)
    if (
      !Number.isSafeInteger(chunkSize) ||
      chunkSize <= 0 ||
      (detail.total_chunks != null && detail.total_chunks !== chunks)
    ) {
      throw new Error(initFailed)
    }
    const uploaded = new Set(detail.uploaded_chunks ?? [])
    for (const index of uploaded) {
      if (Number.isInteger(index) && index >= 0 && index < chunks) {
        completedBytes += Math.min(chunkSize, file.size - index * chunkSize)
      }
    }
    const reportProgress = (loaded: number) => {
      if (signal?.aborted) return
      options.onProgress?.({
        loaded,
        total: file.size,
        percentage: Math.min(Math.round((loaded * 100) / file.size), 99)
      })
    }
    if (completedBytes) reportProgress(completedBytes)
    for (let index = 0; index < chunks; index++) {
      if (uploaded.has(index)) continue
      signal?.throwIfAborted()
      const start = index * chunkSize
      const chunk = file.slice(start, start + chunkSize, file.type)
      const before = completedBytes
      const response = await FileService.uploadChunk(
        uploadId,
        index,
        chunk,
        ({ loaded }) => reportProgress(before + Math.min(loaded, chunk.size)),
        signal
      )
      if (response.code !== 200) {
        failureCode = response.code
        throw new Error(messages?.chunkFailed?.(index) || `Chunk upload failed: ${index}`)
      }
      completedBytes += chunk.size
    }

    // 合并会发布分享，不要让 DELETE 和 complete 竞争。
    signal?.throwIfAborted()
    completing = true
    options.onCompleting?.()
    const response = await FileService.completeChunkUpload(uploadId, {
      expire_value: options.expireValue,
      expire_style: options.expire_style
    })
    if (response.code !== 200) {
      failureCode = response.code
      throw new Error(messages?.completeFailed || 'Complete chunk upload failed')
    }
    return response
  } catch (error) {
    const status = failureCode ?? (error as { response?: { status?: number } })?.response?.status
    // 已完成、已失效或合并结果未知时，不对可能已发布的分享发删除请求。
    if (status === 404 || status === 409 || (completing && !status)) throw error
    const transient = !status || status === 408 || status === 429 || status >= 500
    if (!signal?.aborted && completedBytes > 0 && transient) {
      options.onResumable?.(uploadId)
    } else {
      await FileService.cancelChunkUpload(uploadId).catch(() => {})
    }
    throw error
  }
}
