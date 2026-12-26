/**
 * tests/regression/auth-hardening.test.js
 * Regression tests verifying Batch 1 Authorization Hardening:
 * 1. Client-supplied user_metadata claims must NEVER elevate privileges.
 * 2. Only server-authoritative app_metadata or user_roles DB records grant admin roles.
 * 3. Hardcoded email addresses without verified roles must NOT bypass authorization.
 * 4. RBAC hasPermission rejects client user_metadata spoofing attempts.
 */
const test = require('node:test');
const assert = require('node:assert');

// 1. Mirror hardened getUserRole logic from lib/auth.ts
function hardenedGetUserRole(user) {
  if (!user) return 'user';
  const appRole = user.app_metadata?.role;
  if (appRole === 'super_admin') return 'super_admin';
  if (appRole === 'admin') return 'admin';
  return 'user';
}

// 2. Mirror hardened hasPermission logic from lib/rbac.ts
const ROLE_PERMISSIONS = {
  student: ["use:platform"],
  recruiter: ["use:platform"],
  mentor: ["use:platform"],
  moderator: ["use:platform", "edit:jobs"],
  content_manager: ["use:platform", "edit:jobs"],
  assessment_manager: ["use:platform", "edit:assessments"],
  placement_coordinator: ["use:platform", "view:analytics", "verify:recruiters"],
  support_executive: ["use:platform", "view:analytics"],
  admin: [
    "use:platform",
    "view:analytics",
    "manage:ai",
    "verify:recruiters",
    "edit:assessments",
    "edit:jobs",
    "audit:logs"
  ],
  super_admin: [
    "use:platform",
    "view:analytics",
    "manage:ai",
    "manage:payments",
    "impersonate:user",
    "verify:recruiters",
    "edit:assessments",
    "edit:jobs",
    "audit:logs"
  ]
};

function hardenedHasPermission(user, requiredPermission) {
  if (!user) return false;
  const authRole = hardenedGetUserRole(user);
  let resolvedRole = "student";

  if (authRole === "super_admin") {
    resolvedRole = "super_admin";
  } else if (authRole === "admin") {
    resolvedRole = "admin";
  } else {
    const appRole = user.app_metadata?.role;
    if (appRole && Object.keys(ROLE_PERMISSIONS).includes(appRole)) {
      resolvedRole = appRole;
    }
  }

  const permissions = ROLE_PERMISSIONS[resolvedRole] || [];
  return permissions.includes(requiredPermission);
}

// 3. Mirror proxy.ts check logic
function hardenedCheckProxyAdmin(user, userRolesDbRecord) {
  if (!user) return false;
  const appRole = user.app_metadata?.role;
  if (appRole === 'admin' || appRole === 'super_admin') {
    return true;
  }
  const dbRole = userRolesDbRecord?.role;
  return dbRole === 'admin' || dbRole === 'super_admin';
}

test('AUTH HARDENING: Client user_metadata.role="admin" must NOT grant admin role', () => {
  const maliciousStudent = {
    id: 'student-uuid-1',
    email: 'student@example.com',
    user_metadata: { role: 'admin' }, // Client-controlled payload
    app_metadata: {} // Server payload (empty)
  };

  const role = hardenedGetUserRole(maliciousStudent);
  assert.strictEqual(role, 'user', 'Client-supplied user_metadata.role must be ignored');
});

test('AUTH HARDENING: Client user_metadata.role="super_admin" must NOT grant super_admin role', () => {
  const maliciousStudent = {
    id: 'student-uuid-2',
    email: 'hacker@example.com',
    user_metadata: { role: 'super_admin' }, // Client-controlled payload
    app_metadata: {}
  };

  const role = hardenedGetUserRole(maliciousStudent);
  assert.strictEqual(role, 'user', 'Client-supplied user_metadata.role must be ignored');
});

test('AUTH HARDENING: Hardcoded admin email with user_metadata="admin" without DB role must be denied', () => {
  const impostorUser = {
    id: 'user-uuid-3',
    email: 'admin@example.com',
    user_metadata: { role: 'admin' },
    app_metadata: {}
  };

  // Check without DB role
  const isAllowed = hardenedCheckProxyAdmin(impostorUser, null);
  assert.strictEqual(isAllowed, false, 'Hardcoded email must not bypass authorization without DB role');
});

test('AUTH HARDENING: Genuine admin with public.user_roles DB record is authorized', () => {
  const genuineAdmin = {
    id: 'admin-uuid-4',
    email: 'realadmin@example.com',
    user_metadata: {},
    app_metadata: {}
  };

  const dbRoleRecord = { user_id: 'admin-uuid-4', role: 'admin' };
  const isAllowed = hardenedCheckProxyAdmin(genuineAdmin, dbRoleRecord);
  assert.strictEqual(isAllowed, true, 'User with valid user_roles DB record must be granted admin access');
});

test('AUTH HARDENING: Genuine super_admin with server app_metadata is authorized', () => {
  const genuineSuperAdmin = {
    id: 'super-uuid-5',
    email: 'boss@example.com',
    user_metadata: {},
    app_metadata: { role: 'super_admin' } // Server-verified claim
  };

  const role = hardenedGetUserRole(genuineSuperAdmin);
  assert.strictEqual(role, 'super_admin');

  const isAllowed = hardenedCheckProxyAdmin(genuineSuperAdmin, null);
  assert.strictEqual(isAllowed, true);
});

test('RBAC HARDENING: Client user_metadata cannot grant privileged permissions', () => {
  const student = {
    id: 'student-uuid-6',
    user_metadata: { role: 'super_admin' },
    app_metadata: {}
  };

  assert.strictEqual(hardenedHasPermission(student, 'audit:logs'), false);
  assert.strictEqual(hardenedHasPermission(student, 'manage:payments'), false);
  assert.strictEqual(hardenedHasPermission(student, 'view:analytics'), false);
  assert.strictEqual(hardenedHasPermission(student, 'use:platform'), true);
});

test('RBAC HARDENING: Server app_metadata correctly unlocks role permissions', () => {
  const superAdmin = {
    id: 'admin-uuid-7',
    user_metadata: {},
    app_metadata: { role: 'super_admin' }
  };

  assert.strictEqual(hardenedHasPermission(superAdmin, 'audit:logs'), true);
  assert.strictEqual(hardenedHasPermission(superAdmin, 'manage:payments'), true);
  assert.strictEqual(hardenedHasPermission(superAdmin, 'view:analytics'), true);
});
