import { AuthService } from '@/services'
import { useAdminStore } from '@/stores/adminStore'

export function useAdminSession() {
  const adminStore = useAdminStore()

  const verifySession = async () => {
    if (!adminStore.hasToken) return false

    try {
      const response = await AuthService.verifyToken()
      if (response.code === 200 && response.detail?.token) {
        adminStore.login(response.detail)
        return true
      }
    } catch {
      // Verification failures fall through to clear the local session below.
    }

    adminStore.logout()
    return false
  }

  const logout = async () => {
    try {
      await AuthService.logout()
    } catch {
      // Remote revocation is best effort; let the layout finish navigating to login.
    } finally {
      adminStore.logout()
    }
  }

  return {
    verifySession,
    logout
  }
}
