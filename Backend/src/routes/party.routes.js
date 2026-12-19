/**
 * @file Party (Customers, Vendors, and Agents) Master routes.
 * @module routes/party
 *
 * Mount path: `/api/v1/parties`
 *
 * Global router middlewares:
 * - `authenticate`: Validates the tenant user's JWT access token.
 * - `enforceTenantAccess`: Enforces strict tenant isolation (party records are tenant-wide).
 *
 * RBAC permission boundaries:
 * - Read (`GET /`, `GET /:id`): `travel_operations.view`, `sales_purchases.view`,
 *   `financial_management.view`, or `administration.view`.
 * - Write (`POST /`, `PUT /:id`, `DELETE /:id`): `travel_operations.create`,
 *   `sales_purchases.create`, `sales_purchases.edit`, or `administration.manage`.
 */
import { Router } from 'express';
import { ACTIONS, MODULES } from '../constants/permissions.js';
import { authenticate } from '../middlewares/authenticate.js';
import { authorizeAnyPermission } from '../middlewares/authorizePermission.js';
import { enforceTenantAccess } from '../middlewares/tenantAccess.js';
import { validateObjectId } from '../middlewares/validateObjectId.js';
import { createParty, deleteParty, getPartyById, listParties, updateParty } from '../services/party.service.js';

const router = Router();

router.use(authenticate, enforceTenantAccess);

// Shared RBAC guards allowing cross-module party directory lookup and management
const canReadParties = authorizeAnyPermission([
  [MODULES.TRAVEL_OPERATIONS, ACTIONS.VIEW],
  [MODULES.SALES_PURCHASES, ACTIONS.VIEW],
  [MODULES.FINANCIAL_MANAGEMENT, ACTIONS.VIEW],
  [MODULES.ADMINISTRATION, ACTIONS.VIEW],
]);

const canWriteParties = authorizeAnyPermission([
  [MODULES.TRAVEL_OPERATIONS, ACTIONS.CREATE],
  [MODULES.SALES_PURCHASES, ACTIONS.CREATE],
  [MODULES.SALES_PURCHASES, ACTIONS.EDIT],
  [MODULES.ADMINISTRATION, ACTIONS.MANAGE],
]);

// Create a customer, vendor, or agent party record
router.post('/', canWriteParties, async (req, res, next) => {
  try {
    const party = await createParty({
      tenantId: req.user.tenant_id,
      actorUserId: req.user.user_id,
      payload: req.body,
    });
    res.status(201).json({ success: true, data: party });
  } catch (err) {
    next(err);
  }
});

// Paginated list of tenant parties with optional query filters
router.get('/', canReadParties, async (req, res, next) => {
  try {
    const result = await listParties({ tenantId: req.user.tenant_id, queryParams: req.query });
    res.status(200).json({ success: true, data: result.items, pagination: result.pagination });
  } catch (err) {
    next(err);
  }
});

// Retrieve a single party record by ObjectId (`id`)
router.get('/:id', validateObjectId('id'), canReadParties, async (req, res, next) => {
  try {
    const party = await getPartyById({ tenantId: req.user.tenant_id, partyId: req.params.id });
    res.status(200).json({ success: true, data: party });
  } catch (err) {
    next(err);
  }
});

// Update an existing party record by ObjectId (`id`)
router.put('/:id', validateObjectId('id'), canWriteParties, async (req, res, next) => {
  try {
    const party = await updateParty({
      tenantId: req.user.tenant_id,
      partyId: req.params.id,
      actorUserId: req.user.user_id,
      payload: req.body,
    });
    res.status(200).json({ success: true, data: party });
  } catch (err) {
    next(err);
  }
});

// Delete or deactivate a party record by ObjectId (`id`)
router.delete('/:id', validateObjectId('id'), canWriteParties, async (req, res, next) => {
  try {
    const result = await deleteParty({
      tenantId: req.user.tenant_id,
      partyId: req.params.id,
      actorUserId: req.user.user_id,
    });
    res.status(200).json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
});

export default router;
