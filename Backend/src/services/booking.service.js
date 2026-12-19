/**
 * @fileoverview Booking service managing the core travel booking lifecycle: atomic booking
 * creation with tax calculation, child services and passengers, state-machine status
 * transitions, branch access enforcement, audit logging, and event-keyed notifications.
 */
import { AppError } from '../utils/AppError.js';
import { buildDateRangeFilter } from '../utils/financialYear.js';
import { round2 } from '../utils/numbers.js';
import { isValidObjectId, sameObjectId, toObjectId } from '../utils/objectId.js';
import { buildPaginationMeta, parsePagination } from '../utils/pagination.js';
import { generateDocumentNumber } from '../utils/sequence.js';
import { calculateDocumentTaxes } from '../utils/taxCalculator.js';
import {
  validateBranchRef,
  validateEmployeeRef,
  validatePartyRef,
} from '../utils/tenantRefs.js';
import { withTransaction } from '../utils/withTransaction.js';
import { recordAuditLog } from './auditLog.service.js';
import { createNotification } from './notification.service.js';
import { dispatchChannelNotifications } from './notificationDelivery.service.js';
import { Party } from '../models/party.model.js';
import { getOrCreateTenantSettings } from './setting.service.js';
import { TravelDocument } from '../models/travelDocument.model.js';
import { Booking } from '../models/booking.model.js';
import { BookingPassenger } from '../models/bookingPassenger.model.js';
import { BookingService } from '../models/bookingService.model.js';

const ALLOWED_BOOKING_TRANSITIONS = {
  pending: ['confirmed', 'cancelled'],
  confirmed: ['in_progress', 'completed', 'cancelled'],
  in_progress: ['completed', 'cancelled'],
  completed: [],
  cancelled: [],
};

/**
 * Verifies that a booking exists in the tenant and belongs to the caller's `branchScope`
 * when branch-restricted, preventing cross-branch read or mutation access.
 *
 * @param {string|import('mongoose').Types.ObjectId} tenantId - Tenant identifier.
 * @param {string|import('mongoose').Types.ObjectId} bookingId - Booking identifier.
 * @param {string|import('mongoose').Types.ObjectId|null} branchScope - Enforced branch ID, or null for all-branch access.
 * @param {import('mongoose').ClientSession|null} [session=null] - Optional Mongoose session.
 * @returns {Promise<object>} Authorized Booking document.
 */
async function assertBookingAccess(tenantId, bookingId, branchScope, session = null) {
  const query = Booking.findOne({ _id: toObjectId(bookingId), tenant_id: toObjectId(tenantId) });
  if (session) query.session(session);
  const booking = await query;
  if (!booking) throw new AppError('Booking not found', 404, 'BOOKING_NOT_FOUND');
  if (branchScope && !sameObjectId(booking.branch_id, branchScope)) {
    throw new AppError('Forbidden: booking belongs to another branch', 403, 'BRANCH_ACCESS_DENIED');
  }
  return booking;
}

/**
 * Creates a booking along with its itemized services and passenger manifest inside a single
 * atomic transaction. Computes GST/tax totals based on place of supply vs. company state,
 * logs an audit entry and in-app notification, and dispatches external channel alerts
 * (`booking_confirmed`) only after the transaction commits so failed writes never send emails/SMS.
 *
 * @param {object} params
 * @param {string|import('mongoose').Types.ObjectId} params.tenantId - Tenant identifier.
 * @param {string|import('mongoose').Types.ObjectId|null} params.branchScope - Branch scope enforced for restricted users.
 * @param {string|import('mongoose').Types.ObjectId} params.actorUserId - Acting user ID.
 * @param {object} [params.payload={}] - Booking header, `services[]`, and optional `passengers[]`.
 * @returns {Promise<object>} Created booking with nested `services` and `passengers`.
 */
