import { Router } from 'express';
import { ACTIONS, MODULES } from '../constants/permissions.js';
import { authenticate } from '../middlewares/authenticate.js';
import { authorizePermission } from '../middlewares/authorizePermission.js';
import { enforceBranchAccess } from '../middlewares/branchAccess.js';
import { enforceTenantAccess } from '../middlewares/tenantAccess.js';
import { validateObjectId } from '../middlewares/validateObjectId.js';
import { AppError } from '../utils/AppError.js';
import {
  createManualJournalEntry,
  getJournalEntryById,
  listJournalEntries,
  postJournalEntry,
  reverseJournalEntry,
  updateDraftJournalEntry,
} from '../services/journalEntry.service.js';

const router = Router();

router.use(authenticate, enforceTenantAccess, enforceBranchAccess());

router.post(
  '/',
  authorizePermission(MODULES.ACCOUNTING_TAXATION, ACTIONS.CREATE),
  async (req, res, next) => {
    try {
      const entry = await createManualJournalEntry({
        tenantId: req.user.tenant_id,
        branchScope: req.branchScope || null,
        actorUserId: req.user.user_id,
        payload: req.body,
      });
      res.status(201).json({ success: true, data: entry });
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  '/',
  authorizePermission(MODULES.ACCOUNTING_TAXATION, ACTIONS.VIEW),
  async (req, res, next) => {
    try {
      const result = await listJournalEntries({
        tenantId: req.user.tenant_id,
        branchScope: req.branchScope || null,
        queryParams: req.query,
      });
      res.status(200).json({ success: true, data: result.items, pagination: result.pagination });
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  '/:id',
  validateObjectId('id'),
  authorizePermission(MODULES.ACCOUNTING_TAXATION, ACTIONS.VIEW),
  async (req, res, next) => {
    try {
      const entry = await getJournalEntryById({
        tenantId: req.user.tenant_id,
        entryId: req.params.id,
        branchScope: req.branchScope || null,
      });
      res.status(200).json({ success: true, data: entry });
    } catch (err) {
      next(err);
    }
  }
);

router.put(
  '/:id',
  validateObjectId('id'),
  authorizePermission(MODULES.ACCOUNTING_TAXATION, ACTIONS.EDIT),
  async (req, res, next) => {
    try {
      const entry = await updateDraftJournalEntry({
        tenantId: req.user.tenant_id,
        entryId: req.params.id,
        branchScope: req.branchScope || null,
        actorUserId: req.user.user_id,
        payload: req.body,
      });
      res.status(200).json({ success: true, data: entry });
    } catch (err) {
      next(err);
    }
  }
);

router.delete(
  '/:id',
  validateObjectId('id'),
  authorizePermission(MODULES.ACCOUNTING_TAXATION, ACTIONS.APPROVE),
  async (req, res, next) => {
    try {
      await getJournalEntryById({
        tenantId: req.user.tenant_id,
        entryId: req.params.id,
        branchScope: req.branchScope || null,
      });
      return next(
        new AppError(
          'Journal entries cannot be deleted; use POST /api/v1/journal-entries/:id/reverse for corrections',
          403,
          'JOURNAL_DELETION_FORBIDDEN'
        )
      );
    } catch (err) {
      return next(err);
    }
  }
);

router.post(
  '/:id/post',
  validateObjectId('id'),
  authorizePermission(MODULES.ACCOUNTING_TAXATION, ACTIONS.APPROVE),
  async (req, res, next) => {
    try {
      const entry = await postJournalEntry({
        tenantId: req.user.tenant_id,
        entryId: req.params.id,
        branchScope: req.branchScope || null,
        actorUserId: req.user.user_id,
      });
      res.status(200).json({ success: true, data: entry });
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  '/:id/reverse',
  validateObjectId('id'),
  authorizePermission(MODULES.ACCOUNTING_TAXATION, ACTIONS.APPROVE),
  async (req, res, next) => {
    try {
      const result = await reverseJournalEntry({
        tenantId: req.user.tenant_id,
        entryId: req.params.id,
        branchScope: req.branchScope || null,
        actorUserId: req.user.user_id,
        reason: req.body?.reason || '',
      });
      res.status(201).json({ success: true, data: result });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
