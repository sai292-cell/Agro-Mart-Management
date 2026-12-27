/**
 * SMS Gateway Service
 * Handles SMS OTP delivery to mobile numbers using Fast2SMS, Twilio, or Mock console delivery in dev/test.
 */
import { env } from '../config/env.js';

/**
 * Normalizes phone number to standard 10-digit Indian mobile number
 * or E.164 format for international SMS
 * @param {string} phone
 * @returns {{ national: string, e164: string }}
 */
export function normalizePhoneNumber(phone) {
  const digits = String(phone).replace(/\D/g, '');
  if (digits.length === 10) {
    return { national: digits, e164: `+91${digits}` };
  }
  if (digits.length === 12 && digits.startsWith('91')) {
    return { national: digits.slice(2), e164: `+${digits}` };
  }
  return { national: digits, e164: digits.startsWith('+') ? digits : `+${digits}` };
}

/**
 * Masks a mobile phone number for safe audit logging
 * @param {string} phone
 * @returns {string} Masked phone number (e.g. +91 98*****321)
 */
function maskPhoneNumber(phone) {
  const s = String(phone || '');
  if (s.length <= 4) return '****';
  return `${s.slice(0, 3)}****${s.slice(-3)}`;
}

/**
 * Sends OTP SMS via configured SMS gateway (Fast2SMS, Twilio, or Mock in dev/test)
 * @param {string} phone - Target phone number
 * @param {string} otp - 6-digit OTP code
 * @returns {Promise<{ success: boolean, provider: string, message: string }>}
 */
