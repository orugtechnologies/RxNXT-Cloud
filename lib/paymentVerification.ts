import crypto from 'crypto';

export interface PaymentVerificationInput {
  userRole: string;
  razorpayOrderId?: string | null;
  razorpayPaymentId?: string | null;
  razorpaySignature?: string | null;
}

export interface PaymentVerificationResult {
  authorized: boolean;
  status?: number;
  error?: string;
  message?: string;
}

/**
 * Verifies Razorpay checkout signature before activating paid plans, wallet credits, or seats.
 * Fails closed in production unless RAZORPAY_KEY_SECRET is configured and a valid HMAC matches,
 * or the caller is an authenticated platform superadmin.
 */
export function verifyBillingAuthorization(input: PaymentVerificationInput): PaymentVerificationResult {
  const role = (input.userRole || '').toLowerCase();
  if (role === 'superadmin' || role === 'super_admin') {
    return { authorized: true };
  }

  const keySecret = (process.env.RAZORPAY_KEY_SECRET || '').trim();
  if (keySecret) {
    const orderId = (input.razorpayOrderId || '').trim();
    const paymentId = (input.razorpayPaymentId || '').trim();
    const signature = (input.razorpaySignature || '').trim();

    if (!orderId || !paymentId || !signature) {
      return {
        authorized: false,
        status: 402,
        error: 'PAYMENT_VERIFICATION_REQUIRED',
        message: 'Valid Razorpay payment verification parameters are required.',
      };
    }

    const expected = crypto
      .createHmac('sha256', keySecret)
      .update(`${orderId}|${paymentId}`)
      .digest('hex');

    const expectedBuf = Buffer.from(expected, 'utf8');
    const receivedBuf = Buffer.from(signature, 'utf8');

    if (expectedBuf.length !== receivedBuf.length || !crypto.timingSafeEqual(expectedBuf, receivedBuf)) {
      return {
        authorized: false,
        status: 403,
        error: 'INVALID_PAYMENT_SIGNATURE',
        message: 'Payment signature verification failed.',
      };
    }

    return { authorized: true };
  }

  // Gateway not yet configured: fail closed in production unless explicitly enabled for controlled beta
  if (process.env.NODE_ENV === 'production' && process.env.ALLOW_BETA_SELF_SERVICE_BILLING !== 'true') {
    return {
      authorized: false,
      status: 402,
      error: 'PAYMENT_GATEWAY_NOT_CONFIGURED',
      message: 'Verified payment gateway checkout is required before activating plans, credits, or seats. Please contact RxNXT support.',
    };
  }

  return { authorized: true };
}
