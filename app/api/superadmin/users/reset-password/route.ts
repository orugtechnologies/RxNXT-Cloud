export const dynamic = 'force-dynamic';

import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import { NextResponse } from 'next/server';
import { getAuthenticatedUser } from '@/lib/auth-server';
import { prisma } from '@/lib/prisma';

export async function POST(request: Request) {
  const admin = await getAuthenticatedUser();
  if (!admin || (admin.role !== 'superadmin' && admin.role !== 'super_admin')) {
    return NextResponse.json({ error: 'Forbidden: Superadmin access required' }, { status: 403 });
  }

  try {
    const body = await request.json().catch(() => ({}));
    const userId = typeof body.userId === 'string' ? body.userId.trim() : '';
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    const requestedPassword = typeof body.newPassword === 'string' ? body.newPassword.trim() : '';

    if (!userId && !email) {
      return NextResponse.json({ error: 'userId or email is required' }, { status: 400 });
    }

    if (requestedPassword && requestedPassword.length < 8) {
      return NextResponse.json({ error: 'Password must be at least 8 characters long' }, { status: 400 });
    }

    const targetUser = await prisma.user.findFirst({
      where: userId ? { id: userId } : { email },
      select: { id: true, email: true, fullName: true, role: true, clinicId: true },
    });

    if (!targetUser) {
      return NextResponse.json({ error: 'User account not found' }, { status: 404 });
    }

    const tempPassword =
      requestedPassword || `RxNXT-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
    const passwordHash = await bcrypt.hash(tempPassword, 12);

    await prisma.user.update({
      where: { id: targetUser.id },
      data: {
        password: passwordHash,
        resetOtpHash: null,
        resetOtpExpiresAt: null,
        resetOtpAttempts: 0,
      },
    });

    return NextResponse.json({
      success: true,
      tempPassword,
      user: targetUser,
    });
  } catch (err) {
    console.error('[Superadmin Password Reset Error]:', err);
    return NextResponse.json({ error: 'Failed to reset user password' }, { status: 500 });
  }
}
