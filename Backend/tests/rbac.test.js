import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import mongoose from 'mongoose';
import app from '../src/app.js';
import { connectDatabase, disconnectDatabase } from '../src/config/database.js';
import { DEFAULT_ROLE_NAMES } from '../src/constants/permissions.js';
import { Branch } from '../src/modules/branches/branch.model.js';
import { Permission } from '../src/modules/permissions/permission.model.js';
import {
  assignPermissionToRole,
  replacePermissionsForRole,
  seedDefaultRolesForTenant,
} from '../src/modules/permissions/permission.service.js';
import { Role } from '../src/modules/roles/role.model.js';
import { Tenant } from '../src/modules/tenants/tenant.model.js';
import { User } from '../src/modules/users/user.model.js';

let server;
let baseUrl;

const ctx = {};

async function apiRequest(path, { method = 'GET', token = null, body = null } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== null) headers['Content-Type'] = 'application/json';

  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: body !== null ? JSON.stringify(body) : undefined,
  });

  const text = await response.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = { raw: text };
  }

  return { status: response.status, body: json, rawText: text };
}

function assertNoPasswordLeak(payload) {
  const serialized = JSON.stringify(payload);
  assert.equal(serialized.includes('$2a$'), false, 'Response leaked bcrypt hash ($2a$)');
  assert.equal(serialized.includes('$2b$'), false, 'Response leaked bcrypt hash ($2b$)');
  assert.equal(serialized.includes('"password"'), false, 'Response contained password key');
  assert.equal(serialized.includes('"token_version"'), false, 'Response leaked token_version');
}

