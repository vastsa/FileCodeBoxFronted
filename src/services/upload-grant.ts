import api from './client'
import type {
  ApiResponse,
  CreatedUploadGrant,
  CreateUploadGrantRequest,
  UploadGrantItem
} from '@/types'

export class UploadGrantService {
  static async list(): Promise<ApiResponse<UploadGrantItem[]>> {
    return api.get('/admin/upload-grants')
  }

  static async create(
    payload: CreateUploadGrantRequest
  ): Promise<ApiResponse<CreatedUploadGrant>> {
    return api.post('/admin/upload-grants', payload)
  }

  static async remove(grantId: number): Promise<ApiResponse> {
    return api.delete(`/admin/upload-grants/${grantId}`)
  }
}
