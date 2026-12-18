import assert from 'node:assert/strict';
import test, { after, before } from 'node:test';
import mongoose from 'mongoose';
import { io as createSocketClient } from '../../Frontend/node_modules/socket.io-client/build/esm/index.js';
import { startTestContext } from './helpers/testHarness.js';
import { Branch } from '../src/models/branch.model.js';
import { Plan } from '../src/models/plan.model.js';
import { Role } from '../src/models/role.model.js';
import { Subscription } from '../src/models/subscription.model.js';
import { Tenant } from '../src/models/tenant.model.js';
import { User } from '../src/models/user.model.js';

let ctx;
let wanderAdmin;
let wanderManager;
let wanderAccountant;
let wanderExec;
let skylineAdmin;
let platformToken;

before(async () => {
  ctx = await startTestContext('rbac');
  wanderAdmin = await ctx.loginTenant('WANDERNEST', 'admin@wandernest.in');
  wanderManager = await ctx.loginTenant('WANDERNEST', 'manager.jaipur@wandernest.in');
  wanderAccountant = await ctx.loginTenant('WANDERNEST', 'accountant@wandernest.in');
  wanderExec = await ctx.loginTenant('WANDERNEST', 'executive.jaipur@wandernest.in');
  skylineAdmin = await ctx.loginTenant('SKYLINE', 'admin@skylinevoyages.in');
  platformToken = await ctx.loginPlatformAdmin();
});

after(async () => {
  if (ctx) await ctx.close();
});

test('A. Authentication: valid login omits password hash & change-password / logout invalidate old JWT', async () => {
  assert.ok(wanderAdmin.token);
  assert.equal(wanderAdmin.user.password, undefined);
  assert.equal(wanderAdmin.user.password_hash, undefined);

  const meRes = await ctx.request('GET', '/api/v1/auth/me', { token: wanderAdmin.token });
  assert.equal(meRes.status, 200);
  assert.equal(meRes.json.data.user.password, undefined);

  // Missing JWT -> 401
  const noJwt = await ctx.request('GET', '/api/v1/staff');
  assert.equal(noJwt.status, 401);

  // Invalid password & missing tenant_code
  const badPass = await ctx.request('POST', '/api/v1/auth/login', {
    body: { tenant_code: 'WANDERNEST', email: 'admin@wandernest.in', password: 'WrongPassword!' },
  });
  assert.equal(badPass.status, 401);

  const missingTenant = await ctx.request('POST', '/api/v1/auth/login', {
    body: { email: 'admin@wandernest.in', password: 'Password@123' },
  });
  assert.equal(missingTenant.status, 400);

  // Create disposable user to verify logout + change-password token invalidation
  const execRoleId = wanderExec.role.role_id;
  const created = await ctx.request('POST', '/api/v1/staff', {
    token: wanderAdmin.token,
    body: {
      full_name: 'Temp Auth Tester',
      email: 'temp.auth@wandernest.in',
      password: 'Password@123',
      role_id: execRoleId,
      enable_employee: false,
    },
  });
  assert.equal(created.status, 201);
  assert.equal(created.json.data.user.password, undefined);

  const session1 = await ctx.loginTenant('WANDERNEST', 'temp.auth@wandernest.in', 'Password@123');
  const logoutRes = await ctx.request('POST', '/api/v1/auth/logout', { token: session1.token });
  assert.equal(logoutRes.status, 200);
  const afterLogoutMe = await ctx.request('GET', '/api/v1/auth/me', { token: session1.token });
  assert.equal(afterLogoutMe.status, 401);

  const session2 = await ctx.loginTenant('WANDERNEST', 'temp.auth@wandernest.in', 'Password@123');
  const chgRes = await ctx.request('PATCH', '/api/v1/auth/change-password', {
    token: session2.token,
    body: { current_password: 'Password@123', new_password: 'NewPassword@456' },
  });
  assert.equal(chgRes.status, 200);

  const oldTokenCheck = await ctx.request('GET', '/api/v1/auth/me', { token: session2.token });
  assert.equal(oldTokenCheck.status, 401);

  const newSession = await ctx.loginTenant('WANDERNEST', 'temp.auth@wandernest.in', 'NewPassword@456');
  assert.ok(newSession.token);

  // Inactive user login rejection
  await User.updateOne({ _id: created.json.data.user.user_id }, { $set: { status: 'inactive' } });
  const inactiveUserLogin = await ctx.request('POST', '/api/v1/auth/login', {
    body: { tenant_code: 'WANDERNEST', email: 'temp.auth@wandernest.in', password: 'NewPassword@456' },
  });
  assert.equal(inactiveUserLogin.status, 403);
});

