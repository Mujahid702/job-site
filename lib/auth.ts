import { NextResponse } from 'next/server'
import { User } from '@supabase/supabase-js'

/**
 * Resolves user role strictly from server-authoritative claims.
 * NEVER trust user.user_metadata, which is client-writable via Supabase client SDK.
 */
export function getUserRole(user: User): 'super_admin' | 'admin' | 'user' {
  // 1. Check server-authoritative app_metadata (set only by Supabase admin/service role)
  const appRole = (user.app_metadata as Record<string, any> | undefined)?.role
  if (appRole === 'super_admin') {
    return 'super_admin'
  }
  if (appRole === 'admin') {
    return 'admin'
  }

  return 'user'
}

/**
 * Checks whether the given user is an admin or super_admin.
 * Strictly verifies against server-side app_metadata or the authoritative public.user_roles DB table.
 */
export async function isAdmin(user: User): Promise<boolean> {
  try {
    const trustedRole = getUserRole(user);
    if (trustedRole === 'admin' || trustedRole === 'super_admin') {
      return true;
    }

    const { createClient } = await import('@/lib/supabase/server')
    const supabase = await createClient()
    const { data: roleRecord } = await supabase
      .from('user_roles')
      .select('role')
      .eq('user_id', user.id)
      .maybeSingle()
    const role = roleRecord?.role
    return role === 'admin' || role === 'super_admin'
  } catch {
    return false
  }
}

/**
 * Checks whether the given user is a super_admin.
 * Strictly verifies against server-side app_metadata or the authoritative public.user_roles DB table.
 */
export async function isSuperAdmin(user: User): Promise<boolean> {
  try {
    const trustedRole = getUserRole(user);
    if (trustedRole === 'super_admin') {
      return true;
    }

    const { createClient } = await import('@/lib/supabase/server')
    const supabase = await createClient()
    const { data: roleRecord } = await supabase
      .from('user_roles')
      .select('role')
      .eq('user_id', user.id)
      .maybeSingle()
    const role = roleRecord?.role
    return role === 'super_admin'
  } catch {
    return false
  }
}

export interface VerifyAuthResult {
  authenticated: boolean
  authorized: boolean
  response: NextResponse | null
  user: User | null
}

/**
 * Verifies that the incoming request has an authenticated session and an authoritative admin role.
 * Rejects any unverified, client-supplied user_metadata claims.
 */
export async function verifyAdmin(): Promise<VerifyAuthResult> {
  try {
    const { createClient } = await import('@/lib/supabase/server')
    const supabase = await createClient()
    const {
      data: { user },
      error,
    } = await supabase.auth.getUser()

    if (error || !user) {
      return {
        authenticated: false,
        authorized: false,
        response: NextResponse.json(
          { success: false, message: 'Unauthorized. Session expired or missing.' },
          { status: 401 }
        ),
        user: null,
      }
    }

    // 1. Check server-authoritative app_metadata (never client-writable user_metadata)
    const trustedRole = getUserRole(user);
    if (trustedRole === 'admin' || trustedRole === 'super_admin') {
      return {
        authenticated: true,
        authorized: true,
        response: null,
        user,
      }
    }

    // 2. Authoritative database user_roles table lookup
    const { data: roleRecord } = await supabase
      .from('user_roles')
      .select('role')
      .eq('user_id', user.id)
      .maybeSingle()
    const role = roleRecord?.role

    if (role !== 'admin' && role !== 'super_admin') {
      return {
        authenticated: true,
        authorized: false,
        response: NextResponse.json(
          { success: false, message: 'Forbidden. Admin role required.' },
          { status: 403 }
        ),
        user,
      }
    }

    return {
      authenticated: true,
      authorized: true,
      response: null,
      user,
    }
  } catch (err) {
    return {
      authenticated: false,
      authorized: false,
      response: NextResponse.json(
        { success: false, message: 'Unauthorized. Error verifying session.' },
        { status: 401 }
      ),
      user: null,
    }
  }
}
