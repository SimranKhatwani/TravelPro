import { AppError } from '../utils/AppError.js';
import { isValidObjectId } from '../utils/objectId.js';

/**
 * Middleware factory to validate an ObjectId route parameter.
 * @param {string} [paramName='id']
 */
export function validateObjectId(paramName = 'id') {
  return function objectIdValidator(req, res, next) {
    const value = req.params?.[paramName];
    if (!isValidObjectId(value)) {
      return next(new AppError(`Invalid ${paramName} parameter`, 400, 'INVALID_OBJECT_ID'));
    }
    return next();
  };
}
