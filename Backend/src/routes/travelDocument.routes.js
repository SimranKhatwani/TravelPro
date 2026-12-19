/**
 * Travel Document routes (`/api/v1/travel-documents`).
 * Module: Travel Operations.
 * Enforces JWT auth, tenant isolation, and branch scoping.
 * Uses Multer memory storage with MIME allow-list and 10 MB size cap to upload
 * single (`/`) or batch (`/batch`, max 10 files) documents into GridFS/local/S3
 * storage, plus inline preview (`/:id/view`) and download (`/:id/download`) streams.
 */
import { Router } from 'express';
import multer from 'multer';
import { ACTIONS, MODULES } from '../constants/permissions.js';
import { authenticate } from '../middlewares/authenticate.js';
import { authorizePermission } from '../middlewares/authorizePermission.js';
import { enforceBranchAccess } from '../middlewares/branchAccess.js';
import { enforceTenantAccess } from '../middlewares/tenantAccess.js';
import { validateObjectId } from '../middlewares/validateObjectId.js';
import { AppError } from '../utils/AppError.js';
import {
  ALLOWED_DOCUMENT_MIME_TYPES,
  MAX_DOCUMENT_SIZE_BYTES,
} from '../utils/storageProvider.js';
import {
  createBatchTravelDocuments,
  createTravelDocument,
  deleteTravelDocument,
  downloadTravelDocumentBuffer,
  getTravelDocumentById,
  listTravelDocuments,
  updateTravelDocument,
  updateTravelDocumentStatus,
} from '../services/travelDocument.service.js';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_DOCUMENT_SIZE_BYTES },
  fileFilter(req, file, cb) {
    if (!ALLOWED_DOCUMENT_MIME_TYPES.has(file.mimetype)) {
      return cb(new AppError(`Unsupported file type: ${file.mimetype}`, 400, 'UNSUPPORTED_FILE_TYPE'));
    }
    return cb(null, true);
  },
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

router.post(
  '/batch',
  authorizePermission(MODULES.TRAVEL_OPERATIONS, ACTIONS.CREATE),
  upload.array('files', 10),
  async (req, res, next) => {
    try {
      const docs = await createBatchTravelDocuments({
        tenantId: req.user.tenant_id,
        branchScope: req.branchScope || null,
        actorUserId: req.user.user_id,
        files: req.files || [],
        payload: req.body,
      });
      res.status(201).json({ success: true, data: docs });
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
  '/:id/view',
  validateObjectId('id'),
  authorizePermission(MODULES.TRAVEL_OPERATIONS, ACTIONS.VIEW),
  async (req, res, next) => {
    try {
      const { buffer, fileName, mimeType } = await downloadTravelDocumentBuffer({
        tenantId: req.user.tenant_id,
        documentId: req.params.id,
        branchScope: req.branchScope || null,
      });
      res.setHeader('Content-Type', mimeType);
      res.setHeader('Content-Disposition', `inline; filename="${fileName}"`);
      res.status(200).send(buffer);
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
      const { buffer, fileName, mimeType } = await downloadTravelDocumentBuffer({
        tenantId: req.user.tenant_id,
        documentId: req.params.id,
        branchScope: req.branchScope || null,
      });
      const disposition = req.query.inline === '1' ? 'inline' : 'attachment';
      res.setHeader('Content-Type', mimeType);
      res.setHeader('Content-Disposition', `${disposition}; filename="${fileName}"`);
      res.status(200).send(buffer);
    } catch (err) {
      next(err);
    }
  }
);

router.put(
  '/:id',
  validateObjectId('id'),
  authorizePermission(MODULES.TRAVEL_OPERATIONS, ACTIONS.EDIT),
  upload.single('file'),
  async (req, res, next) => {
    try {
      const doc = await updateTravelDocument({
        tenantId: req.user.tenant_id,
        documentId: req.params.id,
        branchScope: req.branchScope || null,
        actorUserId: req.user.user_id,
        file: req.file || null,
        payload: req.body,
      });
      res.status(200).json({ success: true, data: doc });
    } catch (err) {
      next(err);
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
