import { Router } from 'express';
import { ACTIONS, MODULES } from '../constants/permissions.js';
import { authenticate } from '../middlewares/authenticate.js';
import { authorizeAnyPermission } from '../middlewares/authorizePermission.js';
import { enforceTenantAccess } from '../middlewares/tenantAccess.js';
import { validateObjectId } from '../middlewares/validateObjectId.js';
import { createParty, deleteParty, getPartyById, listParties, updateParty } from '../services/party.service.js';

const router = Router();

router.use(authenticate, enforceTenantAccess);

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

router.get('/', canReadParties, async (req, res, next) => {
  try {
    const result = await listParties({ tenantId: req.user.tenant_id, queryParams: req.query });
    res.status(200).json({ success: true, data: result.items, pagination: result.pagination });
  } catch (err) {
    next(err);
  }
});

router.get('/:id', validateObjectId('id'), canReadParties, async (req, res, next) => {
  try {
    const party = await getPartyById({ tenantId: req.user.tenant_id, partyId: req.params.id });
    res.status(200).json({ success: true, data: party });
  } catch (err) {
    next(err);
  }
});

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
