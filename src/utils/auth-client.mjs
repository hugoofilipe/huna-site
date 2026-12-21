import { authConfig } from '../config/auth.mjs'
import { createAuthClient } from './supabase-auth.mjs'

let client = null

// One client per page, so concurrent calls share a single token refresh.
export function authClient () {
  if (!client) {
    client = createAuthClient({
      url: authConfig.supabaseUrl,
      key: authConfig.supabasePublishableKey,
      fetch: window.fetch.bind(window),
      storage: window.localStorage,
      crypto: window.crypto
    })
  }
  return client
}
