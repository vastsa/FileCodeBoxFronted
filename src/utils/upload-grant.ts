import type { UploadGrantItem } from '@/types'

export const UPLOAD_GRANT_HEADER = 'X-Upload-Grant'
export const UPLOAD_GRANT_TTL_MIN = 60
export const UPLOAD_GRANT_TTL_MAX = 30 * 24 * 3600

const UPLOAD_GRANT_PATH_PREFIXES = [
  '/share/text',
  '/share/file',
  '/chunk/upload',
  '/presign/upload',
  '/api/presign/upload'
]

export function isUploadGrantRequestPath(url?: string): boolean {
  if (!url) return false
  let pathname = url.split('?')[0] || ''
  const lower = pathname.toLowerCase()
  if (lower.startsWith('http://') || lower.startsWith('https://')) {
    try {
      pathname = new URL(pathname).pathname
    } catch {
      return false
    }
  }
  const normalized = pathname.startsWith('/') ? pathname : `/${pathname}`
  return UPLOAD_GRANT_PATH_PREFIXES.some(
    (prefix) => normalized === prefix || normalized.startsWith(`${prefix}/`)
  )
}

export function formatUploadGrantHint(code: string): string {
  const trimmed = code.trim()
  if (trimmed.length <= 8) return trimmed
  return `${trimmed.slice(0, 4)}...${trimmed.slice(-4)}`
}

export type UploadGrantStatus = 'active' | 'exhausted' | 'expired'

export function getUploadGrantStatus(
  grant: Pick<UploadGrantItem, 'is_active' | 'used_count' | 'max_uses'>
): UploadGrantStatus {
  if (grant.is_active) return 'active'
  if (grant.used_count >= grant.max_uses) return 'exhausted'
  return 'expired'
}
