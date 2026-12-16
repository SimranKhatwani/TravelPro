import 'dotenv/config';
import { connectDatabase, disconnectDatabase } from '../config/database.js';
import { DEFAULT_ROLE_NAMES } from '../constants/permissions.js';
import { Branch } from '../modules/branches/branch.model.js';
import { seedDefaultRolesForTenant } from '../modules/permissions/permission.service.js';
import { Tenant } from '../modules/tenants/tenant.model.js';
import { User } from '../modules/users/user.model.js';

/**
 * Idempotently seed sample multi-tenant data for TravelPro RBAC.
 */
export async function seedSampleData() {
  const tenantsSeed = [
    {
      tenant_code: 'WANDERNEST',
      tenant_name: 'WanderNest Travels Pvt. Ltd.',
      owner_name: 'Aarav Mehta',
      email: 'admin@wandernest.in',
      phone: '+91 141 400 9100',
      business_type: 'Travel Agency',
      GSTIN: '08AAACW9999A1Z5',
      PAN: 'AAACW9999A',
      address: '402, Heritage Tower, MI Road',
      city: 'Jaipur',
      state: 'Rajasthan',
      country: 'India',
      status: 'active',
      branches: [
        {
          branch_code: 'JAI',
          branch_name: 'Jaipur HQ (MI Road)',
          address: '402, Heritage Tower, MI Road',
          city: 'Jaipur',
          state: 'Rajasthan',
          phone: '+91 141 400 9101',
          email: 'jaipur@wandernest.in',
          contact_person: 'Aarav Mehta',
        },
        {
          branch_code: 'UDR',
          branch_name: 'Udaipur Branch',
          address: '14, Fateh Sagar Road',
          city: 'Udaipur',
          state: 'Rajasthan',
          phone: '+91 294 240 1100',
          email: 'udaipur@wandernest.in',
          contact_person: 'Riya Sharma',
        },
      ],
    },
    {
      tenant_code: 'SKYLINE',
      tenant_name: 'Skyline Voyages LLP',
      owner_name: 'Vikram Kapoor',
      email: 'admin@skylinevoyages.in',
      phone: '+91 22 4100 8200',
      business_type: 'Tour Operator',
      GSTIN: '27AAACS8888B1Z2',
      PAN: 'AAACS8888B',
      address: '210, Nariman Point',
      city: 'Mumbai',
      state: 'Maharashtra',
      country: 'India',
      status: 'active',
      branches: [
        {
          branch_code: 'BOM',
          branch_name: 'Mumbai HQ',
          address: '210, Nariman Point',
          city: 'Mumbai',
          state: 'Maharashtra',
          phone: '+91 22 4100 8201',
          email: 'mumbai@skylinevoyages.in',
          contact_person: 'Vikram Kapoor',
        },
      ],
    },
  ];

  const summary = [];

  for (const tSeed of tenantsSeed) {
    const { branches, ...tenantFields } = tSeed;

    const tenant = await Tenant.findOneAndUpdate(
      { tenant_code: tenantFields.tenant_code },
      { $setOnInsert: tenantFields },
      { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true }
    );

    const branchMap = {};
    for (const bSeed of branches) {
      const branch = await Branch.findOneAndUpdate(
        { tenant_id: tenant._id, branch_code: bSeed.branch_code },
        { $setOnInsert: { ...bSeed, tenant_id: tenant._id, status: 'active' } },
        { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true }
      );
      branchMap[bSeed.branch_code] = branch;
    }

    const roles = await seedDefaultRolesForTenant(tenant._id);

    const usersToCreate =
      tenant.tenant_code === 'WANDERNEST'
        ? [
            {
              full_name: 'Aarav Mehta',
              email: 'admin@wandernest.in',
              phone: '+91 98290 11111',
              password: 'Password@123',
              role_id: roles[DEFAULT_ROLE_NAMES.TENANT_ADMIN]._id,
              branch_id: null,
            },
            {
              full_name: 'Riya Sharma',
              email: 'manager.jaipur@wandernest.in',
              phone: '+91 98290 22222',
              password: 'Password@123',
              role_id: roles[DEFAULT_ROLE_NAMES.BRANCH_MANAGER]._id,
              branch_id: branchMap.JAI._id,
            },
            {
              full_name: 'Karan Verma',
              email: 'accountant@wandernest.in',
              phone: '+91 98290 33333',
              password: 'Password@123',
              role_id: roles[DEFAULT_ROLE_NAMES.ACCOUNTANT]._id,
              branch_id: null,
            },
            {
              full_name: 'Neha Joshi',
              email: 'executive.jaipur@wandernest.in',
              phone: '+91 98290 44444',
              password: 'Password@123',
              role_id: roles[DEFAULT_ROLE_NAMES.TRAVEL_EXECUTIVE]._id,
              branch_id: branchMap.JAI._id,
            },
          ]
        : [
            {
              full_name: 'Vikram Kapoor',
              email: 'admin@skylinevoyages.in',
              phone: '+91 98200 55555',
              password: 'Password@123',
              role_id: roles[DEFAULT_ROLE_NAMES.TENANT_ADMIN]._id,
              branch_id: null,
            },
          ];

    for (const uSeed of usersToCreate) {
      const existingUser = await User.findOne({
        tenant_id: tenant._id,
        email: uSeed.email,
      });
      if (!existingUser) {
        await User.create({
          tenant_id: tenant._id,
          ...uSeed,
          status: 'active',
        });
      }
    }

    summary.push({
      tenant_code: tenant.tenant_code,
      tenant_id: String(tenant._id),
      branches: Object.keys(branchMap),
      roles: Object.keys(roles),
    });
  }

  return summary;
}

if (import.meta.url === `file:///${process.argv[1].replace(/\\/g, '/')}`) {
  connectDatabase()
    .then(async () => {
      const summary = await seedSampleData();
      console.log('Seed completed:', JSON.stringify(summary, null, 2));
      await disconnectDatabase();
      process.exit(0);
    })
    .catch(async (err) => {
      console.error('Seed failed:', err);
      await disconnectDatabase();
      process.exit(1);
    });
}
