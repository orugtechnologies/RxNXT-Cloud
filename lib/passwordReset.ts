import crypto from 'crypto';
import { prisma } from '@/lib/prisma';

function getOtpSigningSecret(): string {
  const secret = (process.env.NEXTAUTH_SECRET || process.env.OTP_SECRET || '').trim();
  if (!secret) {
    throw new Error('OTP signing secret (NEXTAUTH_SECRET) is not configured');
  }
  return secret;
}

export function computeOtpHmac(userId: string, otp: string): string {
  const secret = getOtpSigningSecret();
  return crypto
    .createHmac('sha256', secret)
    .update(`${userId}:${otp.trim()}`)
    .digest('hex');
}

export function timingSafeHexEqual(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  return crypto.timingSafeEqual(Buffer.from(a, 'utf8'), Buffer.from(b, 'utf8'));
}

/**
 * Resolves a single ACTIVE staff/doctor user from either their registered email or unique 10-digit WhatsApp mobile number.
 */
export async function findActiveUserByIdentifier(identifier: string) {
  const raw = (identifier || '').trim();
  if (!raw) return null;

  if (raw.includes('@')) {
    return await prisma.user.findFirst({
      where: {
        email: raw.toLowerCase(),
        status: 'ACTIVE',
      },
    });
  }

  const digits = raw.replace(/\D/g, '');
  if (digits.length < 10) return null;
  const last10 = digits.slice(-10);

  const candidates = await prisma.user.findMany({
    where: {
      phone: { endsWith: last10 },
      status: 'ACTIVE',
    },
    take: 3,
  });

  const exactMatches = candidates.filter((u) => {
    const pDigits = (u.phone || '').replace(/\D/g, '');
    return pDigits.length >= 10 && pDigits.slice(-10) === last10;
  });

  // Require unambiguous single-account match when resetting by phone alone
  if (exactMatches.length !== 1) return null;
  return exactMatches[0];
}
