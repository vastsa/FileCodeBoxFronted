export interface AdminUser {
  id: string
  username: string
  token: string
  token_type?: string
  expires_at: number
  expires_in?: number
}

export interface UploadGrantItem {
  id: number
  code_hint: string
  note: string
  expires_at: string
  max_uses: number
  used_count: number
  created_at: string
  is_active: boolean
}

export interface CreatedUploadGrant extends UploadGrantItem {
  code: string
}

export interface CreateUploadGrantRequest {
  expires_in: number
  max_uses: number
  note: string
}