export async function createBooking({ tenantId, branchScope, actorUserId, payload = {} }) {
  const {
    party_id,
    branch_id = null,
    assigned_employee_id = null,
    services = [],
    passengers = [],
  } = payload;

  if (!party_id) {
    throw new AppError('party_id is required', 400, 'VALIDATION_ERROR');
  }
  if (!Array.isArray(services) || services.length === 0) {
    throw new AppError('Booking must contain at least one service', 400, 'VALIDATION_ERROR');
  }

  return withTransaction(async (session) => {
    const party = await validatePartyRef(
      tenantId,
      party_id,
      ['customer', 'corporate', 'agent'],
      session
    );
    const branch = await validateBranchRef(tenantId, branch_id, branchScope, session);
    const employee = await validateEmployeeRef(tenantId, assigned_employee_id, session);
    const settings = await getOrCreateTenantSettings(tenantId);

    const taxCalc = calculateDocumentTaxes({
      items: services.map((s) => ({
        ...s,
        unit_price: s.selling_price ?? s.unit_price ?? s.rate ?? 0,
      })),
      companyState: settings.company_state,
      companyStateCode: settings.company_state_code,
      placeOfSupply: payload.place_of_supply || party.state || settings.company_state,
      placeOfSupplyCode: party.state_code || '',
      customTaxRules: settings.tax_rules || {},
    });

    const prefix = settings.number_prefixes?.booking || 'BKG-';
    const bookingNumber = await generateDocumentNumber(tenantId, 'booking', prefix, session);
    const initialStatus = ['pending', 'confirmed'].includes(payload.booking_status)
      ? payload.booking_status
      : 'confirmed';

    const createOpts = session ? { session } : undefined;
    const [booking] = await Booking.create(
      [
        {
          tenant_id: toObjectId(tenantId),
          branch_id: branch ? branch._id : null,
          booking_number: bookingNumber,
          party_id: party._id,
          assigned_employee_id: employee ? employee._id : null,
          booking_date: payload.booking_date || new Date(),
          travel_start_date: payload.travel_start_date || null,
          travel_end_date: payload.travel_end_date || null,
          destination: payload.destination || '',
          booking_status: initialStatus,
          subtotal: taxCalc.subtotal,
          discount: taxCalc.discount_amount,
          taxes: taxCalc.total_tax,
          total_amount: taxCalc.grand_total,
          amount_paid: 0,
          balance_amount: taxCalc.grand_total,
          notes: payload.notes || '',
          status_history: [
            {
              status: initialStatus,
              changed_at: new Date(),
              changed_by: toObjectId(actorUserId),
              remark: 'Booking created',
            },
          ],
          created_by: toObjectId(actorUserId),
        },
      ],
      createOpts
    );

    const serviceDocs = [];
    for (let i = 0; i < taxCalc.items.length; i += 1) {
      const calc = taxCalc.items[i];
      const raw = services[i];
      let supplierPartyId = null;
      if (raw.supplier_party_id) {
        const supplier = await validatePartyRef(
          tenantId,
          raw.supplier_party_id,
          ['vendor', 'supplier', 'agent'],
          session
        );
        supplierPartyId = supplier._id;
      }
      serviceDocs.push({
        tenant_id: toObjectId(tenantId),
        booking_id: booking._id,
        service_type: calc.service_type,
        supplier_party_id: supplierPartyId,
        provider_name: raw.provider_name || '',
        reference_number: raw.reference_number || '',
        description: raw.description || calc.service_type,
        service_start_date: raw.service_start_date || null,
        service_end_date: raw.service_end_date || null,
        quantity: calc.quantity,
        cost_price: round2(raw.cost_price ?? 0),
        selling_price: calc.unit_price,
        discount: calc.discount,
        tax_rate: calc.tax_rate,
        tax_amount: calc.tax_amount,
        total_amount: calc.line_total,
        service_status: raw.service_status || 'confirmed',
      });
    }

    const createdServices = await BookingService.insertMany(serviceDocs, createOpts);

    let createdPassengers = [];
    if (Array.isArray(passengers) && passengers.length > 0) {
      createdPassengers = await BookingPassenger.insertMany(
        passengers.map((p) => ({
          tenant_id: toObjectId(tenantId),
          booking_id: booking._id,
          passenger_name: p.passenger_name,
          passenger_type: p.passenger_type || 'adult',
          date_of_birth: p.date_of_birth || null,
          gender: p.gender || '',
          passport_number: p.passport_number || '',
          passport_expiry: p.passport_expiry || null,
          nationality: p.nationality || 'Indian',
          phone: p.phone || '',
          email: p.email || '',
        })),
        createOpts
      );
    }

    await recordAuditLog({
      tenantId,
      branchId: branch?._id || null,
      userId: actorUserId,
      module: 'travel_operations',
      action: 'create_booking',
      entityType: 'Booking',
      entityId: booking._id,
      summary: `Created booking ${booking.booking_number}`,
      session,
    });

    await createNotification({
      tenantId,
      branchId: branch?._id || null,
      module: 'travel_operations',
      type: 'success',
      title: 'New Booking Created',
      message: `Booking ${booking.booking_number} created for ${party.party_name}`,
      entityType: 'Booking',
      entityId: booking._id,
      session,
    });

    const createdPayload = {
      ...booking.toJSON(),
      services: createdServices.map((s) => s.toJSON()),
      passengers: createdPassengers.map((p) => p.toJSON()),
      _partyEmail: party.email,
      _partyPhone: party.phone,
      _partyName: party.party_name,
    };
    return createdPayload;
  }).then(async (res) => {
    const { _partyEmail, _partyPhone, _partyName, ...cleanBooking } = res;
    if (cleanBooking.booking_status === 'confirmed') {
      await dispatchChannelNotifications({
        tenantId,
        branchId: cleanBooking.branch_id,
        module: 'travel_operations',
        templateKey: 'booking_confirmed',
        eventKey: `booking_confirmed:${cleanBooking.booking_id}`,
        recipientEmail: _partyEmail || '',
        recipientPhone: _partyPhone || '',
        entityType: 'Booking',
        entityId: cleanBooking.booking_id,
        data: {
          booking_number: cleanBooking.booking_number,
          customer_name: _partyName,
          destination: cleanBooking.destination,
          total_amount: cleanBooking.total_amount,
        },
      }).catch(() => null);
    }
    return cleanBooking;
  });
}

