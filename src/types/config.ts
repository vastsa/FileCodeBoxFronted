export interface SystemConfig {
  name: string
  description?: string
  allowed_file_types: string[]
  notify_title?: string
  notify_content?: string
}

export interface ThemeChoice {
  key: string
  name: string
  author: string
  version: string
}

export interface PublicConfigMeta {
  version?: string
  api?: Record<string, string>
  features?: Record<string, unknown>
  limits?: Record<string, unknown>
}

export interface PublicConfigPayload {
  config: Partial<ConfigState>
  meta?: PublicConfigMeta
}

type StorageSecret = 's3_secret_access_key' | 'aws_session_token' | 'webdav_password' | 'onedrive_password'

type SecretFlags = Partial<Record<`has_${StorageSecret}` | `clear_${StorageSecret}`, boolean>>

export interface ConfigState extends SecretFlags {
  onedrive_password?: string
  name: string
  description: string
  file_storage: string
  themes_choices: ThemeChoice[]
  expire_style: string[]
  code_generate_type: 'number' | 'secret'
  admin_session_expire: number
  admin_token: string
  robots_text: string
  keywords: string
  notify_title: string
  notify_content: string
  open_upload: number
  upload_size: number
  allowed_file_types: string[]
  storage_path: string
  storage_limit: number
  upload_minute: number
  max_save_seconds: number
  mcp_require_token: number
  opacity: number
  enable_chunk: number
  s3_access_key_id: string
  background: string
  show_admin_addr: number
  page_explain: string
  s3_secret_access_key: string
  aws_session_token: string
  s3_signature_version: string
  s3_addressing_style: string
  s3_region_name: string
  s3_bucket_name: string
  s3_endpoint_url: string
  s3_hostname: string
  upload_count: number
  error_minute: number
  error_count: number
  s3_proxy: number
  themes_select: string
  webdav_url: string
  webdav_username: string
  webdav_password: string
}
