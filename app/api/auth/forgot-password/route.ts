export const dynamic = 'force-dynamic';

import crypto from 'crypto';
import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { computeOtpHmac, findActiveUserByIdentifier } from '@/lib/passwordReset';
import { maskPhoneForLog, sendPasswordResetOtp } from '@/services/whatsappService';

const GENERIC_RESPONSE = {
  success: true,
  message:
    'If an active RxNXT account matches your details and has a registered WhatsApp number, a 6-digit verification code has been sent via WhatsApp.',
};

const OTP_TTL_MS = 10 * 60 * 1000;
const OTP_COOLDOWN_MS = 60 * 1000;

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}));
    const identifier = String(body.identifier || body.email || body.phone || '').trim();

    if (!identifier) {
      return NextResponse.json(
        { error: 'Please enter your registered clinic email or WhatsApp mobile number.' },
        { status: 400 }
      );
    }

    const user = await findActiveUserByIdentifier(identifier);
    if (!user || !user.phone) {
      return NextResponse.json(GENERIC_RESPONSE, { status: 200 });
    }

    // Rate-limit OTP generation per user to once every 60 seconds
    if (
      user.resetOtpRequestedAt &&
      Date.now() - new Date(user.resetOtpRequestedAt).getTime() < OTP_COOLDOWN_MS
    ) {
      return NextResponse.json(GENERIC_RESPONSE, { status: 200 });
    }

    const otp = crypto.randomInt(100000, 1000000).toString();
    const otpHash = computeOtpHmac(user.id, otp);
    const now = new Date();
    const expiresAt = new Date(now.getTime() + OTP_TTL_MS);

    await prisma.user.update({
      where: { id: user.id },
      data: {
        resetOtpHash: otpHash,
        resetOtpExpiresAt: expiresAt,
        resetOtpAttempts: 0,
        resetOtpRequestedAt: now,
      },
    });

    try {
      await sendPasswordResetOtp(user.phone, otp);
      console.log(`[Auth OTP] Dispatched WhatsApp reset OTP for user ${user.id} to ${maskPhoneForLog(user.phone)}`);
    } catch (sendErr) {
      console.error(`[Auth OTP] WhatsApp dispatch failed for user ${user.id} (${maskPhoneForLog(user.phone)}):`, sendErr);
      await prisma.user.update({
        where: { id: user.id },
        data: {
          resetOtpHash: null,
          resetOtpExpiresAt: null,
          resetOtpAttempts: 0,
        },
      });
    }

    return NextResponse.json(GENERIC_RESPONSE, { status: 200 });
  } catch (err) {
    console.error('[Forgot Password API Error]:', err);
    return NextResponse.json({ error: 'Unable to process password reset request' }, { status: 500 });
  }
}