test('A. Inactive tenant login rejection', async () => {
  await Tenant.updateOne({ tenant_code: 'SKYLINE' }, { $set: { status: 'suspended' } });
  const res = await ctx.request('POST', '/api/v1/auth/login', {
    body: { tenant_code: 'SKYLINE', email: 'admin@skylinevoyages.in', password: 'Password@123' },
  });
  assert.equal(res.status, 403);
  await Tenant.updateOne({ tenant_code: 'SKYLINE' }, { $set: { status: 'active' } });
});

test('A. RBAC: permission enforcement, dynamic updates, duplicate role, system protection, active user guard', async () => {
  // Travel executive cannot view journal entries -> 403
  const forbiddenRes = await ctx.request('GET', '/api/v1/journal-entries', { token: wanderExec.token });
  assert.equal(forbiddenRes.status, 403);

  // Accountant can view journal entries -> 200
  const allowedRes = await ctx.request('GET', '/api/v1/journal-entries', { token: wanderAccountant.token });
  assert.equal(allowedRes.status, 200);

  // Custom role creation & duplicate check
  const customRole = await ctx.request('POST', '/api/v1/roles', {
    token: wanderAdmin.token,
    body: {
      role_name: 'Junior Auditor',
      description: 'Read-only finance viewer',
      permissions: ['reports.view'],
    },
  });
  assert.equal(customRole.status, 201);
  const customRoleId = customRole.json.data.role.role_id;

  const dupRole = await ctx.request('POST', '/api/v1/roles', {
    token: wanderAdmin.token,
    body: { role_name: 'Junior Auditor', permissions: ['reports.view'] },
  });
  assert.equal(dupRole.status, 409);

  // Assign custom role to user & block deleting role while active user is assigned
  const custUser = await ctx.request('POST', '/api/v1/staff', {
    token: wanderAdmin.token,
    body: {
      full_name: 'Auditor User',
      email: 'auditor@wandernest.in',
      password: 'Password@123',
      role_id: customRoleId,
      enable_employee: false,
    },
  });
  assert.equal(custUser.status, 201);

  const deleteInUse = await ctx.request('DELETE', `/api/v1/roles/${customRoleId}`, {
    token: wanderAdmin.token,
  });
  assert.equal(deleteInUse.status, 409);

  // Dynamic permission enforcement before & after role permission update
  const audSession = await ctx.loginTenant('WANDERNEST', 'auditor@wandernest.in');
  const beforeUpdate = await ctx.request('GET', '/api/v1/journal-entries', { token: audSession.token });
  assert.equal(beforeUpdate.status, 403);

  const updPerms = await ctx.request('PUT', `/api/v1/roles/${customRoleId}/permissions`, {
    token: wanderAdmin.token,
    body: { permissions: ['reports.view', 'accounting_taxation.view'] },
  });
  assert.equal(updPerms.status, 200);

  const afterUpdate = await ctx.request('GET', '/api/v1/journal-entries', { token: audSession.token });
  assert.equal(afterUpdate.status, 200);

  // Privilege escalation attempt (Travel Exec tries to grant administration.manage_roles if they could, or Accountant tries)
  const privEsc = await ctx.request('POST', '/api/v1/roles', {
    token: wanderExec.token,
    body: { role_name: 'HackerRole', permissions: ['administration.manage_roles'] },
  });
  assert.equal(privEsc.status, 403);
});

test('B. Multi-tenant isolation: cross-tenant access and forged tenant_id blocked', async () => {
  const skyBranches = await ctx.request('GET', '/api/v1/branches', { token: skylineAdmin.token });
  assert.equal(skyBranches.status, 200);
  const bomBranchId = skyBranches.json.data[0].branch_id;

  // Tenant A cannot access Tenant B branch, user, or roles
  const crossBranch = await ctx.request('GET', `/api/v1/branches/${bomBranchId}`, {
    token: wanderAdmin.token,
  });
  assert.equal(crossBranch.status, 404);

  const crossUser = await ctx.request('GET', `/api/v1/staff/${skylineAdmin.user.user_id}`, {
    token: wanderAdmin.token,
  });
  assert.equal(crossUser.status, 404);

  const crossRole = await ctx.request('GET', `/api/v1/roles/${skylineAdmin.role.role_id}`, {
    token: wanderAdmin.token,
  });
  assert.equal(crossRole.status, 404);

  // Cannot assign Tenant B role to Tenant A user
  const crossRoleAssign = await ctx.request('POST', '/api/v1/staff', {
    token: wanderAdmin.token,
    body: {
      full_name: 'Cross Tenant Bad',
      email: 'crossbad@wandernest.in',
      password: 'Password@123',
      role_id: skylineAdmin.role.role_id,
      enable_employee: false,
    },
  });
  assert.ok([400, 404].includes(crossRoleAssign.status));

  // Client-supplied spoofed tenant_id in body is rejected with 403
  const spoofedPartyRes = await ctx.request('POST', '/api/v1/parties', {
    token: wanderAdmin.token,
    body: {
      tenant_id: skylineAdmin.tenant.tenant_id,
      party_type: 'customer',
      party_name: 'Spoofed Customer',
    },
  });
  assert.equal(spoofedPartyRes.status, 403);

  // Valid party created by Tenant A is always stamped with Tenant A's authenticated tenant_id and invisible to Tenant B
  const partyRes = await ctx.request('POST', '/api/v1/parties', {
    token: wanderAdmin.token,
    body: {
      party_type: 'customer',
      party_name: 'Isolation Customer',
    },
  });
  assert.equal(partyRes.status, 201);
  assert.equal(String(partyRes.json.data.tenant_id), String(wanderAdmin.tenant.tenant_id));

  const skyCrossParty = await ctx.request('GET', `/api/v1/parties/${partyRes.json.data.party_id}`, {
    token: skylineAdmin.token,
  });
  assert.equal(skyCrossParty.status, 404);
});