/**
 * Lists paginated bookings for a tenant, enforcing `branchScope` when present and supporting
 * filtering by `branch_id`, `booking_status`, `party_id`, and booking date range.
 *
 * @param {object} params
 * @param {string|import('mongoose').Types.ObjectId} params.tenantId - Tenant identifier.
 * @param {string|import('mongoose').Types.ObjectId|null} params.branchScope - Optional branch restriction.
 * @param {object} [params.queryParams={}] - Pagination and filter parameters.
 * @returns {Promise<{items: Array<object>, pagination: object}>} Paginated Booking list.
 */
export async function listBookings({ tenantId, branchScope, queryParams = {} }) {
  const filter = { tenant_id: toObjectId(tenantId) };
  if (branchScope) filter.branch_id = toObjectId(branchScope);
  else if (queryParams.branch_id && isValidObjectId(queryParams.branch_id)) {
    filter.branch_id = toObjectId(queryParams.branch_id);
  }
  if (queryParams.booking_status) filter.booking_status = queryParams.booking_status;
  if (queryParams.party_id && isValidObjectId(queryParams.party_id)) {
    filter.party_id = toObjectId(queryParams.party_id);
  }

  const dateRange = buildDateRangeFilter(queryParams);
  if (dateRange) filter.booking_date = dateRange;

  const { page, limit, skip, sort } = parsePagination(queryParams);
  const [items, total] = await Promise.all([
    Booking.find(filter)
      .populate({ path: 'party_id', select: 'party_name party_type phone email' })
      .populate({ path: 'branch_id', select: 'branch_code branch_name' })
      .sort(sort)
      .skip(skip)
      .limit(limit),
    Booking.countDocuments(filter),
  ]);

  return {
    items: items.map((b) => b.toJSON()),
    pagination: buildPaginationMeta(total, page, limit),
  };
}

/**
 * Retrieves full booking details including populated party, branch, quotation/enquiry links,
 * line-item services, passengers, and uploaded travel documents while enforcing branch scope.
 *
 * @param {object} params
 * @param {string|import('mongoose').Types.ObjectId} params.tenantId - Tenant identifier.
 * @param {string|import('mongoose').Types.ObjectId} params.bookingId - Booking identifier.
 * @param {string|import('mongoose').Types.ObjectId|null} params.branchScope - Optional branch restriction.
 * @returns {Promise<object>} Hydrated Booking object with `services`, `passengers`, and `documents`.
 */
