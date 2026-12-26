import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { getCurrentTenant } from '@/lib/tenant';
import { isSuperAdmin } from '@/lib/auth';

/**
 * POST /api/developer/grant-admin
 * Strictly guarded internal endpoint. Disabled in production.
 * In non-production environments, requires active, authenticated super_admin session.
 */
export async function POST(request: Request) {
  try {
    const tenant = getCurrentTenant();

    // 1. Strictly disabled in production
    if (tenant === 'prod' || process.env.NODE_ENV === 'production') {
      return NextResponse.json(
        { success: false, message: 'Endpoint disabled in production environment.' },
        { status: 404 }
      );
    }

    // 2. In non-production environments, require authenticated session
    const supabase = await createClient();
    const {
      data: { user: currentUser },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !currentUser) {
      return NextResponse.json(
        { success: false, message: 'Unauthorized. Authentication session required.' },
        { status: 401 }
      );
    }

    // 3. Caller MUST hold super_admin role verified via user_roles / server app_metadata
    const callerIsSuperAdmin = await isSuperAdmin(currentUser);
    if (!callerIsSuperAdmin) {
      return NextResponse.json(
        { success: false, message: 'Forbidden. Super Admin privileges required.' },
        { status: 403 }
      );
    }

    const body = await request.json().catch(() => ({}));
    const targetUserId = body.userId;
    const requestedRole = body.role || 'admin';

    if (!targetUserId) {
      return NextResponse.json(
        { success: false, message: 'Missing target userId parameter in request body.' },
        { status: 400 }
      );
    }

    if (!['admin', 'super_admin', 'user'].includes(requestedRole)) {
      return NextResponse.json(
        { success: false, message: `Invalid role "${requestedRole}". Valid options: admin, super_admin, user.` },
        { status: 400 }
      );
    }

    // Upsert into user_roles table
    const { error: dbError } = await supabase
      .from('user_roles')
      .upsert({
        user_id: targetUserId,
        role: requestedRole,
        updated_at: new Date().toISOString()
      }, { onConflict: 'user_id' });

    if (dbError) {
      return NextResponse.json(
        { success: false, message: `Database error: ${dbError.message}` },
        { status: 500 }
      );
    }

    return NextResponse.json({
      success: true,
      message: `User (${targetUserId}) assigned "${requestedRole}" role.`,
      tenant,
      role: requestedRole
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, message: err?.message || 'Server error' },
      { status: 500 }
    );
  }
}