test('C. Branch isolation: branch-restricted manager restricted from other branches', async () => {
  const branchesRes = await ctx.request('GET', '/api/v1/branches', { token: wanderAdmin.token });
  const jaiBranch = branchesRes.json.data.find((b) => b.branch_code === 'JAI');
  const udrBranch = branchesRes.json.data.find((b) => b.branch_code === 'UDR');
  assert.ok(jaiBranch && udrBranch);

  const partyRes = await ctx.request('POST', '/api/v1/parties', {
    token: wanderAdmin.token,
    body: { party_type: 'customer', party_name: 'Branch Test Guest' },
  });
  const partyId = partyRes.json.data.party_id;

  // Admin creates enquiry in Udaipur branch
  const udrEnq = await ctx.request('POST', '/api/v1/enquiries', {
    token: wanderAdmin.token,
    body: {
      party_id: partyId,
      branch_id: udrBranch.branch_id,
      destination: 'Udaipur',
    },
  });
  assert.equal(udrEnq.status, 201);

  // Jaipur-restricted manager cannot read Udaipur enquiry
  const managerGetUdr = await ctx.request('GET', `/api/v1/enquiries/${udrEnq.json.data.enquiry_id}`, {
    token: wanderManager.token,
  });
  assert.equal(managerGetUdr.status, 403);

  // Jaipur-restricted manager cannot create enquiry specifying Udaipur branch
  const managerCreateUdr = await ctx.request('POST', '/api/v1/enquiries', {
    token: wanderManager.token,
    body: {
      party_id: partyId,
      branch_id: udrBranch.branch_id,
      destination: 'Udaipur',
    },
  });
  assert.equal(managerCreateUdr.status, 403);

  // Jaipur-restricted manager CAN create in Jaipur
  const managerCreateJai = await ctx.request('POST', '/api/v1/enquiries', {
    token: wanderManager.token,
    body: {
      party_id: partyId,
      branch_id: jaiBranch.branch_id,
      destination: 'Jaipur',
    },
  });
  assert.equal(managerCreateJai.status, 201);
});