export async function getBookingById({ tenantId, bookingId, branchScope }) {
  const booking = await Booking.findOne({
    _id: toObjectId(bookingId),
    tenant_id: toObjectId(tenantId),
  })
    .populate({ path: 'party_id', select: 'party_name party_type phone email state state_code' })
    .populate({ path: 'branch_id', select: 'branch_code branch_name' })
    .populate({ path: 'quotation_id', select: 'quotation_number' })
    .populate({ path: 'enquiry_id', select: 'enquiry_number' });

  if (!booking) throw new AppError('Booking not found', 404, 'BOOKING_NOT_FOUND');
  if (branchScope && !sameObjectId(booking.branch_id?._id || booking.branch_id, branchScope)) {
    throw new AppError('Forbidden: booking belongs to another branch', 403, 'BRANCH_ACCESS_DENIED');
  }

  const [services, passengers, documents] = await Promise.all([
    BookingService.find({ booking_id: booking._id }).populate({
      path: 'supplier_party_id',
      select: 'party_name party_type',
    }),
    BookingPassenger.find({ booking_id: booking._id }),
    TravelDocument.find({ booking_id: booking._id, tenant_id: toObjectId(tenantId) }),
  ]);

  return {
    ...booking.toJSON(),
    services: services.map((s) => s.toJSON()),
    passengers: passengers.map((p) => p.toJSON()),
    documents: documents.map((d) => d.toJSON()),
  };
}

/**
 * Advances a booking's status along `ALLOWED_BOOKING_TRANSITIONS`, appends an entry to
 * `status_history`, records an audit log, and dispatches a deduplicated channel notification.
 *
 * @param {object} params
 * @param {string|import('mongoose').Types.ObjectId} params.tenantId - Tenant identifier.
 * @param {string|import('mongoose').Types.ObjectId} params.bookingId - Booking identifier.
 * @param {string|import('mongoose').Types.ObjectId|null} params.branchScope - Optional branch restriction.
 * @param {string|import('mongoose').Types.ObjectId} params.actorUserId - Acting user ID.
 * @param {string} params.status - Target booking status.
 * @param {string} [params.remark=''] - Optional transition remark stored in history.
 * @returns {Promise<object>} Updated Booking object.
 */
export async function updateBookingStatus({
  tenantId,
  bookingId,
  branchScope,
  actorUserId,
  status,
  remark = '',
}) {
  const booking = await assertBookingAccess(tenantId, bookingId, branchScope);
  const allowed = ALLOWED_BOOKING_TRANSITIONS[booking.booking_status] || [];

  if (!allowed.includes(status)) {
    throw new AppError(
      `Invalid booking status transition from "${booking.booking_status}" to "${status}"`,
      400,
      'INVALID_STATUS_TRANSITION'
    );
  }

  booking.booking_status = status;
  booking.status_history.push({
    status,
    changed_at: new Date(),
    changed_by: toObjectId(actorUserId),
    remark,
  });
  await booking.save();

  await recordAuditLog({
    tenantId,
    branchId: booking.branch_id,
    userId: actorUserId,
    module: 'travel_operations',
    action: 'update_booking_status',
    entityType: 'Booking',
    entityId: booking._id,
    summary: `Booking ${booking.booking_number} status updated to ${status}`,
  });

  const party = await Party.findOne({ _id: booking.party_id, tenant_id: toObjectId(tenantId) });
  const tplKey =
    status === 'cancelled'
      ? 'booking_cancelled'
      : status === 'confirmed'
        ? 'booking_confirmed'
        : 'booking_status_updated';
  await dispatchChannelNotifications({
    tenantId,
    branchId: booking.branch_id,
    module: 'travel_operations',
    templateKey: tplKey,
    eventKey: `booking_status:${booking._id}:${status}`,
    recipientEmail: party?.email || '',
    recipientPhone: party?.phone || '',
    entityType: 'Booking',
    entityId: booking._id,
    data: {
      booking_number: booking.booking_number,
      customer_name: party?.party_name || '',
      destination: booking.destination,
      total_amount: booking.total_amount,
      status,
    },
  }).catch(() => null);

  return booking.toJSON();
}

