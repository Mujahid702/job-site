import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { getSafeRedirectPath } from '@/lib/security/redirect'

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url)
  const code = searchParams.get('code')
  const safeNext = getSafeRedirectPath(searchParams.get('next'), origin, '/auth/verified')

  if (code) {
    const supabase = await createClient()
    const { error } = await supabase.auth.exchangeCodeForSession(code)
    if (!error) {
      return NextResponse.redirect(`${origin}${safeNext}`)
    } else {
      return NextResponse.redirect(`${origin}/auth/verified?already=true`)
    }
  }

  return NextResponse.redirect(`${origin}/auth/auth-code-error`)
}
