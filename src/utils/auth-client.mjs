import { authConfig } from '../config/auth.mjs'
import { createAuthClient } from './supabase-auth.mjs'

let client = null

// One client per page, so concurrent calls share a single token refresh.
export function authClient () {
  if (!client) {
    // `npm run dev` serves the local Supabase from this same origin.
    const localKey = process.env.LOCAL_SUPABASE_KEY
    client = createAuthClient({
      url: localKey ? window.location.origin : authConfig.supabaseUrl,
      key: localKey || authConfig.supabasePublishableKey,
      fetch: window.fetch.bind(window),
      storage: window.localStorage,
      crypto: window.crypto
    })
  }
  return client
}
