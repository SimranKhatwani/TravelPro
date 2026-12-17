import mongoose from 'mongoose';
import { createEntitySchema } from '../utils/schemaHelper.js';
import { phoneSchemaValidator } from '../utils/phone.js';

const { Schema } = mongoose;

const bookingPassengerSchema = createEntitySchema(
  {
    tenant_id: {
      type: Schema.Types.ObjectId,
      ref: 'Tenant',
      default: null,
    },
    booking_id: {
      type: Schema.Types.ObjectId,
      ref: 'Booking',
      required: true,
      index: true,
    },
    passenger_name: {
      type: String,
      required: [true, 'passenger_name is required'],
      trim: true,
    },
    passenger_type: {
      type: String,
      enum: ['adult', 'child', 'infant'],
      default: 'adult',
    },
    date_of_birth: {
      type: Date,
      default: null,
    },
    gender: {
      type: String,
      enum: ['male', 'female', 'other', ''],
      default: '',
    },
    passport_number: {
      type: String,
      trim: true,
      uppercase: true,
      default: '',
    },
    passport_expiry: {
      type: Date,
      default: null,
    },
    nationality: {
      type: String,
      trim: true,
      default: 'Indian',
    },
    phone: {
      type: String,
      trim: true,
      default: '',
      validate: phoneSchemaValidator,
    },
    email: {
      type: String,
      trim: true,
      lowercase: true,
      default: '',
    },
  },
  { pk: 'passenger_id', collection: 'booking_passengers' }
);

bookingPassengerSchema.index({ tenant_id: 1, booking_id: 1 });

export const BookingPassenger =
  mongoose.models.BookingPassenger ||
  mongoose.model('BookingPassenger', bookingPassengerSchema);