test('D & P0. Quotas, legacy deprecation headers, and Platform Super Admin catalog/subscription controls', async () => {
  // P0: Tenant Admin must NOT create global booking providers
  const tenantCreateProvider = await ctx.request('POST', '/api/v1/providers', {
    token: wanderAdmin.token,
    body: { provider_code: 'ROGUE', provider_name: 'Rogue GDS', provider_type: 'Flight' },
  });
  assert.equal(tenantCreateProvider.status, 403);

  // P0: Platform Super Admin CAN create global provider & plan
  const platformCreateProvider = await ctx.request('POST', '/api/v1/providers', {
    token: platformToken,
    body: {
      provider_code: 'SABRE_SANDBOX',
      provider_name: 'Sabre Sandbox Adapter',
      provider_type: 'GDS',
      supported_services: ['Flight', 'Hotel'],
    },
  });
  assert.equal(platformCreateProvider.status, 201);

  // P0: Tenant Admin CANNOT self-provision active paid subscription
  const plansRes = await ctx.request('GET', '/api/v1/platform/plans', { token: platformToken });
  const entPlan = plansRes.json.data.find((p) => p.plan_name === 'Enterprise');
  const selfSub = await ctx.request('POST', '/api/v1/subscriptions', {
    token: skylineAdmin.token,
    body: { plan_id: entPlan.plan_id },
  });
  assert.equal(selfSub.status, 403);

  // Tenant Admin CAN submit a pending subscription request
  const subReq = await ctx.request('POST', '/api/v1/subscriptions/request', {
    token: skylineAdmin.token,
    body: { plan_id: entPlan.plan_id },
  });
  assert.equal(subReq.status, 201);
  assert.equal(subReq.json.data.subscription_status, 'pending');
  assert.equal(subReq.json.data.payment_status, 'pending');

  // Platform Super Admin activates pending subscription
  const activated = await ctx.request(
    'PATCH',
    `/api/v1/subscriptions/${subReq.json.data.subscription_id}/activate`,
    { token: platformToken, body: { payment_status: 'paid', replace_active: true } }
  );
  assert.equal(activated.status, 200);
  assert.equal(activated.json.data.subscription_status, 'active');

  // Enforce branch quota strictly using a tight quota plan on Skyline
  const tightPlan = await ctx.request('POST', '/api/v1/platform/plans', {
    token: platformToken,
    body: {
      plan_name: 'TightQuotaTest',
      price: 999,
      billing_cycle: 'monthly',
      branch_limit: 1,
      user_limit: 2,
      features: ['travel_operations', 'booking_integrations', 'sales_purchases', 'financial_management', 'accounting_taxation', 'reports'],
    },
  });
  assert.equal(tightPlan.status, 201);

  const assignTight = await ctx.request('POST', '/api/v1/subscriptions', {
    token: platformToken,
    body: {
      tenant_id: skylineAdmin.tenant.tenant_id,
      plan_id: tightPlan.json.data.plan_id,
      replace_active: true,
    },
  });
  assert.equal(assignTight.status, 201);

  // Branch quota enforcement via /api/v1/branches
  const overBranch = await ctx.request('POST', '/api/v1/branches', {
    token: skylineAdmin.token,
    body: { branch_code: 'PUN', branch_name: 'Pune Over Quota' },
  });
  assert.equal(overBranch.status, 403);
  assert.equal(overBranch.json.code, 'BRANCH_QUOTA_EXCEEDED');

  // User quota: Skyline has 1 user; adding 2nd succeeds, adding 3rd blocked by user_limit=2
  const user2 = await ctx.request('POST', '/api/v1/staff', {
    token: skylineAdmin.token,
    body: {
      full_name: 'Skyline Second User',
      email: 'second@skylinevoyages.in',
      password: 'Password@123',
      role_id: skylineAdmin.role.role_id,
      enable_employee: false,
    },
  });
  assert.equal(user2.status, 201);

  const user3Over = await ctx.request('POST', '/api/v1/staff', {
    token: skylineAdmin.token,
    body: {
      full_name: 'Skyline Over Quota',
      email: 'third@skylinevoyages.in',
      password: 'Password@123',
      role_id: skylineAdmin.role.role_id,
      enable_employee: false,
    },
  });
  assert.equal(user3Over.status, 403);
  assert.equal(user3Over.json.code, 'USER_QUOTA_EXCEEDED');

  // Expired/cancelled subscription blocks booking & integration creation
  await Subscription.updateMany(
    { tenant_id: mongoose.Types.ObjectId.createFromHexString(skylineAdmin.tenant.tenant_id) },
    { $set: { subscription_status: 'expired' } }
  );
  const noSubRes = await ctx.request('POST', '/api/v1/bookings', {
    token: skylineAdmin.token,
    body: { party_id: new mongoose.Types.ObjectId().toString(), services: [] },
  });
  assert.equal(noSubRes.status, 403);
  assert.equal(noSubRes.json.code, 'SUBSCRIPTION_REQUIRED');

  const noSubInteg = await ctx.request('POST', '/api/v1/integrations', {
    token: skylineAdmin.token,
    body: { provider_id: new mongoose.Types.ObjectId().toString() },
  });
  assert.equal(noSubInteg.status, 403);
});

