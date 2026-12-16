import { AppError } from '../../utils/AppError.js';
import { round2 } from '../../utils/numbers.js';
import { isValidObjectId, toObjectId } from '../../utils/objectId.js';
import { generateDocumentNumber } from '../../utils/sequence.js';
import { validateEmployeeRef, validatePartyRef } from '../../utils/tenantRefs.js';
import { withTransaction } from '../../utils/withTransaction.js';
import { recordAuditLog } from '../auditLogs/auditLog.service.js';
import { Booking } from '../bookings/booking.model.js';
import { BookingService } from '../bookings/bookingService.model.js';
import { createAndPostSystemJournal } from '../journalEntries/journalEntry.service.js';
import { getOrCreateTenantSettings } from '../settings/setting.service.js';
import { Commission } from './commission.model.js';
import { CommissionRule } from './commissionRule.model.js';

export async function createCommissionRule({ tenantId, payload = {} }) {
  const { rule_name, beneficiary_type, service_type = 'All', calculation_basis, rate } = payload;
  if (!rule_name || !beneficiary_type || rate === undefined) {
    throw new AppError(
      'rule_name, beneficiary_type, and rate are required',
      400,
      'VALIDATION_ERROR'
    );
  }
  const rule = await CommissionRule.create({
    tenant_id: toObjectId(tenantId),
    rule_name: String(rule_name).trim(),
    beneficiary_type,
    service_type,
    calculation_basis: calculation_basis || 'percentage_of_selling',
    rate: Number(rate),
    status: 'active',
  });
  return rule.toJSON();
}

export async function listCommissionRules({ tenantId }) {
  const rules = await CommissionRule.find({ tenant_id: toObjectId(tenantId) }).sort({ createdAt: -1 });
  return rules.map((r) => r.toJSON());
}

export async function calculateAndCreateCommission({
  tenantId,
  actorUserId,
  payload = {},
}) {
  const {
    booking_id,
    commission_rule_id = null,
    employee_id = null,
    party_id = null,
    commission_basis = null,
    rate = null,
    notes = '',
  } = payload;

  if (!isValidObjectId(booking_id)) {
    throw new AppError('Valid booking_id is required', 400, 'VALIDATION_ERROR');
  }

  const hasEmployee = Boolean(employee_id);
  const hasParty = Boolean(party_id);
  if (hasEmployee === hasParty) {
    throw new AppError(
      'A commission must have exactly one beneficiary: either employee_id or party_id',
      400,
      'INVALID_BENEFICIARY'
    );
  }

  return withTransaction(async (session) => {
    const bq = Booking.findOne({ _id: toObjectId(booking_id), tenant_id: toObjectId(tenantId) });
    if (session) bq.session(session);
    const booking = await bq;
    if (!booking) throw new AppError('Booking not found in this tenant', 404, 'BOOKING_NOT_FOUND');

    let employee = null;
    let party = null;
    if (hasEmployee) {
      employee = await validateEmployeeRef(tenantId, employee_id, session);
    } else {
      party = await validatePartyRef(tenantId, party_id, ['agent', 'vendor', 'supplier'], session);
    }

    let rule = null;
    if (commission_rule_id) {
      if (!isValidObjectId(commission_rule_id)) {
        throw new AppError('Invalid commission_rule_id', 400, 'INVALID_OBJECT_ID');
      }
      const rq = CommissionRule.findOne({
        _id: toObjectId(commission_rule_id),
        tenant_id: toObjectId(tenantId),
        status: 'active',
      });
      if (session) rq.session(session);
      rule = await rq;
      if (!rule) throw new AppError('Active commission rule not found', 404, 'RULE_NOT_FOUND');
    }

    const effectiveBasis = commission_basis || rule?.calculation_basis || 'percentage_of_selling';
    const effectiveRate = rate !== null && rate !== undefined ? Number(rate) : Number(rule?.rate ?? 0);

    const bsq = BookingService.find({ booking_id: booking._id });
    if (session) bsq.session(session);
    const services = await bsq;

    const totalSelling = round2(booking.subtotal || services.reduce((s, x) => s + x.selling_price * x.quantity, 0));
    const totalCost = round2(services.reduce((s, x) => s + Number(x.cost_price || 0) * x.quantity, 0));
    const margin = round2(Math.max(0, totalSelling - totalCost));

    let baseAmount = totalSelling;
    let commissionAmount = 0;

    if (effectiveBasis === 'percentage_of_selling') {
      baseAmount = totalSelling;
      commissionAmount = round2((baseAmount * effectiveRate) / 100);
    } else if (effectiveBasis === 'percentage_of_margin') {
      baseAmount = margin;
      commissionAmount = round2((baseAmount * effectiveRate) / 100);
    } else {
      baseAmount = totalSelling;
      commissionAmount = round2(effectiveRate);
    }

    if (commissionAmount <= 0) {
      throw new AppError('Calculated commission amount must be greater than 0', 400, 'INVALID_AMOUNT');
    }

    const settings = await getOrCreateTenantSettings(tenantId);
    const prefix = settings.number_prefixes?.commission || 'COM-';
    const commissionNumber = await generateDocumentNumber(tenantId, 'commission', prefix, session);
    const createOpts = session ? { session } : undefined;

    const [commission] = await Commission.create(
      [
        {
          tenant_id: toObjectId(tenantId),
          branch_id: booking.branch_id,
          commission_number: commissionNumber,
          booking_id: booking._id,
          commission_rule_id: rule ? rule._id : null,
          beneficiary_type: employee ? 'employee' : 'party',
          employee_id: employee ? employee._id : null,
          party_id: party ? party._id : null,
          commission_basis: effectiveBasis,
          base_amount: baseAmount,
          rate: effectiveRate,
          commission_amount: commissionAmount,
          settled_amount: 0,
          pending_amount: commissionAmount,
          status: 'approved',
          notes,
          created_by: toObjectId(actorUserId),
        },
      ],
      createOpts
    );

    const journal = await createAndPostSystemJournal({
      tenantId,
      branchId: booking.branch_id,
      entryDate: new Date(),
      voucherType: 'Commission',
      narration: `Commission ${commissionNumber} for booking ${booking.booking_number}`,
      sourceType: 'Commission',
      sourceId: commission._id,
      actorUserId,
      lines: [
        {
          account_code: '5004',
          debit_amount: commissionAmount,
          credit_amount: 0,
          description: `Commission expense ${commissionNumber}`,
        },
        {
          account_code: '2001',
          debit_amount: 0,
          credit_amount: commissionAmount,
          description: `Commission payable ${commissionNumber}`,
          party_id: party ? party._id : null,
        },
      ],
      session,
    });

    await recordAuditLog({
      tenantId,
      branchId: booking.branch_id,
      userId: actorUserId,
      module: 'financial_management',
      action: 'create_commission',
      entityType: 'Commission',
      entityId: commission._id,
      summary: `Generated commission ${commissionNumber} (${commissionAmount})`,
      session,
    });

    return { ...commission.toJSON(), journal: journal.entry };
  });
}

export async function listCommissions({ tenantId, branchScope, queryParams = {} }) {
  const filter = { tenant_id: toObjectId(tenantId) };
  if (branchScope) filter.branch_id = toObjectId(branchScope);
  if (queryParams.status) filter.status = queryParams.status;

  const items = await Commission.find(filter)
    .populate('booking_id', 'booking_number total_amount')
    .populate('employee_id', 'employee_code employee_name')
    .populate('party_id', 'party_name party_type')
    .sort({ createdAt: -1 });
  return items.map((c) => c.toJSON());
}