describe('TravelPro Backend RBAC Integration Suite (All 18 Scenarios)', () => {
  before(async () => {
    process.env.NODE_ENV = 'test';
    process.env.JWT_SECRET = process.env.JWT_SECRET || 'test_jwt_secret_travelpro_2026';
    process.env.JWT_EXPIRES_IN = '1d';
    const uri = process.env.TEST_MONGODB_URI || 'mongodb://127.0.0.1:27017/travelpro_rbac_test';
    await connectDatabase(uri);

    await Promise.all([
      Permission.deleteMany({}),
      User.deleteMany({}),
      Role.deleteMany({}),
      Branch.deleteMany({}),
      Tenant.deleteMany({}),
    ]);

    // Ensure indexes are built
    await Promise.all([
      Tenant.syncIndexes(),
      Branch.syncIndexes(),
      Role.syncIndexes(),
      Permission.syncIndexes(),
      User.syncIndexes(),
    ]);

    // Seed Tenant A (Active)
    ctx.tenantA = await Tenant.create({
      tenant_code: 'TENANTA',
      tenant_name: 'Tenant A Travels',
      owner_name: 'Alice Owner',
      email: 'alice@tenanta.com',
      status: 'active',
    });

    // Seed Tenant B (Active)
    ctx.tenantB = await Tenant.create({
      tenant_code: 'TENANTB',
      tenant_name: 'Tenant B Travels',
      owner_name: 'Bob Owner',
      email: 'bob@tenantb.com',
      status: 'active',
    });

    // Seed Tenant C (Inactive)
    ctx.tenantC = await Tenant.create({
      tenant_code: 'TENANTC',
      tenant_name: 'Tenant C Inactive',
      owner_name: 'Charlie Owner',
      email: 'charlie@tenantc.com',
      status: 'inactive',
    });

    // Seed Branches
    ctx.branchA1 = await Branch.create({
      tenant_id: ctx.tenantA._id,
      branch_code: 'JAI',
      branch_name: 'Jaipur HQ',
      city: 'Jaipur',
      status: 'active',
    });
    ctx.branchA2 = await Branch.create({
      tenant_id: ctx.tenantA._id,
      branch_code: 'UDR',
      branch_name: 'Udaipur Branch',
      city: 'Udaipur',
      status: 'active',
    });
    ctx.branchB1 = await Branch.create({
      tenant_id: ctx.tenantB._id,
      branch_code: 'BOM',
      branch_name: 'Mumbai HQ',
      city: 'Mumbai',
      status: 'active',
    });

    // Provision default roles idempotently for all tenants
    ctx.rolesA = await seedDefaultRolesForTenant(ctx.tenantA._id);
    // Test idempotency by running again
    await seedDefaultRolesForTenant(ctx.tenantA._id);
    ctx.rolesB = await seedDefaultRolesForTenant(ctx.tenantB._id);
    ctx.rolesC = await seedDefaultRolesForTenant(ctx.tenantC._id);

    // Create users
    ctx.adminA = await User.create({
      tenant_id: ctx.tenantA._id,
      branch_id: null,
      role_id: ctx.rolesA[DEFAULT_ROLE_NAMES.TENANT_ADMIN]._id,
      full_name: 'Alice Admin',
      email: 'admin@tenanta.com',
      password: 'Password@123',
      status: 'active',
    });

    ctx.managerA1 = await User.create({
      tenant_id: ctx.tenantA._id,
      branch_id: ctx.branchA1._id,
      role_id: ctx.rolesA[DEFAULT_ROLE_NAMES.BRANCH_MANAGER]._id,
      full_name: 'Jaipur Manager',
      email: 'manager@tenanta.com',
      password: 'Password@123',
      status: 'active',
    });

    ctx.execA1 = await User.create({
      tenant_id: ctx.tenantA._id,
      branch_id: ctx.branchA1._id,
      role_id: ctx.rolesA[DEFAULT_ROLE_NAMES.TRAVEL_EXECUTIVE]._id,
      full_name: 'Travel Exec A',
      email: 'exec@tenanta.com',
      password: 'Password@123',
      status: 'active',
    });

    ctx.inactiveUserA = await User.create({
      tenant_id: ctx.tenantA._id,
      branch_id: ctx.branchA1._id,
      role_id: ctx.rolesA[DEFAULT_ROLE_NAMES.TRAVEL_EXECUTIVE]._id,
      full_name: 'Inactive User A',
      email: 'inactive@tenanta.com',
      password: 'Password@123',
      status: 'inactive',
    });

    ctx.adminB = await User.create({
      tenant_id: ctx.tenantB._id,
      branch_id: null,
      role_id: ctx.rolesB[DEFAULT_ROLE_NAMES.TENANT_ADMIN]._id,
      full_name: 'Bob Admin',
      email: 'admin@tenantb.com',
      password: 'Password@123',
      status: 'active',
    });

    ctx.adminC = await User.create({
      tenant_id: ctx.tenantC._id,
      branch_id: null,
      role_id: ctx.rolesC[DEFAULT_ROLE_NAMES.TENANT_ADMIN]._id,
      full_name: 'Charlie Admin',
      email: 'admin@tenantc.com',
      password: 'Password@123',
      status: 'active',
    });

    server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const addr = server.address();
    baseUrl = `http://127.0.0.1:${addr.port}/api`;
  });

  after(async () => {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    await disconnectDatabase();
  });

  it('0. Idempotent default role seeding creates exact 4 roles without duplicates', async () => {
    const roleCount = await Role.countDocuments({ tenant_id: ctx.tenantA._id });
    assert.equal(roleCount, 4);
    assert.ok(ctx.tenantA.tenant_id);
    assert.equal(String(ctx.tenantA.tenant_id), String(ctx.tenantA._id));
  });

  it('1 & 17. Tenant login with valid credentials succeeds and never returns password hash', async () => {
    const resA = await apiRequest('/auth/login', {
      method: 'POST',
      body: { tenant_code: 'TENANTA', email: 'admin@tenanta.com', password: 'Password@123' },
    });
    assert.equal(resA.status, 200);
    assert.equal(resA.body.success, true);
    assert.ok(resA.body.data.token);
    assert.equal(resA.body.data.tenant.tenant_id, String(ctx.tenantA._id));
    assert.equal(resA.body.data.user.user_id, String(ctx.adminA._id));
    assert.equal(resA.body.data.role.role_name, DEFAULT_ROLE_NAMES.TENANT_ADMIN);
    assert.ok(resA.body.data.permissions.includes('administration.manage_users'));
    assertNoPasswordLeak(resA.body);
    ctx.tokenAdminA = resA.body.data.token;

    const resMgr = await apiRequest('/auth/login', {
      method: 'POST',
      body: { tenant_code: 'TENANTA', email: 'manager@tenanta.com', password: 'Password@123' },
    });
    assert.equal(resMgr.status, 200);
    assertNoPasswordLeak(resMgr.body);
    ctx.tokenMgrA1 = resMgr.body.data.token;

    const resExec = await apiRequest('/auth/login', {
      method: 'POST',
      body: { tenant_code: 'TENANTA', email: 'exec@tenanta.com', password: 'Password@123' },
    });
    assert.equal(resExec.status, 200);
    assertNoPasswordLeak(resExec.body);
    ctx.tokenExecA1 = resExec.body.data.token;

    const resB = await apiRequest('/auth/login', {
      method: 'POST',
      body: { tenant_code: 'TENANTB', email: 'admin@tenantb.com', password: 'Password@123' },
    });
    assert.equal(resB.status, 200);
    ctx.tokenAdminB = resB.body.data.token;
  });

  it('2. Invalid password rejection returns 401', async () => {
    const res = await apiRequest('/auth/login', {
      method: 'POST',
      body: { tenant_code: 'TENANTA', email: 'admin@tenanta.com', password: 'WrongPassword!' },
    });
    assert.equal(res.status, 401);
  });

  it('3. Inactive tenant login rejection returns 403', async () => {
    const res = await apiRequest('/auth/login', {
      method: 'POST',
      body: { tenant_code: 'TENANTC', email: 'admin@tenantc.com', password: 'Password@123' },
    });
    assert.equal(res.status, 403);
    assert.equal(res.body.code, 'TENANT_INACTIVE');
  });

  it('4. Inactive user login rejection returns 403', async () => {
    const res = await apiRequest('/auth/login', {
      method: 'POST',
      body: { tenant_code: 'TENANTA', email: 'inactive@tenanta.com', password: 'Password@123' },
    });
    assert.equal(res.status, 403);
    assert.equal(res.body.code, 'USER_INACTIVE');
  });

  it('5 & 17. User with valid permission can access protected endpoint and no password hash returned', async () => {
    const res = await apiRequest('/users', { token: ctx.tokenAdminA });
    assert.equal(res.status, 200);
    assert.ok(Array.isArray(res.body.data));
    assert.ok(res.body.data.length >= 4);
    assertNoPasswordLeak(res.body);

    const meRes = await apiRequest('/auth/me', { token: ctx.tokenAdminA });
    assert.equal(meRes.status, 200);
    assertNoPasswordLeak(meRes.body);
  });

  it('6. User without permission receives 403', async () => {
    const res = await apiRequest('/users', { token: ctx.tokenExecA1 });
    assert.equal(res.status, 403);
    assert.equal(res.body.code, 'FORBIDDEN');

    const resRoleCreate = await apiRequest('/roles', {
      method: 'POST',
      token: ctx.tokenExecA1,
      body: { role_name: 'Unauthorized Role', permissions: ['dashboard.view'] },
    });
    assert.equal(resRoleCreate.status, 403);
  });

  it('7. Missing JWT receives 401', async () => {
    const res = await apiRequest('/users');
    assert.equal(res.status, 401);
    const meRes = await apiRequest('/auth/me');
    assert.equal(meRes.status, 401);
  });

  it('8. Tenant A cannot access Tenant B branches', async () => {
    const resById = await apiRequest(`/branches/${ctx.branchB1._id}`, {
      token: ctx.tokenAdminA,
    });
    assert.equal(resById.status, 404);

    const resSpoofQuery = await apiRequest(`/branches?tenant_id=${ctx.tenantB._id}`, {
      token: ctx.tokenAdminA,
    });
    assert.equal(resSpoofQuery.status, 403);

    const listA = await apiRequest('/branches', { token: ctx.tokenAdminA });
    assert.equal(listA.status, 200);
    const ids = listA.body.data.map((b) => b.branch_id);
    assert.equal(ids.includes(String(ctx.branchB1._id)), false);
  });

  it('9. Tenant A cannot access Tenant B users', async () => {
    const resById = await apiRequest(`/users/${ctx.adminB._id}`, {
      token: ctx.tokenAdminA,
    });
    assert.equal(resById.status, 404);

    const listA = await apiRequest('/users', { token: ctx.tokenAdminA });
    assert.equal(listA.status, 200);
    const emails = listA.body.data.map((u) => u.email);
    assert.equal(emails.includes('admin@tenantb.com'), false);
  });

  it('10. Tenant A cannot access Tenant B roles', async () => {
    const roleBId = ctx.rolesB[DEFAULT_ROLE_NAMES.TRAVEL_EXECUTIVE]._id;
    const resGet = await apiRequest(`/roles/${roleBId}`, { token: ctx.tokenAdminA });
    assert.equal(resGet.status, 404);

    const resPut = await apiRequest(`/roles/${roleBId}`, {
      method: 'PUT',
      token: ctx.tokenAdminA,
      body: { description: 'Tamper attempt' },
    });
    assert.equal(resPut.status, 404);
  });

  it('11. User cannot receive a role from another tenant', async () => {
    const roleBId = ctx.rolesB[DEFAULT_ROLE_NAMES.TRAVEL_EXECUTIVE]._id;

    const createRes = await apiRequest('/users', {
      method: 'POST',
      token: ctx.tokenAdminA,
      body: {
        full_name: 'Cross Tenant Role User',
        email: 'crossrole@tenanta.com',
        password: 'Password@123',
        role_id: String(roleBId),
      },
    });
    assert.equal(createRes.status, 400);
    assert.equal(createRes.body.code, 'INVALID_ROLE_REFERENCE');

    const patchRes = await apiRequest(`/users/${ctx.execA1._id}/role`, {
      method: 'PATCH',
      token: ctx.tokenAdminA,
      body: { role_id: String(roleBId) },
    });
    assert.equal(patchRes.status, 400);
    assert.equal(patchRes.body.code, 'INVALID_ROLE_REFERENCE');
  });

  it('12. Permission cannot be assigned to a role from another tenant', async () => {
    const roleBId = ctx.rolesB[DEFAULT_ROLE_NAMES.TRAVEL_EXECUTIVE]._id;

    const res = await apiRequest(`/roles/${roleBId}/permissions`, {
      method: 'PUT',
      token: ctx.tokenAdminA,
      body: { permissions: ['dashboard.view'] },
    });
    assert.equal(res.status, 404);

    await assert.rejects(
      () => replacePermissionsForRole(roleBId, ctx.tenantA._id, ['dashboard.view']),
      (err) => err.code === 'ROLE_NOT_FOUND'
    );
  });

  it('13. Branch-restricted user cannot access another branch', async () => {
    const ownBranchRes = await apiRequest(`/branches/${ctx.branchA1._id}`, {
      token: ctx.tokenMgrA1,
    });
    assert.equal(ownBranchRes.status, 200);

    const otherBranchRes = await apiRequest(`/branches/${ctx.branchA2._id}`, {
      token: ctx.tokenMgrA1,
    });
    assert.equal(otherBranchRes.status, 403);
    assert.equal(otherBranchRes.body.code, 'BRANCH_ACCESS_DENIED');

    const listBranchesRes = await apiRequest('/branches', { token: ctx.tokenMgrA1 });
    assert.equal(listBranchesRes.status, 200);
    assert.equal(listBranchesRes.body.data.length, 1);
    assert.equal(listBranchesRes.body.data[0].branch_id, String(ctx.branchA1._id));
  });

  it('14. Duplicate role creation is rejected', async () => {
    const first = await apiRequest('/roles', {
      method: 'POST',
      token: ctx.tokenAdminA,
      body: {
        role_name: 'Ops Coordinator',
        description: 'Custom ops role',
        permissions: ['dashboard.view', 'travel_operations.view'],
      },
    });
    assert.equal(first.status, 201);
    ctx.customRoleId = first.body.data.role.role_id;

    const dup = await apiRequest('/roles', {
      method: 'POST',
      token: ctx.tokenAdminA,
      body: {
        role_name: 'ops coordinator',
        description: 'Duplicate case-insensitive role',
        permissions: ['dashboard.view'],
      },
    });
    assert.equal(dup.status, 409);
    assert.equal(dup.body.code, 'DUPLICATE_ROLE');
  });

  it('15. Duplicate permission assignment is rejected', async () => {
    const dupPayloadRes = await apiRequest(`/roles/${ctx.customRoleId}/permissions`, {
      method: 'PUT',
      token: ctx.tokenAdminA,
      body: {
        permissions: ['dashboard.view', 'dashboard.view'],
      },
    });
    assert.equal(dupPayloadRes.status, 409);
    assert.equal(dupPayloadRes.body.code, 'DUPLICATE_PERMISSION');

    await assert.rejects(
      () => assignPermissionToRole(ctx.customRoleId, ctx.tenantA._id, 'dashboard.view'),
      (err) => err.code === 'DUPLICATE_PERMISSION'
    );
  });

  it('16. Role deletion is prevented if active users are assigned (and system roles protected)', async () => {
    // Create user with customRoleId
    const userRes = await apiRequest('/users', {
      method: 'POST',
      token: ctx.tokenAdminA,
      body: {
        full_name: 'Ops User',
        email: 'opsuser@tenanta.com',
        password: 'Password@123',
        role_id: ctx.customRoleId,
        branch_id: String(ctx.branchA1._id),
      },
    });
    assert.equal(userRes.status, 201);
    assertNoPasswordLeak(userRes.body);
    ctx.opsUserId = userRes.body.data.user_id;

    // Try deleting role while active user is assigned
    const delActiveRes = await apiRequest(`/roles/${ctx.customRoleId}`, {
      method: 'DELETE',
      token: ctx.tokenAdminA,
    });
    assert.equal(delActiveRes.status, 409);
    assert.equal(delActiveRes.body.code, 'ROLE_IN_USE');

    // System role cannot be deleted
    const delSystemRes = await apiRequest(
      `/roles/${ctx.rolesA[DEFAULT_ROLE_NAMES.TRAVEL_EXECUTIVE]._id}`,
      {
        method: 'DELETE',
        token: ctx.tokenAdminA,
      }
    );
    assert.equal(delSystemRes.status, 403);
    assert.equal(delSystemRes.body.code, 'SYSTEM_ROLE_PROTECTED');
  });

  it('18. Role permissions are correctly checked immediately after updates', async () => {
    const loginOps = await apiRequest('/auth/login', {
      method: 'POST',
      body: { tenant_code: 'TENANTA', email: 'opsuser@tenanta.com', password: 'Password@123' },
    });
    assert.equal(loginOps.status, 200);
    const opsToken = loginOps.body.data.token;

    // Before update: lacks administration.manage_users & administration.view -> 403
    const beforeRes = await apiRequest('/users', { token: opsToken });
    assert.equal(beforeRes.status, 403);

    // Grant administration.manage_users to customRoleId
    const grantRes = await apiRequest(`/roles/${ctx.customRoleId}/permissions`, {
      method: 'PUT',
      token: ctx.tokenAdminA,
      body: {
        permissions: ['dashboard.view', 'travel_operations.view', 'administration.manage_users'],
      },
    });
    assert.equal(grantRes.status, 200);

    // Existing token now succeeds immediately!
    const afterGrantRes = await apiRequest('/users', { token: opsToken });
    assert.equal(afterGrantRes.status, 200);

    // Revoke administration.manage_users
    const revokeRes = await apiRequest(`/roles/${ctx.customRoleId}/permissions`, {
      method: 'PUT',
      token: ctx.tokenAdminA,
      body: {
        permissions: ['dashboard.view', 'travel_operations.view'],
      },
    });
    assert.equal(revokeRes.status, 200);

    // Existing token is immediately denied again!
    const afterRevokeRes = await apiRequest('/users', { token: opsToken });
    assert.equal(afterRevokeRes.status, 403);
  });

  it('Extra security checks: self-role update blocked, privilege escalation blocked, logout revokes token', async () => {
    // Self role change via PUT /users/:id blocked
    const selfPutRes = await apiRequest(`/users/${ctx.opsUserId}`, {
      method: 'PUT',
      token: ctx.tokenAdminA,
      body: { role_id: String(ctx.rolesA[DEFAULT_ROLE_NAMES.TENANT_ADMIN]._id) },
    });
    assert.equal(selfPutRes.status, 403);

    // Self role change via PATCH /users/:id/role blocked
    const selfPatchRoleRes = await apiRequest(`/users/${ctx.adminA._id}/role`, {
      method: 'PATCH',
      token: ctx.tokenAdminA,
      body: { role_id: String(ctx.rolesA[DEFAULT_ROLE_NAMES.TRAVEL_EXECUTIVE]._id) },
    });
    assert.equal(selfPatchRoleRes.status, 403);

    // Logout revokes token
    const loginOps2 = await apiRequest('/auth/login', {
      method: 'POST',
      body: { tenant_code: 'TENANTA', email: 'opsuser@tenanta.com', password: 'Password@123' },
    });
    const opsToken2 = loginOps2.body.data.token;

    const logoutRes = await apiRequest('/auth/logout', {
      method: 'POST',
      token: opsToken2,
    });
    assert.equal(logoutRes.status, 200);

    const postLogoutMe = await apiRequest('/auth/me', { token: opsToken2 });
    assert.equal(postLogoutMe.status, 401);

    // Privilege escalation check: sub-admin cannot grant permission they don't hold
    const subAdminRoleRes = await apiRequest('/roles', {
      method: 'POST',
      token: ctx.tokenAdminA,
      body: {
        role_name: 'Sub User Admin',
        permissions: ['administration.manage_roles', 'administration.manage_users'],
      },
    });
    assert.equal(subAdminRoleRes.status, 201);
    const subAdminRoleId = subAdminRoleRes.body.data.role.role_id;

    await apiRequest(`/users/${ctx.opsUserId}/role`, {
      method: 'PATCH',
      token: ctx.tokenAdminA,
      body: { role_id: subAdminRoleId },
    });

    const loginSubAdmin = await apiRequest('/auth/login', {
      method: 'POST',
      body: { tenant_code: 'TENANTA', email: 'opsuser@tenanta.com', password: 'Password@123' },
    });
    const subAdminToken = loginSubAdmin.body.data.token;

    const escalateRes = await apiRequest('/roles', {
      method: 'POST',
      token: subAdminToken,
      body: {
        role_name: 'Escalated Role',
        permissions: ['administration.manage_roles', 'financial_management.approve'],
      },
    });
    assert.equal(escalateRes.status, 403);
    assert.equal(escalateRes.body.code, 'PRIVILEGE_ESCALATION_DENIED');

    // Change password revokes old token and new password works
    const changePwdRes = await apiRequest('/auth/change-password', {
      method: 'PATCH',
      token: subAdminToken,
      body: { current_password: 'Password@123', new_password: 'NewPassword@456' },
    });
    assert.equal(changePwdRes.status, 200);
    assert.ok(changePwdRes.body.data.token);

    const oldTokenMe = await apiRequest('/auth/me', { token: subAdminToken });
    assert.equal(oldTokenMe.status, 401);

    const newLoginRes = await apiRequest('/auth/login', {
      method: 'POST',
      body: { tenant_code: 'TENANTA', email: 'opsuser@tenanta.com', password: 'NewPassword@456' },
    });
    assert.equal(newLoginRes.status, 200);

    // Reassign opsUser and delete custom roles cleanly
    const reassign = await apiRequest(`/users/${ctx.opsUserId}/role`, {
      method: 'PATCH',
      token: ctx.tokenAdminA,
      body: { role_id: String(ctx.rolesA[DEFAULT_ROLE_NAMES.TRAVEL_EXECUTIVE]._id) },
    });
    assert.equal(reassign.status, 200);

    const deleteCustom = await apiRequest(`/roles/${ctx.customRoleId}`, {
      method: 'DELETE',
      token: ctx.tokenAdminA,
    });
    assert.equal(deleteCustom.status, 200);

    const deleteSubAdminRole = await apiRequest(`/roles/${subAdminRoleId}`, {
      method: 'DELETE',
      token: ctx.tokenAdminA,
    });
    assert.equal(deleteSubAdminRole.status, 200);
  });
});