test('E. Platform Super Admin Portal (/sd) isolation & management APIs', async () => {
  // 1. Unauthenticated access rejected with 401
  const noAuthDash = await ctx.request('GET', '/api/v1/platform/dashboard');
  assert.equal(noAuthDash.status, 401);

  // 2. Tenant Admin JWT rejected with 403 PLATFORM_ADMIN_REQUIRED across /platform/*
  const tenantHitDash = await ctx.request('GET', '/api/v1/platform/dashboard', { token: wanderAdmin.token });
  assert.equal(tenantHitDash.status, 403);
  assert.equal(tenantHitDash.json.code, 'PLATFORM_ADMIN_REQUIRED');

  const tenantHitTenants = await ctx.request('GET', '/api/v1/platform/tenants', { token: wanderAdmin.token });
  assert.equal(tenantHitTenants.status, 403);

  const tenantHitAudit = await ctx.request('GET', '/api/v1/platform/audit-logs', { token: wanderAdmin.token });
  assert.equal(tenantHitAudit.status, 403);

  // 3. Platform Super Admin JWT rejected on tenant-only endpoints
  const platformHitTenantDash = await ctx.request('GET', '/api/v1/dashboard', { token: platformToken });
  assert.ok([401, 403].includes(platformHitTenantDash.status));

  const platformHitTenantBookings = await ctx.request('GET', '/api/v1/bookings', { token: platformToken });
  assert.ok([401, 403].includes(platformHitTenantBookings.status));

  // 4. Platform Super Admin /auth/me & /dashboard
  const meRes = await ctx.request('GET', '/api/v1/platform/auth/me', { token: platformToken });
  assert.equal(meRes.status, 200);
  assert.equal(meRes.json.data.role, 'PLATFORM_SUPER_ADMIN');

  const dashRes = await ctx.request('GET', '/api/v1/platform/dashboard', { token: platformToken });
  assert.equal(dashRes.status, 200);
  assert.ok(dashRes.json.data.tenants.total >= 2);
  assert.ok(dashRes.json.data.plans.total >= 1);

  // 5. Onboard a new tenant via Super Admin portal & toggle status
  const onboardRes = await ctx.request('POST', '/api/v1/platform/tenants', {
    token: platformToken,
    body: {
      tenant_code: 'HORIZONSD',
      tenant_name: 'Horizon Holidays Pvt Ltd',
      owner_name: 'Meera Patel',
      email: 'owner@horizonholidays.in',
      phone: '9811100001',
      city: 'Ahmedabad',
      state: 'Gujarat',
      branch_code: 'AMD',
      branch_name: 'Ahmedabad HQ',
      admin_name: 'Meera Admin',
      admin_email: 'admin@horizonholidays.in',
      admin_password: 'Password@123',
    },
  });
  assert.equal(onboardRes.status, 201, JSON.stringify(onboardRes.json));
  assert.equal(onboardRes.json.data.tenant.tenant_code, 'HORIZONSD');
  const horizonId = onboardRes.json.data.tenant.tenant_id;

  const detailsRes = await ctx.request('GET', `/api/v1/platform/tenants/${horizonId}`, { token: platformToken });
  assert.equal(detailsRes.status, 200);
  assert.equal(detailsRes.json.data.branches.length, 1);

  const suspendRes = await ctx.request('PATCH', `/api/v1/platform/tenants/${horizonId}/status`, {
    token: platformToken,
    body: { status: 'suspended' },
  });
  assert.equal(suspendRes.status, 200);
  assert.equal(suspendRes.json.data.status, 'suspended');

  // Re-activate
  const activateRes = await ctx.request('PATCH', `/api/v1/platform/tenants/${horizonId}/status`, {
    token: platformToken,
    body: { status: 'active' },
  });
  assert.equal(activateRes.status, 200);
  assert.equal(activateRes.json.data.status, 'active');

  // 6. Plans, Subscriptions, Providers, Audit Logs
  const plansList = await ctx.request('GET', '/api/v1/platform/plans', { token: platformToken });
  assert.equal(plansList.status, 200);
  assert.ok(plansList.json.data.length >= 1);

  const subsList = await ctx.request('GET', '/api/v1/platform/subscriptions', { token: platformToken });
  assert.equal(subsList.status, 200);
  assert.ok(Array.isArray(subsList.json.data));

  const provList = await ctx.request('GET', '/api/v1/platform/providers', { token: platformToken });
  assert.equal(provList.status, 200);
  assert.ok(provList.json.data.length >= 1);

  const auditRes = await ctx.request('GET', '/api/v1/platform/audit-logs?scope=platform', { token: platformToken });
  assert.equal(auditRes.status, 200);
  assert.ok(auditRes.json.data.some((entry) => entry.action === 'onboard_tenant'));
});

