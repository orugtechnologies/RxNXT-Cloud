// lib/auth-server.ts
// Server-side helper — call this in API routes to get the authenticated user.
// Replaces the old getAuthenticatedUser() from lib/supabase/server.ts

import { getServerSession } from 'next-auth';
import { authOptions } from './auth';

import { prisma } from './prisma';

export interface AuthenticatedUser {
  id: string;
  email: string;
  role: string;
  clinicId: string;
  fullName: string | null;
  clinicName: string | null;
  isClinicAdmin: boolean;
  isClinicOwner: boolean;
}

/**
 * Returns the authenticated user from the NextAuth JWT session.
 * Returns null if no valid session exists (triggers 401 in API routes).
 */
export async function getAuthenticatedUser(): Promise<AuthenticatedUser | null> {
  const session = await getServerSession(authOptions);
  if (!session?.user) return null;

  const user = session.user as any;
  let clinicId = user.clinicId ?? '';
  let clinicName = user.clinicName ?? null;
  const email = user.email?.toLowerCase().trim() ?? '';
  let isClinicAdmin = typeof user.isClinicAdmin === 'boolean' ? user.isClinicAdmin : (user.role === 'clinic_admin' || user.role === 'admin' || user.role === 'superadmin');
  let isClinicOwner = typeof user.isClinicOwner === 'boolean' ? user.isClinicOwner : false;

  // Verify live account status & resolve clinicId/admin state from database so deactivated users are blocked immediately
  let liveRole = user.role ?? 'doctor';
  if (prisma.user?.findUnique && (user.id || email)) {
    try {
      const dbUser = await prisma.user.findUnique({
        where: user.id ? { id: user.id } : { email },
        select: {
          id: true,
          status: true,
          role: true,
          clinicId: true,
          clinic: { select: { name: true, email: true } },
        },
      });
      if (dbUser) {
        if (dbUser.status && dbUser.status !== 'ACTIVE') {
          return null;
        }
        liveRole = dbUser.role || liveRole;
        if (dbUser.clinicId) {
          clinicId = dbUser.clinicId;
          clinicName = dbUser.clinic?.name || clinicName;
          const isOwner = Boolean(dbUser.clinic?.email && dbUser.clinic.email.toLowerCase().trim() === email);
          isClinicOwner = isOwner;
          isClinicAdmin = liveRole === 'clinic_admin' || liveRole === 'admin' || liveRole === 'superadmin' || isOwner;
        }
      }
    } catch (e) {
      console.error('Failed to verify live user status/clinicId from DB:', e);
    }
  }

  // Strict Multi-Tenancy Guard: If clinicId is still missing and user is not superadmin, deny access
  if (!clinicId && liveRole !== 'superadmin') {
    console.warn(`[Multi-Tenancy Guard] User ${user.id || 'unknown'} has no clinicId assigned. Access denied.`);
    return null;
  }

  return {
    id: user.id,
    email,
    role: liveRole,
    clinicId,
    fullName: user.name ?? null,
    clinicName,
    isClinicAdmin,
    isClinicOwner,
  };
}
