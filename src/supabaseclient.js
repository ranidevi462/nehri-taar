import { createClient } from '@supabase/supabase-js'

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY

// Main client for logged-in user
export const supabase = createClient(supabaseUrl, supabaseAnonKey)

// Secondary client without session persistence so Admin can create staff users without getting logged out
export const adminAuthClient = createClient(supabaseUrl, supabaseAnonKey, {
  auth: { persistSession: false, autoRefreshToken: false }
})

export const toInternalEmail = (loginId) => `${loginId.trim().toLowerCase()}@nehritaar.gov.in`