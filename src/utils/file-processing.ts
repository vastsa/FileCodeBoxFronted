import SparkMD5 from 'spark-md5'

const HASH_CHUNK_SIZE = 5 * 1024 * 1024

type JSZipConstructor = typeof import('jszip')
type JSZipModule = JSZipConstructor & {
  default?: JSZipConstructor
}

let jsZipLoader: Promise<JSZipConstructor> | null = null

const loadJSZip = async () => {
  jsZipLoader ??= import('jszip').then((module) => {
    const normalizedModule = module as unknown as JSZipModule
    return normalizedModule.default ?? normalizedModule
  })
  return jsZipLoader
}

// 只在开始分片上传时计算一次。读取失败必须停止，不能以元数据或抽样替代文件内容。
export const calculateFileHash = async (
  file: File,
  signal?: AbortSignal
): Promise<`md5:${string}`> => {
  const hash = new SparkMD5.ArrayBuffer()
  for (let offset = 0; offset < file.size; offset += HASH_CHUNK_SIZE) {
    signal?.throwIfAborted()
    const buffer = await file.slice(offset, offset + HASH_CHUNK_SIZE).arrayBuffer()
    signal?.throwIfAborted()
    hash.append(buffer)
  }
  return `md5:${hash.end()}`
}

export const packFilesAsZip = async (files: File[]): Promise<File> => {
  const JSZip = await loadJSZip()
  const zip = new JSZip()
  // Reserve original names so a generated suffix never steals another file's name.
  const reservedNames = new Set(files.map((file) => file.name))
  const addedNames = new Set<string>()
  const nextSuffix = new Map<string, number>()
  // 续传时，同一批文件的 ZIP 名称和条目时间必须稳定。
  let latestModified = 0
  for (const file of files) {
    let entryName = file.name
    if (addedNames.has(entryName)) {
      const dot = entryName.lastIndexOf('.')
      const stem = dot > 0 ? entryName.slice(0, dot) : entryName
      const extension = dot > 0 ? entryName.slice(dot) : ''
      let suffix = nextSuffix.get(file.name) ?? 2
      do {
        entryName = `${stem} (${suffix++})${extension}`
      } while (reservedNames.has(entryName) || addedNames.has(entryName))
      nextSuffix.set(file.name, suffix)
    }
    addedNames.add(entryName)
    latestModified = Math.max(latestModified, file.lastModified)
    zip.file(entryName, file, { date: new Date(file.lastModified) })
  }
  const blob = await zip.generateAsync({
    type: 'blob',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 }
  })
  return new File([blob], `files_${latestModified}.zip`, { type: 'application/zip' })
}