test('F. Staff password set & edit store bcrypt hashes in MongoDB and invalidate old tokens', async () => {
  const execRole = await Role.findOne({
    tenant_id: wanderAdmin.tenant.tenant_id,
    role_name: 'Travel Executive',
  });
  assert.ok(execRole);

  const created = await ctx.request('POST', '/api/v1/staff', {
    token: wanderAdmin.token,
    body: {
      full_name: 'Password Test Staff',
      email: 'pw.staff@wandernest.in',
      phone: '9829098290',
      password: 'InitialPass@123',
      role_id: String(execRole._id),
      enable_login: true,
      enable_employee: false,
    },
  });
  assert.equal(created.status, 201, created.text);
  assert.equal(created.json.data.user.password, undefined);
  const staffUserId = created.json.data.user.user_id;

  const dbUserInitial = await User.findById(staffUserId).select('+password');
  assert.match(dbUserInitial.password, /^\$2[aby]\$/);
  assert.notEqual(dbUserInitial.password, 'InitialPass@123');
  assert.equal(await dbUserInitial.comparePassword('InitialPass@123'), true);
  assert.equal(created.json.data.user.password_encrypted, undefined);

  const revealInitial = await ctx.request('GET', `/api/v1/staff/${staffUserId}/password`, {
    token: wanderAdmin.token,
  });
  assert.equal(revealInitial.status, 200, revealInitial.text);
  assert.equal(revealInitial.json.data.available, true);
  assert.equal(revealInitial.json.data.password, 'InitialPass@123');

  const execRevealDenied = await ctx.request('GET', `/api/v1/staff/${staffUserId}/password`, {
    token: wanderExec.token,
  });
  assert.equal(execRevealDenied.status, 403);

  const initialLogin = await ctx.loginTenant('WANDERNEST', 'pw.staff@wandernest.in', 'InitialPass@123');

  // Reject too-short password on edit
  const shortRes = await ctx.request('PUT', `/api/v1/staff/${staffUserId}`, {
    token: wanderAdmin.token,
    body: {
      full_name: 'Password Test Staff',
      email: 'pw.staff@wandernest.in',
      password: '123',
      role_id: String(execRole._id),
      enable_login: true,
      enable_employee: false,
    },
  });
  assert.equal(shortRes.status, 400);

  // Edit password via staff update
  const updated = await ctx.request('PUT', `/api/v1/staff/${staffUserId}`, {
    token: wanderAdmin.token,
    body: {
      full_name: 'Password Test Staff',
      email: 'pw.staff@wandernest.in',
      password: 'EditedPass@456',
      role_id: String(execRole._id),
      enable_login: true,
      enable_employee: false,
    },
  });
  assert.equal(updated.status, 200, updated.text);
  assert.equal(updated.json.data.user.password, undefined);
  assert.equal(updated.json.data.user.password_encrypted, undefined);

  const dbUserUpdated = await User.findById(staffUserId).select('+password');
  assert.match(dbUserUpdated.password, /^\$2[aby]\$/);
  assert.notEqual(dbUserUpdated.password, 'EditedPass@456');
  assert.notEqual(dbUserUpdated.password, dbUserInitial.password);
  assert.equal(await dbUserUpdated.comparePassword('EditedPass@456'), true);

  const revealUpdated = await ctx.request('GET', `/api/v1/staff/${staffUserId}/password`, {
    token: wanderAdmin.token,
  });
  assert.equal(revealUpdated.status, 200);
  assert.equal(revealUpdated.json.data.available, true);
  assert.equal(revealUpdated.json.data.password, 'EditedPass@456');

  // Old session token should now be invalidated and old password rejected
  const oldMe = await ctx.request('GET', '/api/v1/auth/me', { token: initialLogin.token });
  assert.equal(oldMe.status, 401);

  const oldPwLogin = await ctx.request('POST', '/api/v1/auth/login', {
    body: { tenant_code: 'WANDERNEST', email: 'pw.staff@wandernest.in', password: 'InitialPass@123' },
  });
  assert.equal(oldPwLogin.status, 401);

  const newPwLogin = await ctx.loginTenant('WANDERNEST', 'pw.staff@wandernest.in', 'EditedPass@456');
  assert.equal(newPwLogin.user.user_id, staffUserId);

  // Dedicated PATCH /:id/password endpoint also hashes with bcrypt
  const patchRes = await ctx.request('PATCH', `/api/v1/staff/${staffUserId}/password`, {
    token: wanderAdmin.token,
    body: { password: 'PatchedPass@789' },
  });
  assert.equal(patchRes.status, 200, patchRes.text);
  assert.equal(patchRes.json.data.password, undefined);

  const dbUserPatched = await User.findById(staffUserId).select('+password');
  assert.match(dbUserPatched.password, /^\$2[aby]\$/);
  assert.equal(await dbUserPatched.comparePassword('PatchedPass@789'), true);
});