/**
 * Appends a new service line item to an open (non-cancelled, non-completed) booking inside
 * an atomic transaction, recalculating taxes and updating booking monetary totals and
 * remaining balance.
 *
 * @param {object} params
 * @param {string|import('mongoose').Types.ObjectId} params.tenantId - Tenant identifier.
 * @param {string|import('mongoose').Types.ObjectId} params.bookingId - Booking identifier.
 * @param {string|import('mongoose').Types.ObjectId|null} params.branchScope - Optional branch restriction.
 * @param {string|import('mongoose').Types.ObjectId} params.actorUserId - Acting user ID.
 * @param {object} [params.payload={}] - Service item fields (`service_type`, pricing, supplier, dates).
 * @returns {Promise<object>} Created BookingService object.
 */
export async function addBookingService({ tenantId, bookingId, branchScope, actorUserId, payload = {} }) {
  return withTransaction(async (session) => {
    const booking = await assertBookingAccess(tenantId, bookingId, branchScope, session);
    if (['cancelled', 'completed'].includes(booking.booking_status)) {
      throw new AppError('Cannot add services to a closed booking', 400, 'BOOKING_LOCKED');
    }

    const party = await validatePartyRef(tenantId, booking.party_id, null, session);
    const settings = await getOrCreateTenantSettings(tenantId);
    const taxCalc = calculateDocumentTaxes({
      items: [{ ...payload, unit_price: payload.selling_price ?? payload.unit_price ?? 0 }],
      companyState: settings.company_state,
      companyStateCode: settings.company_state_code,
      placeOfSupply: party.state || settings.company_state,
      placeOfSupplyCode: party.state_code || '',
      customTaxRules: settings.tax_rules || {},
    });
    const calc = taxCalc.items[0];

    let supplierPartyId = null;
    if (payload.supplier_party_id) {
      const supplier = await validatePartyRef(
        tenantId,
        payload.supplier_party_id,
        ['vendor', 'supplier', 'agent'],
        session
      );
      supplierPartyId = supplier._id;
    }

    const createOpts = session ? { session } : undefined;
    const [service] = await BookingService.create(
      [
        {
          tenant_id: toObjectId(tenantId),
          booking_id: booking._id,
          service_type: calc.service_type,
          supplier_party_id: supplierPartyId,
          provider_name: payload.provider_name || '',
          reference_number: payload.reference_number || '',
          description: payload.description || calc.service_type,
          service_start_date: payload.service_start_date || null,
          service_end_date: payload.service_end_date || null,
          quantity: calc.quantity,
          cost_price: round2(payload.cost_price ?? 0),
          selling_price: calc.unit_price,
          discount: calc.discount,
          tax_rate: calc.tax_rate,
          tax_amount: calc.tax_amount,
          total_amount: calc.line_total,
          service_status: payload.service_status || 'confirmed',
        },
      ],
      createOpts
    );

    booking.subtotal = round2(booking.subtotal + calc.quantity * calc.unit_price);
    booking.discount = round2(booking.discount + calc.discount);
    booking.taxes = round2(booking.taxes + calc.tax_amount);
    booking.total_amount = round2(booking.total_amount + calc.line_total);
    booking.balance_amount = round2(Math.max(0, booking.total_amount - booking.amount_paid));
    await booking.save(createOpts);

    await recordAuditLog({
      tenantId,
      branchId: booking.branch_id,
      userId: actorUserId,
      module: 'travel_operations',
      action: 'add_booking_service',
      entityType: 'BookingService',
      entityId: service._id,
      summary: `Added service ${service.service_type} to booking ${booking.booking_number}`,
      session,
    });

    return service.toJSON();
  });
}

/**
 * Updates the fulfillment status of an individual service line within a booking and records
 * an audit entry.
 *
 * @param {object} params
 * @param {string|import('mongoose').Types.ObjectId} params.tenantId - Tenant identifier.
 * @param {string|import('mongoose').Types.ObjectId} params.bookingId - Parent booking ID.
 * @param {string|import('mongoose').Types.ObjectId} params.serviceId - BookingService ID.
 * @param {string|import('mongoose').Types.ObjectId|null} params.branchScope - Optional branch restriction.
 * @param {string|import('mongoose').Types.ObjectId} params.actorUserId - Acting user ID.
 * @param {string} params.service_status - New service fulfillment status.
 * @returns {Promise<object>} Updated BookingService object.
 */
