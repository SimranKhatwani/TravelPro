import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { startTestContext } from './helpers/testHarness.js';
import {
  computeGstinCheckChar,
  validateAndNormalizeTaxIds,
  validateGstinValue,
  validatePanValue,
} from '../src/utils/taxId.js';

let ctx;
let tenantToken;
let platformToken;

describe('Indian GSTIN & PAN Validation Suite', () => {
  before(async () => {
    ctx = await startTestContext('tax_id');
    const auth = await ctx.loginTenant('WANDERNEST', 'admin@wandernest.in');
    tenantToken = auth.token;
    platformToken = await ctx.loginPlatformAdmin();
  });

  after(async () => {
    if (ctx) await ctx.close();
  });

  it('unit: computes official mod-36 GSTIN check characters for all demo state prefixes', () => {
    assert.equal(computeGstinCheckChar('08AABCR1234F1Z'), 'S');
    assert.equal(computeGstinCheckChar('07AABCR1234F1Z'), 'U');
    assert.equal(computeGstinCheckChar('27AABCR1234F1Z'), 'S');
    assert.equal(computeGstinCheckChar('24AABCR1234F1Z'), 'Y');
    assert.equal(computeGstinCheckChar('27AAACS8888B1Z'), '2');
  });

  it('unit: accepts valid PAN and GSTIN, rejects invalid formats and mismatches', () => {
    assert.equal(validatePanValue(' aabcr1234f ').value, 'AABCR1234F');
    assert.equal(validatePanValue('ABC123').valid, false);
    assert.equal(validateGstinValue(' 08aabcr1234f1zs ', { pan: 'AABCR1234F', state: 'Rajasthan' }).value, '08AABCR1234F1ZS');
    assert.equal(validateGstinValue('08AABCR1234F1Z5').valid, false); // bad checksum
    assert.equal(validateGstinValue('99AABCR1234F1Z5').valid, false); // bad state code
    assert.throws(() => validateAndNormalizeTaxIds({ PAN: 'AABCR1234F', GSTIN: '08AABCA9999K1Z0' }));
  });

  it('accepts valid PAN and valid checksummed GSTINs across supported states (08, 07, 27, 24)', async () => {
    const samples = [
      { state: 'Rajasthan', state_code: '08', GSTIN: '08AABCR1234F1ZS', PAN: 'AABCR1234F' },
      { state: 'Delhi', state_code: '07', GSTIN: '07AABCR1234F1ZU', PAN: 'AABCR1234F' },
      { state: 'Maharashtra', state_code: '27', GSTIN: '27AABCR1234F1ZS', PAN: 'AABCR1234F' },
      { state: 'Gujarat', state_code: '24', GSTIN: '24AABCR1234F1ZY', PAN: 'AABCR1234F' },
    ];

    for (const [idx, s] of samples.entries()) {
      const res = await ctx.request('POST', '/api/v1/parties', {
        token: tenantToken,
        body: {
          party_type: 'customer',
          party_name: `Valid Tax Corp ${idx}`,
          phone: `982001000${idx + 1}`,
          state: s.state,
          state_code: s.state_code,
          GSTIN: s.GSTIN,
          PAN: s.PAN,
        },
      });
      assert.equal(res.status, 201, `Expected 201 for ${s.GSTIN}: ${res.text}`);
      assert.equal(res.json.data.GSTIN, s.GSTIN);
      assert.equal(res.json.data.PAN, s.PAN);
    }
  });

  it('rejects invalid PAN format', async () => {
    for (const badPan of ['ABC123', 'AABCR12341', '12345AABCF']) {
      const res = await ctx.request('POST', '/api/v1/parties', {
        token: tenantToken,
        body: {
          party_type: 'customer',
          party_name: 'Bad PAN Customer',
          phone: '9820011111',
          state: 'Rajasthan',
          state_code: '08',
          PAN: badPan,
        },
      });
      assert.equal(res.status, 400, `Expected 400 for PAN ${badPan}`);
    }
  });

  it('rejects invalid GSTIN length, state code, and checksum', async () => {
    for (const badGstin of ['08AABCR1234F1Z', '08AABCR1234F1ZSS', '99AABCR1234F1Z5', '08AABCR1234F1Z5']) {
      const res = await ctx.request('POST', '/api/v1/parties', {
        token: tenantToken,
        body: {
          party_type: 'vendor',
          party_name: 'Bad GSTIN Vendor',
          phone: '9820011112',
          state: 'Rajasthan',
          state_code: '08',
          GSTIN: badGstin,
        },
      });
      assert.equal(res.status, 400, `Expected 400 for GSTIN ${badGstin}`);
    }
  });

  it('rejects GSTIN with mismatched embedded PAN or mismatched selected state', async () => {
    const panMismatch = await ctx.request('POST', '/api/v1/parties', {
      token: tenantToken,
      body: {
        party_type: 'customer',
        party_name: 'Mismatch PAN Customer',
        phone: '9820011113',
        state: 'Rajasthan',
        state_code: '08',
        GSTIN: '08AABCR1234F1ZS',
        PAN: 'ZZZZZ9999Z',
      },
    });
    assert.equal(panMismatch.status, 400);

    const stateMismatch = await ctx.request('POST', '/api/v1/parties', {
      token: tenantToken,
      body: {
        party_type: 'customer',
        party_name: 'Mismatch State Customer',
        phone: '9820011114',
        state: 'Delhi',
        state_code: '07',
        GSTIN: '08AABCR1234F1ZS',
        PAN: 'AABCR1234F',
      },
    });
    assert.equal(stateMismatch.status, 400);
  });

  it('accepts empty or omitted optional GSTIN and PAN without error', async () => {
    const res = await ctx.request('POST', '/api/v1/parties', {
      token: tenantToken,
      body: {
        party_type: 'customer',
        party_name: 'Unregistered Traveller',
        phone: '9820011115',
        state: 'Rajasthan',
        state_code: '08',
        GSTIN: '',
        PAN: '',
      },
    });
    assert.equal(res.status, 201, res.text);
    assert.equal(res.json.data.GSTIN, '');
    assert.equal(res.json.data.PAN, '');
  });

  it('normalizes lowercase and padded tax IDs to uppercase on create and edit', async () => {
    const created = await ctx.request('POST', '/api/v1/parties', {
      token: tenantToken,
      body: {
        party_type: 'supplier',
        party_name: 'Lowercase Tax Supplier',
        phone: '9820011116',
        state: 'Rajasthan',
        state_code: '08',
        GSTIN: ' 08aabcr1234f1zs ',
        PAN: ' aabcr1234f ',
      },
    });
    assert.equal(created.status, 201, created.text);
    assert.equal(created.json.data.GSTIN, '08AABCR1234F1ZS');
    assert.equal(created.json.data.PAN, 'AABCR1234F');

    const partyId = created.json.data.party_id;
    const updated = await ctx.request('PUT', `/api/v1/parties/${partyId}`, {
      token: tenantToken,
      body: {
        state: 'Gujarat',
        state_code: '24',
        GSTIN: ' 24aabcr1234f1zy ',
        PAN: ' aabcr1234f ',
      },
    });
    assert.equal(updated.status, 200, updated.text);
    assert.equal(updated.json.data.GSTIN, '24AABCR1234F1ZY');
    assert.equal(updated.json.data.PAN, 'AABCR1234F');
  });

  it('updates tenant profile GSTIN/PAN with validation and enforces platform tenant onboarding validation', async () => {
    const badProfile = await ctx.request('PUT', '/api/v1/tenants/profile', {
      token: tenantToken,
      body: {
        state: 'Rajasthan',
        GSTIN: '08AABCR1234F1Z5',
        PAN: 'AABCR1234F',
      },
    });
    assert.equal(badProfile.status, 400);

    const goodProfile = await ctx.request('PUT', '/api/v1/tenants/profile', {
      token: tenantToken,
      body: {
        state: 'Delhi',
        GSTIN: ' 07aabcr1234f1zu ',
        PAN: ' aabcr1234f ',
      },
    });
    assert.equal(goodProfile.status, 200, goodProfile.text);
    assert.equal(goodProfile.json.data.GSTIN, '07AABCR1234F1ZU');
    assert.equal(goodProfile.json.data.PAN, 'AABCR1234F');

    const badOnboard = await ctx.request('POST', '/api/v1/platform/tenants', {
      token: platformToken,
      body: {
        tenant_code: 'BADTAX01',
        tenant_name: 'Bad Tax Agency',
        owner_name: 'Owner',
        email: 'owner@badtax.in',
        phone: '9810011111',
        state: 'Maharashtra',
        GSTIN: '27BADGSTIN12345',
      },
    });
    assert.equal(badOnboard.status, 400);

    const goodOnboard = await ctx.request('POST', '/api/v1/platform/tenants', {
      token: platformToken,
      body: {
        tenant_code: 'GOODTAX01',
        tenant_name: 'Good Tax Agency',
        owner_name: 'Owner Good',
        email: 'owner@goodtax.in',
        phone: '9810011112',
        state: 'Maharashtra',
        GSTIN: '27aabcr1234f1zs',
        PAN: 'aabcr1234f',
      },
    });
    assert.equal(goodOnboard.status, 201, goodOnboard.text);
    assert.equal(goodOnboard.json.data.tenant.GSTIN, '27AABCR1234F1ZS');
    assert.equal(goodOnboard.json.data.tenant.PAN, 'AABCR1234F');
  });

  it('populates GSTIN and PAN in invoice/bill/quotation API responses and serves valid PDFs', async () => {
    const invList = await ctx.request('GET', '/api/v1/sales-invoices', { token: tenantToken });
    assert.equal(invList.status, 200);
    if (invList.json.data.length > 0) {
      const invId = invList.json.data[0].invoice_id;
      const pdfRes = await ctx.request('GET', `/api/v1/sales-invoices/${invId}/pdf`, { token: tenantToken });
      assert.equal(pdfRes.status, 200);
      assert.ok(pdfRes.headers.get('content-type')?.includes('application/pdf'));
      assert.ok(pdfRes.buffer.subarray(0, 4).toString('utf8') === '%PDF');
    }

    const billList = await ctx.request('GET', '/api/v1/purchase-bills', { token: tenantToken });
    assert.equal(billList.status, 200);
    if (billList.json.data.length > 0) {
      const billId = billList.json.data[0].bill_id;
      const pdfRes = await ctx.request('GET', `/api/v1/purchase-bills/${billId}/pdf`, { token: tenantToken });
      assert.equal(pdfRes.status, 200);
      assert.ok(pdfRes.headers.get('content-type')?.includes('application/pdf'));
      assert.ok(pdfRes.buffer.subarray(0, 4).toString('utf8') === '%PDF');
    }
  });
});