test('G. Staff branch assignment: updating to another branch or All Branches persists without fallback', async () => {
  const staffRes = await ctx.request('GET', '/api/v1/staff', { token: wanderAdmin.token });
  assert.equal(staffRes.status, 200);
  const branchesRes = await ctx.request('GET', '/api/v1/branches', { token: wanderAdmin.token });
  assert.equal(branchesRes.status, 200);
  const branches = branchesRes.json.data;
  const jaiBranch = branches.find((b) => b.branch_code === 'JAI');
  const udrBranch = branches.find((b) => b.branch_code === 'UDR');
  assert.ok(jaiBranch && udrBranch);

  const roles = staffRes.json.data.roles;
  const accountantRole = roles.find((r) => r.role_name === 'Accountant');
  assert.ok(accountantRole);

  const created = await ctx.request('POST', '/api/v1/staff', {
    token: wanderAdmin.token,
    body: {
      full_name: 'Branch Switch Accountant',
      email: 'switch.acc@wandernest.in',
      phone: '9829098291',
      password: 'SwitchPass@123',
      role_id: accountantRole.role_id,
      branch_id: udrBranch.branch_id,
      enable_login: true,
      enable_employee: true,
    },
  });
  assert.equal(created.status, 201, created.text);
  const uid = created.json.data.user.user_id;
  const eid = created.json.data.employee.employee_id;

  // Switch from Udaipur -> Jaipur HQ
  const toJai = await ctx.request('PUT', `/api/v1/staff/${uid}`, {
    token: wanderAdmin.token,
    body: {
      full_name: 'Branch Switch Accountant',
      email: 'switch.acc@wandernest.in',
      phone: '9829098291',
      role_id: accountantRole.role_id,
      branch_id: jaiBranch.branch_id,
      employee_id: eid,
      enable_login: true,
      enable_employee: false,
    },
  });
  assert.equal(toJai.status, 200, toJai.text);
  assert.equal(String(toJai.json.data.user.branch_id.branch_id || toJai.json.data.user.branch_id), jaiBranch.branch_id);

  // Switch from Jaipur HQ -> All Branches (null)
  const toAll = await ctx.request('PUT', `/api/v1/staff/${uid}`, {
    token: wanderAdmin.token,
    body: {
      full_name: 'Branch Switch Accountant',
      email: 'switch.acc@wandernest.in',
      phone: '9829098291',
      role_id: accountantRole.role_id,
      branch_id: null,
      employee_id: eid,
      enable_login: true,
      enable_employee: false,
    },
  });
  assert.equal(toAll.status, 200, toAll.text);
  assert.equal(toAll.json.data.user.branch_id, null);

  const listAfter = await ctx.request('GET', '/api/v1/staff', { token: wanderAdmin.token });
  const row = listAfter.json.data.staff.find((s) => s.user_id === uid);
  assert.ok(row);
  assert.equal(row.branch_id, '');
  assert.equal(row.branch_label, 'All Branches');

  const empDb = await mongoose.connection.db.collection('employees').findOne({ email: 'switch.acc@wandernest.in' });
  assert.equal(empDb.branch_id, null);

  const loginRes = await ctx.loginTenant('WANDERNEST', 'switch.acc@wandernest.in', 'SwitchPass@123');
  assert.equal(loginRes.user.branch_id, null);

  // Verify Administration exposes Notifications, Audit Logs, and Settings as 3 separate submodules
  const adminMod = staffRes.json.data.modules.find((m) => m.module === 'administration');
  const subKeys = (adminMod?.submodules || []).map((s) => s.submodule);
  assert.ok(subKeys.includes('notifications'));
  assert.ok(subKeys.includes('audit_logs'));
  assert.ok(subKeys.includes('settings'));
  assert.equal(subKeys.includes('audit_settings'), false);

  // Dispatch module-specific notifications as Tenant Admin
  const finNotifRes = await ctx.request('POST', '/api/v1/notifications/dispatch', {
    token: wanderAdmin.token,
    body: {
      module: 'financial_management',
      channels: ['in_app'],
      title: 'Finance Alert',
      message: 'Payment posted for invoice',
    },
  });
  assert.equal(finNotifRes.status, 201);
  const finNotifId = finNotifRes.json.data[0].notification_id;

  const integNotifRes = await ctx.request('POST', '/api/v1/notifications/dispatch', {
    token: wanderAdmin.token,
    body: {
      module: 'booking_integrations',
      channels: ['in_app'],
      title: 'Integration Alert',
      message: 'GDS provider sync failed',
    },
  });
  assert.equal(integNotifRes.status, 201);
  const integNotifId = integNotifRes.json.data[0].notification_id;

  const adminNotifRes = await ctx.request('POST', '/api/v1/notifications/dispatch', {
    token: wanderAdmin.token,
    body: {
      module: 'administration',
      channels: ['in_app'],
      title: 'Admin Alert',
      message: 'Subscription renewal notice',
    },
  });
  assert.equal(adminNotifRes.status, 201);

  // Accountant sees ONLY notifications for assigned modules (financial_management), NOT unassigned modules (booking_integrations / administration)
  const accNotifList = await ctx.request('GET', '/api/v1/notifications', { token: loginRes.token });
  assert.equal(accNotifList.status, 200);
  const accTitles = accNotifList.json.data.map((n) => n.title);
  assert.ok(accTitles.includes('Finance Alert'));
  assert.equal(accTitles.includes('Integration Alert'), false);
  assert.equal(accTitles.includes('Admin Alert'), false);

  // Accountant can mark assigned-module notification read, but is blocked from unassigned-module notification
  const accReadFin = await ctx.request('PATCH', `/api/v1/notifications/${finNotifId}/read`, { token: loginRes.token });
  assert.equal(accReadFin.status, 200);
  const accReadInteg = await ctx.request('PATCH', `/api/v1/notifications/${integNotifId}/read`, { token: loginRes.token });
  assert.equal(accReadInteg.status, 403);

  // Accountant remains blocked from Audit Logs & Admin notification dispatch
  const accAudit = await ctx.request('GET', '/api/v1/audit-logs', { token: loginRes.token });
  assert.equal(accAudit.status, 403);
  const accDispatch = await ctx.request('POST', '/api/v1/notifications/dispatch', {
    token: loginRes.token,
    body: { module: 'financial_management', title: 'Denied', message: 'Denied' },
  });
  assert.equal(accDispatch.status, 403);

  // Tenant Admin sees all modules' notifications
  const adminNotifList = await ctx.request('GET', '/api/v1/notifications', { token: wanderAdmin.token });
  assert.equal(adminNotifList.status, 200);
  const adminTitles = adminNotifList.json.data.map((n) => n.title);
  assert.ok(adminTitles.includes('Finance Alert'));
  assert.ok(adminTitles.includes('Integration Alert'));
  assert.ok(adminTitles.includes('Admin Alert'));

  // Verify Socket.IO rejects unauthenticated socket & pushes module-scoped real-time notifications + read sync
  await new Promise((resolve, reject) => {
    const badSocket = createSocketClient(ctx.baseUrl, {
      transports: ['websocket'],
      reconnection: false,
    });
    badSocket.on('connect', () => {
      badSocket.disconnect();
      reject(new Error('Unauthenticated socket should not connect'));
    });
    badSocket.on('connect_error', () => {
      badSocket.disconnect();
      resolve();
    });
  });

  const accSocket = createSocketClient(ctx.baseUrl, {
    auth: { token: loginRes.token },
    transports: ['websocket'],
    reconnection: false,
  });
  await new Promise((resolve, reject) => {
    accSocket.on('connect', resolve);
    accSocket.on('connect_error', reject);
  });

  const receivedNew = [];
  const receivedRead = [];
  let receivedReadAllCount = 0;
  accSocket.on('notification:new', (n) => receivedNew.push(n));
  accSocket.on('notification:read', (p) => receivedRead.push(p));
  accSocket.on('notification:read_all', () => {
    receivedReadAllCount += 1;
  });

  const rtFinRes = await ctx.request('POST', '/api/v1/notifications/dispatch', {
    token: wanderAdmin.token,
    body: {
      module: 'financial_management',
      channels: ['in_app'],
      title: 'Live Socket Finance',
      message: 'Real-time receipt sync',
    },
  });
  assert.equal(rtFinRes.status, 201);
  const rtFinId = rtFinRes.json.data[0].notification_id;

  const rtIntegRes = await ctx.request('POST', '/api/v1/notifications/dispatch', {
    token: wanderAdmin.token,
    body: {
      module: 'booking_integrations',
      channels: ['in_app'],
      title: 'Live Socket Integration',
      message: 'Should NOT reach accountant socket',
    },
  });
  assert.equal(rtIntegRes.status, 201);

  await new Promise((r) => setTimeout(r, 250));
  assert.equal(receivedNew.some((n) => n.title === 'Live Socket Finance'), true);
  assert.equal(receivedNew.some((n) => n.title === 'Live Socket Integration'), false);

  const singleReadRes = await ctx.request('PATCH', `/api/v1/notifications/${rtFinId}/read`, {
    token: loginRes.token,
  });
  assert.equal(singleReadRes.status, 200);
  await new Promise((r) => setTimeout(r, 150));
  assert.equal(receivedRead.some((p) => p.notification_id === rtFinId), true);

  const rtFin2Res = await ctx.request('POST', '/api/v1/notifications/dispatch', {
    token: wanderAdmin.token,
    body: {
      module: 'financial_management',
      channels: ['in_app'],
      title: 'Live Socket Finance 2',
      message: 'Mark all read sync test',
    },
  });
  assert.equal(rtFin2Res.status, 201);

  const readAllRes = await ctx.request('PATCH', '/api/v1/notifications/read-all', {
    token: loginRes.token,
  });
  assert.equal(readAllRes.status, 200);
  await new Promise((r) => setTimeout(r, 150));
  assert.ok(receivedReadAllCount >= 1);

  accSocket.disconnect();
});