export async function updateBookingServiceStatus({
  tenantId,
  bookingId,
  serviceId,
  branchScope,
  actorUserId,
  service_status,
}) {
  const booking = await assertBookingAccess(tenantId, bookingId, branchScope);
  const service = await BookingService.findOne({
    _id: toObjectId(serviceId),
    booking_id: booking._id,
  });
  if (!service) {
    throw new AppError('Booking service not found', 404, 'BOOKING_SERVICE_NOT_FOUND');
  }
  service.service_status = service_status;
  await service.save();

  await recordAuditLog({
    tenantId,
    branchId: booking.branch_id,
    userId: actorUserId,
    module: 'travel_operations',
    action: 'update_service_status',
    entityType: 'BookingService',
    entityId: service._id,
    summary: `Service ${service.service_type} in ${booking.booking_number} set to ${service_status}`,
  });

  return service.toJSON();
}

/**
 * Adds a passenger record to an existing booking after verifying tenant and branch access.
 *
 * @param {object} params
 * @param {string|import('mongoose').Types.ObjectId} params.tenantId - Tenant identifier.
 * @param {string|import('mongoose').Types.ObjectId} params.bookingId - Booking identifier.
 * @param {string|import('mongoose').Types.ObjectId|null} params.branchScope - Optional branch restriction.
 * @param {object} [params.payload={}] - Passenger details (`passenger_name` required).
 * @returns {Promise<object>} Created BookingPassenger object.
 */
export async function addBookingPassenger({ tenantId, bookingId, branchScope, payload = {} }) {
  const booking = await assertBookingAccess(tenantId, bookingId, branchScope);
  if (!payload.passenger_name) {
    throw new AppError('passenger_name is required', 400, 'VALIDATION_ERROR');
  }
  const passenger = await BookingPassenger.create({
    tenant_id: toObjectId(tenantId),
    booking_id: booking._id,
    passenger_name: payload.passenger_name,
    passenger_type: payload.passenger_type || 'adult',
    date_of_birth: payload.date_of_birth || null,
    gender: payload.gender || '',
    passport_number: payload.passport_number || '',
    passport_expiry: payload.passport_expiry || null,
    nationality: payload.nationality || 'Indian',
    phone: payload.phone || '',
    email: payload.email || '',
  });
  return passenger.toJSON();
}

/**
 * Removes a passenger record from a booking after verifying branch-scoped booking access.
 *
 * @param {object} params
 * @param {string|import('mongoose').Types.ObjectId} params.tenantId - Tenant identifier.
 * @param {string|import('mongoose').Types.ObjectId} params.bookingId - Booking identifier.
 * @param {string|import('mongoose').Types.ObjectId} params.passengerId - Passenger identifier.
 * @param {string|import('mongoose').Types.ObjectId|null} params.branchScope - Optional branch restriction.
 * @returns {Promise<{deleted: boolean, passenger_id: string}>} Deletion confirmation.
 */
export async function removeBookingPassenger({ tenantId, bookingId, passengerId, branchScope }) {
  const booking = await assertBookingAccess(tenantId, bookingId, branchScope);
  const deleted = await BookingPassenger.findOneAndDelete({
    _id: toObjectId(passengerId),
    booking_id: booking._id,
  });
  if (!deleted) {
    throw new AppError('Passenger not found on this booking', 404, 'PASSENGER_NOT_FOUND');
  }
  return { deleted: true, passenger_id: passengerId };
}

/**
 * Returns the chronological `status_history` and current status for a booking.
 *
 * @param {object} params
 * @param {string|import('mongoose').Types.ObjectId} params.tenantId - Tenant identifier.
 * @param {string|import('mongoose').Types.ObjectId} params.bookingId - Booking identifier.
 * @param {string|import('mongoose').Types.ObjectId|null} params.branchScope - Optional branch restriction.
 * @returns {Promise<object>} Status summary and transition history array.
 */
export async function getBookingHistory({ tenantId, bookingId, branchScope }) {
  const booking = await assertBookingAccess(tenantId, bookingId, branchScope);
  return {
    booking_id: booking._id,
    booking_number: booking.booking_number,
    current_status: booking.booking_status,
    status_history: booking.status_history,
  };
}
