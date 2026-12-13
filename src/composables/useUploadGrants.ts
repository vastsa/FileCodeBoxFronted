import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { ConfigService, UploadGrantService } from '@/services'
import { useAlertStore } from '@/stores/alertStore'
import type { CreatedUploadGrant, UploadGrantItem } from '@/types'
import { copyToClipboard } from '@/utils/clipboard'
import { getErrorMessage } from '@/utils/common'
import { buildUploadGrantUrl } from '@/utils/share-url'
import { UPLOAD_GRANT_TTL_MAX, UPLOAD_GRANT_TTL_MIN } from '@/utils/upload-grant'

export function useUploadGrants() {
  const { t } = useI18n()
  const alertStore = useAlertStore()

  const grants = ref<UploadGrantItem[]>([])
  const isLoading = ref(false)
  const isCreating = ref(false)
  const deletingId = ref<number | null>(null)
  const createdGrant = ref<CreatedUploadGrant | null>(null)
  const guestUploadOpen = ref<boolean | null>(null)

  const expiresIn = ref(86400)
  const maxUses = ref(1)
  const note = ref('')

  const loadGrants = async () => {
    isLoading.value = true
    try {
      const [grantsResponse, configResponse] = await Promise.all([
        UploadGrantService.list(),
        ConfigService.getConfig().catch(() => null)
      ])
      if (grantsResponse.code !== 200 || !Array.isArray(grantsResponse.detail)) {
        throw new Error(t('admin.uploadGrants.loadFailed'))
      }
      grants.value = grantsResponse.detail
      if (configResponse?.code === 200 && configResponse.detail) {
        guestUploadOpen.value = configResponse.detail.open_upload !== 0
      }
    } catch (error) {
      alertStore.showAlert(getErrorMessage(error, t('admin.uploadGrants.loadFailed')), 'error')
    } finally {
      isLoading.value = false
    }
  }

  const createGrant = async () => {
    if (isCreating.value) return
    const ttl = Math.trunc(Number(expiresIn.value))
    const uses = Math.trunc(Number(maxUses.value))
    if (!Number.isFinite(ttl) || ttl < UPLOAD_GRANT_TTL_MIN || ttl > UPLOAD_GRANT_TTL_MAX) {
      alertStore.showAlert(t('admin.uploadGrants.invalidTtl'), 'error')
      return
    }
    if (!Number.isFinite(uses) || uses < 1) {
      alertStore.showAlert(t('admin.uploadGrants.invalidMaxUses'), 'error')
      return
    }

    isCreating.value = true
    try {
      const response = await UploadGrantService.create({
        expires_in: ttl,
        max_uses: uses,
        note: note.value.trim().slice(0, 100)
      })
      if (response.code !== 200 || !response.detail) {
        throw new Error(t('admin.uploadGrants.createFailed'))
      }
      createdGrant.value = response.detail
      const { code: _omit, ...listItem } = response.detail
      void _omit
      grants.value = [listItem, ...grants.value]
      note.value = ''
      alertStore.showAlert(t('admin.uploadGrants.createSuccess'), 'success')
    } catch (error) {
      alertStore.showAlert(getErrorMessage(error, t('admin.uploadGrants.createFailed')), 'error')
    } finally {
      isCreating.value = false
    }
  }

  const revokeGrant = async (grantId: number) => {
    if (deletingId.value !== null) return
    deletingId.value = grantId
    try {
      const response = await UploadGrantService.remove(grantId)
      if (response.code !== 200) {
        throw new Error(t('admin.uploadGrants.revokeFailed'))
      }
      grants.value = grants.value.filter((item) => item.id !== grantId)
      if (createdGrant.value?.id === grantId) {
        createdGrant.value = null
      }
      alertStore.showAlert(t('admin.uploadGrants.revokeSuccess'), 'success')
    } catch (error) {
      alertStore.showAlert(getErrorMessage(error, t('admin.uploadGrants.revokeFailed')), 'error')
    } finally {
      deletingId.value = null
    }
  }

  const dismissCreatedGrant = () => {
    createdGrant.value = null
  }

  const copyGrantCode = (code: string) =>
    copyToClipboard(code, {
      successMsg: t('admin.uploadGrants.copyCodeSuccess'),
      errorMsg: t('admin.uploadGrants.copyFailed'),
      notify: (message, type) => alertStore.showAlert(message, type)
    })

  const copyGrantLink = (code: string) =>
    copyToClipboard(buildUploadGrantUrl(code), {
      successMsg: t('admin.uploadGrants.copyLinkSuccess'),
      errorMsg: t('admin.uploadGrants.copyFailed'),
      notify: (message, type) => alertStore.showAlert(message, type)
    })

  const getGrantLink = (code: string) => buildUploadGrantUrl(code)

  return {
    grants,
    isLoading,
    isCreating,
    deletingId,
    createdGrant,
    guestUploadOpen,
    expiresIn,
    maxUses,
    note,
    loadGrants,
    createGrant,
    revokeGrant,
    dismissCreatedGrant,
    copyGrantCode,
    copyGrantLink,
    getGrantLink
  }
}
