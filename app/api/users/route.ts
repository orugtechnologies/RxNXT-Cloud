export const dynamic = 'force-dynamic';
import { NextResponse } from 'next/server';
import { getAuthenticatedUser } from '@/lib/auth-server';
import { prisma } from '@/lib/prisma';
import bcrypt from 'bcryptjs';
import crypto from 'crypto';

const STAFF_ALLOWED_ROLES = ['doctor', 'receptionist', 'nurse', 'pharmacist', 'lab_technician'];

export async function GET() {
  const user = await getAuthenticatedUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  if (!user.isClinicAdmin && user.role !== 'superadmin') {
    return NextResponse.json({ error: 'Forbidden: Clinic Administrator access required.' }, { status: 403 });
  }

  try {
    const users = await prisma.user.findMany({
      where: { clinicId: user.clinicId },
      select: {
        id: true,
        fullName: true,
        email: true,
        role: true,
        specialization: true,
        phone: true,
        createdAt: true,
      }
    });
    return NextResponse.json({ data: users });
  } catch (err: any) {
    return NextResponse.json({ error: 'Failed to load staff directory.' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const user = await getAuthenticatedUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  // Strict RBAC: Only clinic administrators (or platform superadmin) can provision clinic staff/doctors
  if (!user.isClinicAdmin && user.role !== 'superadmin') {
    return NextResponse.json({ error: 'Forbidden: Clinic Administrator access required to add staff.' }, { status: 403 });
  }

  try {
    const body = await request.json();
    if (!body.email?.trim() || !body.fullName?.trim()) {
      return NextResponse.json({ error: 'Email and full name are required.' }, { status: 400 });
    }

    const requestedRole = (body.role || 'doctor').toLowerCase().trim();
    const isSuperadminCaller = user.role === 'superadmin';
    if (!STAFF_ALLOWED_ROLES.includes(requestedRole) && !(isSuperadminCaller && ['clinic_admin', 'admin'].includes(requestedRole))) {
      return NextResponse.json({ error: `Invalid role requested: "${requestedRole}".` }, { status: 400 });
    }

    const cleanEmail = body.email.toLowerCase().trim();

    // Check if email already in use
    const existing = await prisma.user.findUnique({ where: { email: cleanEmail } });
    if (existing) {
      return NextResponse.json({ error: 'An account with this email already exists.' }, { status: 409 });
    }

    // Enforce doctor seat capacity when adding a prescribing doctor
    if (requestedRole === 'doctor') {
      const clinic = await prisma.clinic.findUnique({
        where: { id: user.clinicId },
        select: { subscriptionTier: true, baseSeats: true, additionalSeats: true },
      });
      const isTrial = clinic?.subscriptionTier === 'TRIAL';
      const isMultiAllowed = clinic?.subscriptionTier === 'POLYCLINIC_HUB' || isTrial || user.clinicId === 'demo-clinic-001';
      if (!isMultiAllowed) {
        return NextResponse.json({ error: 'Multi-doctor seats require Polyclinic Hub or Trial tier.' }, { status: 403 });
      }
      const totalAllowed = (isTrial ? (clinic?.baseSeats ?? 2) : (clinic?.baseSeats || 1)) + (clinic?.additionalSeats || 0);
      const activeDoctors = await prisma.user.count({
        where: { clinicId: user.clinicId, role: { in: ['doctor', 'clinic_admin'] }, status: 'ACTIVE' },
      });
      if (activeDoctors >= totalAllowed) {
        return NextResponse.json({ error: `SEAT_LIMIT_REACHED: Maximum ${totalAllowed} doctor seats active.` }, { status: 402 });
      }
    }

    let rawPassword = body.password?.trim() || '';
    if (rawPassword) {
      if (rawPassword.length < 8) {
        return NextResponse.json({ error: 'Password must be at least 8 characters long.' }, { status: 400 });
      }
    } else {
      rawPassword = `${crypto.randomBytes(9).toString('base64url')}A1!`;
    }
    const hashedPassword = await bcrypt.hash(rawPassword, 12);

    const newUser = await prisma.user.create({
      data: {
        email: cleanEmail,
        password: hashedPassword,
        fullName: body.fullName.trim(),
        role: requestedRole,
        specialization: body.specialization || null,
        phone: body.phone || null,
        clinicId: user.clinicId,
        status: 'ACTIVE',
      },
      select: {
        id: true,
        email: true,
        fullName: true,
        role: true,
        specialization: true,
        phone: true,
        createdAt: true,
      }
    });
    
    return NextResponse.json({ success: true, data: newUser });
  } catch (err: any) {
    return NextResponse.json({ error: 'Failed to create staff account.' }, { status: 500 });
  }
}
