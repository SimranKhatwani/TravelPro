import mongoose from 'mongoose';

const counterSchema = new mongoose.Schema(
  {
    _id: { type: String, required: true },
    seq: { type: Number, default: 0 },
  },
  { versionKey: false }
);

const Counter = mongoose.models.Counter || mongoose.model('Counter', counterSchema);

/**
 * Atomically generate a tenant-scoped sequential document number (e.g. "WNT-BKG-0001").
 */
export async function generateDocumentNumber(
  tenantId,
  docType,
  prefix = '',
  session = null
) {
  const key = `${String(tenantId)}:${docType}`;
  const opts = {
    upsert: true,
    returnDocument: 'after',
    ...(session ? { session } : {}),
  };
  const counter = await Counter.findOneAndUpdate(
    { _id: key },
    { $inc: { seq: 1 } },
    opts
  );
  const padded = String(counter.seq).padStart(4, '0');
  return `${prefix}${padded}`;
}
