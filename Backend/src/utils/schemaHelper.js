import mongoose from 'mongoose';

const { Schema } = mongoose;

/**
 * Create a Mongoose Schema using an explicit ERD primary key name aliased to _id.
 * Strips internal _id and __v from JSON responses and sets `id: false`.
 *
 * @param {Record<string, any>} definition
 * @param {{ pk: string, collection?: string, timestamps?: boolean, transform?: Function }} options
 */
export function createEntitySchema(definition, { pk, collection, timestamps = true, transform } = {}) {
  if (!pk) {
    throw new Error('Primary key name (pk) is required for createEntitySchema');
  }

  const schemaDef = {
    _id: {
      type: Schema.Types.ObjectId,
      auto: true,
      alias: pk,
    },
    ...definition,
  };

  return new Schema(schemaDef, {
    ...(collection ? { collection } : {}),
    timestamps,
    id: false,
    toJSON: {
      virtuals: true,
      transform(doc, ret) {
        ret[pk] = ret._id;
        delete ret._id;
        delete ret.__v;
        if (typeof transform === 'function') {
          return transform(doc, ret);
        }
        return ret;
      },
    },
  });
}