export async function sendOtpSms(phone, otp) {
  const { national, e164 } = normalizePhoneNumber(phone);
  const maskedPhone = maskPhoneNumber(e164);

  if (!/^\d{10,15}$/.test(national)) {
    return {
      success: false,
      provider: env.SMS_PROVIDER || 'mock',
      message: 'Invalid mobile phone number format.',
    };
  }

  const messageText = `Your Shivshree Agro Mart login verification OTP is ${otp}. Valid for 5 minutes. Do not share this code.`;

  // Strictly honor explicit SMS_PROVIDER so non-prod mock mode never accidentally hits live SMS APIs
  const provider = env.SMS_PROVIDER || 'mock';
  const SMS_TIMEOUT_MS = 10000;

  // 0. Explicitly Disabled Provider (fails closed, never sends SMS or falls back to mock)
  if (provider === 'disabled') {
    return {
      success: false,
      provider: 'disabled',
      message: 'SMS service is disabled in this environment.',
    };
  }

  // 1. Fast2SMS Provider (Indian national SMS route)
  if (provider === 'fast2sms') {
    if (!env.FAST2SMS_API_KEY) {
      console.error(`❌ [SMS - Fast2SMS Error]: Missing FAST2SMS_API_KEY configuration.`);
      return {
        success: false,
        provider: 'fast2sms',
        message: 'Fast2SMS configuration incomplete. API key is missing.',
      };
    }

    try {
      console.log(`📱 [SMS - Fast2SMS] Dispatching OTP message to ${maskedPhone}...`);
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), SMS_TIMEOUT_MS);
      let response;
      try {
        response = await fetch('https://www.fast2sms.com/dev/bulkV2', {
          method: 'POST',
          headers: {
            'authorization': env.FAST2SMS_API_KEY,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            route: 'otp',
            variables_values: otp,
            numbers: national,
          }),
          signal: controller.signal,
        });
      } finally {
        clearTimeout(timeoutId);
      }

      const data = await response.json().catch(() => null);

      if (response.ok && data && (data.return === true || data.status_code === 200)) {
        console.log(`✅ [SMS - Fast2SMS] OTP sent successfully to ${maskedPhone}`);
        return { success: true, provider: 'fast2sms', message: 'OTP sent via Fast2SMS' };
      } else {
        const failureDetail = data?.message?.[0] || data?.message || `HTTP ${response.status}`;
        console.error(`❌ [SMS - Fast2SMS Error]: Delivery failed to ${maskedPhone} (${failureDetail})`);
        return {
          success: false,
          provider: 'fast2sms',
          message: env.NODE_ENV === 'production' ? 'SMS delivery failed. Please try again later.' : `Fast2SMS delivery failed: ${failureDetail}`,
        };
      }
    } catch (err) {
      const isTimeout = err?.name === 'AbortError';
      console.error(`❌ [SMS - Fast2SMS Exception]: ${isTimeout ? 'Request timed out' : 'Network request failed'} for ${maskedPhone}`);
      return {
        success: false,
        provider: 'fast2sms',
        message: env.NODE_ENV === 'production' ? 'SMS delivery failed. Please try again later.' : `Fast2SMS delivery error: ${isTimeout ? 'Timeout' : err.message}`,
      };
    }
  }

  // 2. Twilio Provider (International carrier delivery)
  if (provider === 'twilio') {
    const { TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_FROM_PHONE } = env;
    if (!TWILIO_ACCOUNT_SID || !TWILIO_AUTH_TOKEN || !TWILIO_FROM_PHONE) {
      console.error(`❌ [SMS - Twilio Error]: Incomplete Twilio credentials configured.`);
      return {
        success: false,
        provider: 'twilio',
        message: 'Twilio configuration incomplete. Required credentials missing.',
      };
    }

    try {
      console.log(`📱 [SMS - Twilio] Dispatching OTP message to ${maskedPhone}...`);
      const twilioUrl = `https://api.twilio.com/2010-04-01/Accounts/${TWILIO_ACCOUNT_SID}/Messages.json`;
      const auth = Buffer.from(`${TWILIO_ACCOUNT_SID}:${TWILIO_AUTH_TOKEN}`).toString('base64');

      const params = new URLSearchParams({
        To: e164,
        From: TWILIO_FROM_PHONE,
        Body: messageText,
      });

      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), SMS_TIMEOUT_MS);
      let response;
      try {
        response = await fetch(twilioUrl, {
          method: 'POST',
          headers: {
            'Authorization': `Basic ${auth}`,
            'Content-Type': 'application/x-www-form-urlencoded',
          },
          body: params.toString(),
          signal: controller.signal,
        });
      } finally {
        clearTimeout(timeoutId);
      }

      const data = await response.json().catch(() => null);

      if (response.ok && data?.sid && !data?.error_code) {
        console.log(`✅ [SMS - Twilio] OTP sent successfully to ${maskedPhone}`);
        return { success: true, provider: 'twilio', message: 'OTP sent via Twilio' };
      } else {
        const failureDetail = data?.message || `HTTP ${response.status}`;
        console.error(`❌ [SMS - Twilio Error]: Delivery failed to ${maskedPhone} (${failureDetail})`);
        return {
          success: false,
          provider: 'twilio',
          message: env.NODE_ENV === 'production' ? 'SMS delivery failed. Please try again later.' : `Twilio delivery failed: ${failureDetail}`,
        };
      }
    } catch (err) {
      const isTimeout = err?.name === 'AbortError';
      console.error(`❌ [SMS - Twilio Exception]: ${isTimeout ? 'Request timed out' : 'Network request failed'} for ${maskedPhone}`);
      return {
        success: false,
        provider: 'twilio',
        message: env.NODE_ENV === 'production' ? 'SMS delivery failed. Please try again later.' : `Twilio delivery error: ${isTimeout ? 'Timeout' : err.message}`,
      };
    }
  }

  // 3. Mock Delivery (Permitted ONLY in development or test environments)
  if (env.NODE_ENV === 'production') {
    console.error(`❌ [SMS Security Error]: Mock SMS delivery is strictly forbidden in production.`);
    return {
      success: false,
      provider: 'mock',
      message: 'Mock SMS delivery is disabled in production.',
    };
  }

  console.log(`📱 [SMS Gateway - Mock] Generated OTP message for ${maskedPhone} [Environment: ${env.NODE_ENV}]`);

  return {
    success: true,
    provider: 'mock',
    message: 'Mock OTP processed in non-production environment.',
  };
}
