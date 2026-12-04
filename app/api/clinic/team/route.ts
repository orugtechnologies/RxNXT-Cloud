import crypto from 'crypto';
import { NextResponse } from 'next/server';
import { getAuthenticatedUser } from '@/lib/auth-server';
import { prisma } from '@/lib/prisma';
import bcrypt from 'bcryptjs';

export async function GET() {
  const user = await getAuthenticatedUser();
  if (!user || (!user.isClinicAdmin && user.role !== 'superadmin')) {
    return NextResponse.json({ error: 'Forbidden: Only clinic administrators can view team management.' }, { status: 403 });
  }

  try {
    const clinic = await prisma.clinic.findUnique({
      where: { id: user.clinicId },
      select: { email: true }
    });
    const clinicOwnerEmail = clinic?.email?.toLowerCase().trim();

    const team = await prisma.user.findMany({
      where: { 
        clinicId: user.clinicId,
        role: { in: ['doctor', 'clinic_admin'] }
      },
      select: {
        id: true,
        fullName: true,
        email: true,
        phone: true,
        role: true,
        status: true,
        specialization: true,
        qualification: true,
        registrationNumber: true,
        medicalCouncil: true,
        createdAt: true,
      },
      orderBy: { createdAt: 'desc' }
    });

    const enrichedTeam = team.map(doc => ({
      ...doc,
      isOwner: Boolean(clinicOwnerEmail && doc.email.toLowerCase().trim() === clinicOwnerEmail)
    }));

    return NextResponse.json({ team: enrichedTeam });
  } catch (error: any) {
    console.error('Error fetching team:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const admin = await getAuthenticatedUser();
  if (!admin || (!admin.isClinicAdmin && admin.role !== 'superadmin')) {
    return NextResponse.json({ error: 'Forbidden: Only the clinic owner or administrator can add new doctors.' }, { status: 403 });
  }

  try {
    const {
      fullName,
      email,
      password,
      phone,
      specialization,
      qualification,
      registrationNumber,
      medicalCouncil,
    } = await request.json();

    if (!fullName?.trim() || !email?.trim() || !password?.trim()) {
      return NextResponse.json(
        { error: 'Doctor Name, Email, and Password are required.' },
        { status: 400 }
      );
    }

    const normalizedEmail = email.toLowerCase().trim();

    // Epic 4: Seat Capacity Verification
    const clinic = await prisma.clinic.findUnique({
      where: { id: admin.clinicId },
      select: {
        subscriptionTier: true,
        baseSeats: true,
        additionalSeats: true,
        subscriptionStatus: true,
      },
    });

    const isMultiDoctorAllowed = clinic?.subscriptionTier === 'POLYCLINIC_HUB' || admin.clinicId === 'demo-clinic-001';
    if (!isMultiDoctorAllowed && clinic?.subscriptionTier !== 'TRIAL') {
      return NextResponse.json({
        error: 'FEATURE_LOCKED',
        message: 'Multi-doctor seat provisioning is exclusively available on the Polyclinic Hub tier. Please upgrade your subscription.',
        requiredTier: 'POLYCLINIC_HUB',
      }, { status: 403 });
    }

    const isTrial = clinic?.subscriptionTier === 'TRIAL';
    const effectiveBaseSeats = isTrial ? (clinic?.baseSeats ?? 2) : (clinic?.baseSeats || 1);
    const totalAllowedSeats = effectiveBaseSeats + (clinic?.additionalSeats || 0);
    const activeDoctorCount = await prisma.user.count({
      where: {
        clinicId: admin.clinicId,
        role: { in: ['doctor', 'clinic_admin'] },
        status: 'ACTIVE',
      },
    });

    if (activeDoctorCount >= totalAllowedSeats) {
      return NextResponse.json({
        error: 'SEAT_LIMIT_REACHED',
        message: `Your clinic has reached its limit of ${totalAllowedSeats} doctor seats. Add additional doctor seats to add more doctors.`,
        activeCount: activeDoctorCount,
        allowedSeats: totalAllowedSeats,
      }, { status: 402 });
    }

    // Check if email already in use
    const existingUser = await prisma.user.findUnique({
      where: { email: normalizedEmail }
    });

    if (existingUser) {
      return NextResponse.json(
        { error: 'An account with this email address already exists.' },
        { status: 400 }
      );
    }

    // Format doctor name with "Dr." prefix if not present
    let formattedName = fullName.trim();
    if (!formattedName.toLowerCase().startsWith('dr.') && !formattedName.toLowerCase().startsWith('dr ')) {
      formattedName = `Dr. ${formattedName}`;
    }

    const hashedPassword = await bcrypt.hash(password, 12);

    const newDoctor = await prisma.user.create({
      data: {
        fullName: formattedName,
        email: normalizedEmail,
        password: hashedPassword,
        phone: phone?.trim() || null,
        role: 'doctor',
        status: 'ACTIVE',
        verificationStatus: 'VERIFIED',
        specialization: specialization?.trim() || 'General Physician',
        qualification: qualification?.trim() || null,
        registrationNumber: registrationNumber?.trim() || null,
        medicalCouncil: medicalCouncil?.trim() || null,
        clinicId: admin.clinicId,
      },
      select: {
        id: true,
        fullName: true,
        email: true,
        phone: true,
        role: true,
        status: true,
        specialization: true,
        qualification: true,
        registrationNumber: true,
        medicalCouncil: true,
        createdAt: true,
      }
    });

    return NextResponse.json({
      success: true,
      message: 'Doctor account created successfully',
      doctor: newDoctor
    });
  } catch (error: any) {
    console.error('Error creating doctor:', error);
    return NextResponse.json(
      { error: 'Failed to create doctor account: ' + (error.message || 'Internal error') },
      { status: 500 }
    );
  }
}

export async function PATCH(request: Request) {
  const admin = await getAuthenticatedUser();
  if (!admin || (!admin.isClinicAdmin && admin.role !== 'superadmin')) {
    return NextResponse.json({ error: 'Forbidden: Only the clinic owner or administrator can modify doctor accounts.' }, { status: 403 });
  }

  try {
    const body = await request.json();
    const { doctorId, status, action, newPassword } = body;

    if (!doctorId) {
      return NextResponse.json({ error: 'Valid Doctor ID is required' }, { status: 400 });
    }

    // Ensure target user belongs to this clinic
    const doctor = await prisma.user.findFirst({
      where: { id: doctorId, clinicId: admin.clinicId }
    });

    if (!doctor) {
      return NextResponse.json({ error: 'Doctor not found or does not belong to your clinic' }, { status: 404 });
    }

    if (action === 'RESET_PASSWORD') {
      const clinic = await prisma.clinic.findUnique({
        where: { id: admin.clinicId },
        select: { email: true }
      });
      if (
        clinic?.email &&
        doctor.email.toLowerCase().trim() === clinic.email.toLowerCase().trim() &&
        doctor.id !== admin.id
      ) {
        return NextResponse.json(
          { error: 'Clinic owner password can only be reset by the owner via WhatsApp OTP or support@rxnxt.com' },
          { status: 403 }
        );
      }

      let tempPassword = typeof newPassword === 'string' ? newPassword.trim() : '';
      if (tempPassword && tempPassword.length < 8) {
        return NextResponse.json({ error: 'Password must be at least 8 characters long' }, { status: 400 });
      }
      if (!tempPassword) {
        tempPassword = `RxNXT-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
      }

      const passwordHash = await bcrypt.hash(tempPassword, 12);
      await prisma.user.update({
        where: { id: doctor.id },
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
        doctor: {
          id: doctor.id,
          fullName: doctor.fullName,
          email: doctor.email,
          specialization: doctor.specialization || 'Doctor',
        },
      });
    }

    if (!status || !['ACTIVE', 'INACTIVE'].includes(status)) {
      return NextResponse.json({ error: 'Valid Doctor ID and Status are required' }, { status: 400 });
    }

    // Prevent admin from deactivating their own account
    if (doctor.id === admin.id) {
      return NextResponse.json({ error: 'You cannot change your own admin account status' }, { status: 400 });
    }

    // Prevent deactivating the clinic owner
    const clinic = await prisma.clinic.findUnique({
      where: { id: admin.clinicId },
      select: { email: true }
    });
    if (clinic?.email && doctor.email.toLowerCase().trim() === clinic.email.toLowerCase().trim()) {
      return NextResponse.json({ error: 'The clinic owner account cannot be deactivated' }, { status: 400 });
    }

    const updated = await prisma.user.update({
      where: { id: doctorId },
      data: { status }
    });

    return NextResponse.json({ success: true, doctor: updated });
  } catch (error: any) {
    console.error('Error updating doctor account:', error);
    return NextResponse.json({ error: 'Failed to update doctor account' }, { status: 500 });
  }
}
