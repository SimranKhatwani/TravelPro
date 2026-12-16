import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { Router } from 'express';
import multer from 'multer';
import { ACTIONS, MODULES } from '../../constants/permissions.js';
import { authenticate } from '../../middlewares/authenticate.js';
import { authorizePermission } from '../../middlewares/authorizePermission.js';
import { enforceBranchAccess } from '../../middlewares/branchAccess.js';
import { enforceTenantAccess } from '../../middlewares/tenantAccess.js';
import { validateObjectId } from '../../middlewares/validateObjectId.js';
import { AppError } from '../../utils/AppError.js';
import {
  UPLOADS_ROOT,
  createTravelDocument,
  deleteTravelDocument,
  ensureTenantUploadDir,
  getTravelDocumentById,
  listTravelDocuments,
  updateTravelDocumentStatus,
} from './travelDocument.service.js';

const storage = multer.diskStorage({
  destination(req, file, cb) {
    try {
      const dir = ensureTenantUploadDir(req.user.tenant_id);
      cb(null, dir);
    } catch (err) {
      cb(err);
    }
  },
  filename(req, file, cb) {
    const ext = path.extname(file.originalname || '').toLowerCase();
    const safeName = `${Date.now()}-${crypto.randomBytes(6).toString('hex')}${ext}`;
    cb(null, safeName);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 10 * 1024 * 1024 },
});

const router = Router();

router.use(authenticate, enforceTenantAccess, enforceBranchAccess());

router.post(
  '/',
  authorizePermission(MODULES.TRAVEL_OPERATIONS, ACTIONS.CREATE),
  upload.single('file'),
  async (req, res, next) => {
    try {
      const doc = await createTravelDocument({
        tenantId: req.user.tenant_id,
        branchScope: req.branchScope || null,
        actorUserId: req.user.user_id,
        file: req.file || null,
        payload: req.body,
      });
      res.status(201).json({ success: true, data: doc });
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  '/',
  authorizePermission(MODULES.TRAVEL_OPERATIONS, ACTIONS.VIEW),
  async (req, res, next) => {
    try {
      const docs = await listTravelDocuments({
        tenantId: req.user.tenant_id,
        branchScope: req.branchScope || null,
        queryParams: req.query,
      });
      res.status(200).json({ success: true, data: docs });
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  '/:id',
  validateObjectId('id'),
  authorizePermission(MODULES.TRAVEL_OPERATIONS, ACTIONS.VIEW),
  async (req, res, next) => {
    try {
      const doc = await getTravelDocumentById({
        tenantId: req.user.tenant_id,
        documentId: req.params.id,
        branchScope: req.branchScope || null,
      });
      res.status(200).json({ success: true, data: doc.toJSON() });
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  '/:id/download',
  validateObjectId('id'),
  authorizePermission(MODULES.TRAVEL_OPERATIONS, ACTIONS.VIEW),
  async (req, res, next) => {
    try {
      const doc = await getTravelDocumentById({
        tenantId: req.user.tenant_id,
        documentId: req.params.id,
        branchScope: req.branchScope || null,
      });

      if (doc.file_url && doc.file_url.startsWith('/uploads/documents/')) {
        const absPath = path.resolve(process.cwd(), doc.file_url.replace(/^\//, ''));
        if (absPath.startsWith(UPLOADS_ROOT) && fs.existsSync(absPath)) {
          return res.download(absPath, doc.file_name);
        }
      }
      return next(new AppError('Stored document file not found on disk', 404, 'FILE_NOT_FOUND'));
    } catch (err) {
      return next(err);
    }
  }
);

router.patch(
  '/:id/status',
  validateObjectId('id'),
  authorizePermission(MODULES.TRAVEL_OPERATIONS, ACTIONS.EDIT),
  async (req, res, next) => {
    try {
      const doc = await updateTravelDocumentStatus({
        tenantId: req.user.tenant_id,
        documentId: req.params.id,
        branchScope: req.branchScope || null,
        actorUserId: req.user.user_id,
        status: req.body?.status,
      });
      res.status(200).json({ success: true, data: doc });
    } catch (err) {
      next(err);
    }
  }
);

router.delete(
  '/:id',
  validateObjectId('id'),
  authorizePermission(MODULES.TRAVEL_OPERATIONS, ACTIONS.DELETE),
  async (req, res, next) => {
    try {
      const result = await deleteTravelDocument({
        tenantId: req.user.tenant_id,
        documentId: req.params.id,
        branchScope: req.branchScope || null,
        actorUserId: req.user.user_id,
      });
      res.status(200).json({ success: true, data: result });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
