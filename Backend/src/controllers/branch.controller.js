import {
  createBranch,
  deleteBranch,
  getBranchById,
  listBranches,
  updateBranch,
} from '../services/branch.service.js';

export async function createBranchHandler(req, res, next) {
  try {
    const branch = await createBranch({
      tenantId: req.user.tenant_id,
      payload: req.body,
    });
    res.status(201).json({ success: true, data: branch });
  } catch (err) {
    next(err);
  }
}

export async function listBranchesHandler(req, res, next) {
  try {
    const branches = await listBranches({
      tenantId: req.user.tenant_id,
      branchScope: req.branchScope || null,
    });
    res.status(200).json({ success: true, data: branches });
  } catch (err) {
    next(err);
  }
}

export async function getBranchByIdHandler(req, res, next) {
  try {
    const branch = await getBranchById({
      tenantId: req.user.tenant_id,
      branchId: req.params.id,
      branchScope: req.branchScope || null,
    });
    res.status(200).json({ success: true, data: branch });
  } catch (err) {
    next(err);
  }
}

export async function updateBranchHandler(req, res, next) {
  try {
    const branch = await updateBranch({
      tenantId: req.user.tenant_id,
      branchId: req.params.id,
      branchScope: req.branchScope || null,
      payload: req.body,
    });
    res.status(200).json({ success: true, data: branch });
  } catch (err) {
    next(err);
  }
}

export async function deleteBranchHandler(req, res, next) {
  try {
    const result = await deleteBranch({
      tenantId: req.user.tenant_id,
      branchId: req.params.id,
      branchScope: req.branchScope || null,
    });
    res.status(200).json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}
