import { Router } from 'express';
import {
  issuePlatformAdminToken,
  verifyPlatformAdminCredentials,
} from '../middlewares/platformAdmin.js';
import { AppError } from '../utils/AppError.js';

const router = Router();

router.post('/auth/login', (req, res, next) => {
  try {
    const { email, password } = req.body || {};
    if (!email || !password) {
      throw new AppError('email and password are required', 400, 'VALIDATION_ERROR');
    }

    if (!verifyPlatformAdminCredentials(email, password)) {
      throw new AppError('Invalid platform super admin credentials', 401, 'INVALID_CREDENTIALS');
    }

    const token = issuePlatformAdminToken(String(email).trim().toLowerCase());
    res.status(200).json({
      success: true,
      data: {
        token,
        token_type: 'Bearer',
        role: 'PLATFORM_SUPER_ADMIN',
        email: String(email).trim().toLowerCase(),
      },
    });
  } catch (err) {
    next(err);
  }
});

export default router;
