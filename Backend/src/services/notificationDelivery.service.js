import nodemailer from 'nodemailer';
import { toObjectId } from '../utils/objectId.js';
import { Tenant } from '../models/tenant.model.js';
import { Notification } from '../models/notification.model.js';
import { emitNotificationNew } from '../realtime/socket.js';

function renderTemplate(templateKey, { tenantName, data = {} }) {
  switch (templateKey) {
    case 'booking_confirmed':
      return {
        subject: `[${tenantName}] Booking Confirmed: ${data.booking_number}`,
        body: `Dear ${data.customer_name || 'Traveler'}, your booking ${data.booking_number} (${data.destination || 'Travel'}) is confirmed. Total: INR ${data.total_amount}.`,
        sms: `${tenantName}: Booking ${data.booking_number} confirmed. Total INR ${data.total_amount}.`,
      };
    case 'booking_cancelled':
      return {
        subject: `[${tenantName}] Booking Cancelled: ${data.booking_number}`,
        body: `Dear ${data.customer_name || 'Traveler'}, your booking ${data.booking_number} has been cancelled.`,
        sms: `${tenantName}: Booking ${data.booking_number} has been cancelled.`,
      };
    case 'booking_status_updated':
      return {
        subject: `[${tenantName}] Booking Status Update: ${data.booking_number}`,
        body: `Booking ${data.booking_number} status is now ${data.status}.`,
        sms: `${tenantName}: Booking ${data.booking_number} status updated to ${data.status}.`,
      };
    case 'invoice_generated':
      return {
        subject: `[${tenantName}] Sales Invoice ${data.invoice_number}`,
        body: `Invoice ${data.invoice_number} for INR ${data.grand_total} has been generated for booking ${data.booking_number || '-'}.`,
        sms: `${tenantName}: Invoice ${data.invoice_number} (INR ${data.grand_total}) generated.`,
      };
    case 'payment_success':
      return {
        subject: `[${tenantName}] Payment Received: ${data.receipt_number || data.payment_reference}`,
        body: `We received INR ${data.amount} via ${data.payment_method} (Ref: ${data.payment_reference}). Receipt: ${data.receipt_number}.`,
        sms: `${tenantName}: Payment of INR ${data.amount} received. Receipt ${data.receipt_number}.`,
      };
    case 'payment_failed':
      return {
        subject: `[${tenantName}] Payment Failed: ${data.payment_reference}`,
        body: `Payment attempt ${data.payment_reference} for INR ${data.amount} failed (${data.failure_reason || 'Simulated failure'}). Please retry.`,
        sms: `${tenantName}: Payment ${data.payment_reference} failed. Please retry.`,
      };
    default:
      return {
        subject: data.title || `[${tenantName}] Notification`,
        body: data.message || '',
        sms: data.message || '',
      };
  }
}

async function deliverEmail({ to, subject, text }) {
  const provider = String(process.env.EMAIL_PROVIDER || 'sandbox').toLowerCase();
  if (provider !== 'smtp' || !process.env.SMTP_HOST) {
    // Sandbox transport using nodemailer jsonTransport (does not fake external delivery)
    const transporter = nodemailer.createTransport({ jsonTransport: true });
    const info = await transporter.sendMail({
      from: process.env.EMAIL_FROM || 'noreply@travelpro.local',
      to,
      subject,
      text,
    });
    return { status: 'sandbox_sent', messageId: info.messageId };
  }

  const transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT || 587),
    secure: process.env.SMTP_SECURE === 'true',
    auth: process.env.SMTP_USER
      ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS }
      : undefined,
  });

  const info = await transporter.sendMail({
    from: process.env.EMAIL_FROM || process.env.SMTP_USER,
    to,
    subject,
    text,
  });
  return { status: 'sent', messageId: info.messageId };
}

async function deliverSms({ to, message }) {
  const provider = String(process.env.SMS_PROVIDER || 'sandbox').toLowerCase();
  if (provider !== 'webhook' || !process.env.SMS_API_URL) {
    return { status: 'sandbox_sent' };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch(process.env.SMS_API_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(process.env.SMS_API_KEY ? { Authorization: `Bearer ${process.env.SMS_API_KEY}` } : {}),
      },
      body: JSON.stringify({
        sender_id: process.env.SMS_SENDER_ID || 'TRVLPR',
        to,
        message,
      }),
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new Error(`SMS provider returned HTTP ${res.status}`);
    }
    return { status: 'sent' };
  } finally {
    clearTimeout(timer);
  }
}

async function deliverWithRetry(fn, maxRetries = 2) {
  let attempt = 0;
  let lastError = null;
  while (attempt <= maxRetries) {
    try {
      const result = await fn();
      return { ok: true, result, retries: attempt };
    } catch (err) {
      lastError = err;
      attempt += 1;
    }
  }
  return { ok: false, error: lastError, retries: attempt - 1 };
}

/**
 * Dispatch Email and/or SMS notifications with duplicate prevention (event_key),
 * tenant-aware templates, retry handling, and delivery failure logging.
 */
export async function dispatchChannelNotifications({
  tenantId,
  branchId = null,
  module,
  templateKey,
  eventKey,
  recipientEmail = '',
  recipientPhone = '',
  entityType = '',
  entityId = '',
  data = {},
  channels = ['email', 'sms'],
}) {
  const tenant = await Tenant.findOne({ _id: toObjectId(tenantId) }).select('tenant_name');
  const tenantName = tenant?.tenant_name || 'TravelPro';
  const rendered = renderTemplate(templateKey, { tenantName, data });
  const results = [];
  const normalizedPhone = String(recipientPhone || '').replace(/\D/g, '').slice(-10);
  const safeRecipientPhone = /^[1-9]\d{9}$/.test(normalizedPhone) ? normalizedPhone : '';

  for (const channel of channels) {
    if (channel === 'email' && !recipientEmail) continue;
    if (channel === 'sms' && !safeRecipientPhone) continue;

    const scopedKey = eventKey ? `${eventKey}:${channel}` : null;
    if (scopedKey) {
      const existing = await Notification.findOne({
        tenant_id: toObjectId(tenantId),
        channel,
        event_key: scopedKey,
      });
      if (existing) {
        results.push(existing.toJSON());
        continue;
      }
    }

    const notif = await Notification.create({
      tenant_id: toObjectId(tenantId),
      branch_id: branchId ? toObjectId(branchId) : null,
      module,
      type: templateKey.includes('failed') ? 'warning' : 'info',
      channel,
      event_key: scopedKey,
      recipient_email: channel === 'email' ? recipientEmail : '',
      recipient_phone: channel === 'sms' ? safeRecipientPhone : '',
      title: rendered.subject,
      message: channel === 'email' ? rendered.body : rendered.sms,
      entity_type: entityType,
      entity_id: entityId ? String(entityId) : '',
      delivery_status: 'pending',
    });

    const outcome = await deliverWithRetry(
      () =>
        channel === 'email'
          ? deliverEmail({ to: recipientEmail, subject: rendered.subject, text: rendered.body })
          : deliverSms({ to: safeRecipientPhone, message: rendered.sms }),
      2
    );

    notif.retry_count = outcome.retries;
    if (outcome.ok) {
      notif.delivery_status = outcome.result.status;
      notif.sent_at = new Date();
      notif.last_error = '';
    } else {
      notif.delivery_status = 'failed';
      notif.last_error = outcome.error?.message || 'Delivery failed';
    }

    await notif.save();
    const json = notif.toJSON();
    emitNotificationNew(json);
    results.push(json);
  }

  return results;
}
