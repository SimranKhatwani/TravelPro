import mongoose from 'mongoose';

const STANDALONE_TX_ERRORS = [
  'Transaction numbers are only allowed on a replica set member or mongos',
  'Sessions are not supported',
  'does not support retryable writes',
];

function isTransactionUnsupportedError(err) {
  if (!err) return false;
  if (err.code === 20 || err.codeName === 'IllegalOperation') return true;
  const msg = String(err.message || '');
  return STANDALONE_TX_ERRORS.some((fragment) => msg.includes(fragment));
}

/**
 * Execute a callback inside a MongoDB transaction when supported by the topology,
 * falling back cleanly to non-transactional execution on standalone instances.
 * @template T
 * @param {(session: mongoose.ClientSession | null) => Promise<T>} work
 * @returns {Promise<T>}
 */
export async function withTransaction(work) {
  const session = await mongoose.startSession();
  try {
    let result;
    await session.withTransaction(async () => {
      result = await work(session);
    });
    return result;
  } catch (err) {
    if (isTransactionUnsupportedError(err)) {
      return work(null);
    }
    throw err;
  } finally {
    await session.endSession();
  }
}
