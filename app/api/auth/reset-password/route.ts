export const dynamic = 'force-dynamic';

import bcrypt from 'bcryptjs';
import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { computeOtpHmac, findActiveUserByIdentifier, timingSafeHexEqual } from '@/lib/passwordReset';

const MAX_OTP_ATTEMPTS = 5;

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}));
    const identifier = String(body.identifier || body.email || body.phone || '').trim();
    const otp = String(body.otp || '').trim();
    const newPassword = String(body.newPassword || '');

    if (!identifier || !otp || !newPassword) {
      return NextResponse.json(
        { error: 'Account identifier, 6-digit OTP, and new password are required.' },
        { status: 400 }
      );
    }

    if (!/^\d{6}$/.test(otp)) {
      return NextResponse.json({ error: 'OTP must be a valid 6-digit code.' }, { status: 400 });
    }

    if (newPassword.length < 8) {
      return NextResponse.json(
        { error: 'New password must be at least 8 characters long.' },
        { status: 400 }
      );
    }

    const user = await findActiveUserByIdentifier(identifier);
    if (!user || !user.resetOtpHash || !user.resetOtpExpiresAt) {
      return NextResponse.json({ error: 'Invalid or expired OTP.' }, { status: 400 });
    }

    if (user.resetOtpAttempts >= MAX_OTP_ATTEMPTS) {
      return NextResponse.json(
        { error: 'Too many invalid attempts. Please request a new OTP via WhatsApp.' },
        { status: 429 }
      );
    }

    if (new Date(user.resetOtpExpiresAt).getTime() <= Date.now()) {
      return NextResponse.json(
        { error: 'Your OTP has expired. Please request a new one.' },
        { status: 400 }
      );
    }

    const expectedHash = computeOtpHmac(user.id, otp);
    if (!timingSafeHexEqual(user.resetOtpHash, expectedHash)) {
      await prisma.user.update({
        where: { id: user.id },
        data: { resetOtpAttempts: { increment: 1 } },
      });
      return NextResponse.json({ error: 'Invalid or expired OTP.' }, { status: 400 });
    }

    const passwordHash = await bcrypt.hash(newPassword, 12);
    await prisma.user.update({
      where: { id: user.id },
      data: {
        password: passwordHash,
        resetOtpHash: null,
        resetOtpExpiresAt: null,
        resetOtpAttempts: 0,
      },
    });

    return NextResponse.json({
      success: true,
      message: 'Password reset successful. You can now sign in with your new password.',
    });
  } catch (err) {
    console.error('[Reset Password API Error]:', err);
    return NextResponse.json({ error: 'Failed to reset password' }, { status: 500 });
  }
}
