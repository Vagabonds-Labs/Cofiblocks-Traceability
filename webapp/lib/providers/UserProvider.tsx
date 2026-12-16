'use client'

import { createContext, useContext, useEffect, useRef } from 'react'
import { useUserData, useAuthWatcher, useWalletWatcher } from '@/services/auth'
import type { User } from '@/services/auth/types'

interface UserContextType {
  user: User | null
  loading: boolean
  error: string | null
  refreshUser: () => Promise<void>
}

const UserContext = createContext<UserContextType | null>(null)

export function useUser() {
  const ctx = useContext(UserContext)
  if (!ctx) throw new Error('useUser must be used within a UserProvider')
  return ctx
}

export function UserProvider({ children }: { children: React.ReactNode }) {
  const { user, loading, error, loadUser, syncUser, clearUser } = useUserData();

  useAuthWatcher(loadUser, clearUser);
  useWalletWatcher(user, clearUser);
  useSyncOnReturn(syncUser);

  return (
    <UserContext.Provider value={{ user, loading, error, refreshUser: loadUser }}>
      {children}
    </UserContext.Provider>
  );
}


/**
 * Reloads the user when the person comes back to the tab or the app, at most
 * every 20 seconds, so a role an admin just assigned shows up without
 * reloading the page.
 */
function useSyncOnReturn(sync: () => Promise<void>) {
  const last = useRef(0)
  useEffect(() => {
    const onReturn = () => {
      if (document.visibilityState !== 'visible') return
      if (Date.now() - last.current < 20_000) return
      last.current = Date.now()
      void sync()
    }
    document.addEventListener('visibilitychange', onReturn)
    window.addEventListener('focus', onReturn)
    return () => {
      document.removeEventListener('visibilitychange', onReturn)
      window.removeEventListener('focus', onReturn)
    }
  }, [sync])
}
