export const dynamic = 'force-dynamic';
import { NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import { prisma } from '@/lib/prisma';

export async function POST(request: Request) {
  try {
    const { 
      fullName, 
      email, 
      password, 
      clinicName, 
      clinicAddress, 
      clinicPhone, 
      specialization, 
      phone, 
      inviteCode,
      accountType, // 'doctor' (default, doctor & clinic owner) or 'clinic_admin' (practice manager)
      registrationNumber // Doctor's medical registration number
    } = await request.json();

    if (!fullName || !email || !password) {
      return NextResponse.json({ error: 'Full name, email/User ID, and password are required.' }, { status: 400 });
    }
    
    if (!inviteCode && !clinicName) {
      return NextResponse.json({ error: 'Clinic name is required when creating a new clinic.' }, { status: 400 });
    }

    if (password.length < 8) {
      return NextResponse.json({ error: 'Password must be at least 8 characters.' }, { status: 400 });
    }

    const cleanEmail = email.toLowerCase().trim();

    // Check if email already in use
    const existing = await prisma.user.findUnique({ where: { email: cleanEmail } });
    if (existing) {
      return NextResponse.json({ error: 'An account with this email/User ID already exists.' }, { status: 409 });
    }

    const hashedPassword = await bcrypt.hash(password, 12);

    // Create clinic (or link to existing) + user account in a transaction
    const result = await prisma.$transaction(async (tx) => {
      let activeClinicId = '';
      // Default to 'doctor' (prescribing doctor & clinic owner) unless explicitly registering as non-prescribing clinic_admin
      let assignedRole = accountType === 'clinic_admin' ? 'clinic_admin' : 'doctor';
      let assignedStatus = 'ACTIVE';

      if (inviteCode) {
        const existingClinic = await tx.clinic.findUnique({ where: { inviteCode } });
        if (!existingClinic) {
          throw new Error("Invalid or expired invite link. Please ask your clinic administrator for a new link.");
        }
        // Enforce clinic doctor seat limit on invite-based joins
        if (tx.user?.count) {
          const isTrial = existingClinic.subscriptionTier === 'TRIAL';
          const effectiveBaseSeats = isTrial ? (existingClinic.baseSeats ?? 2) : (existingClinic.baseSeats || 1);
          const totalAllowedSeats = effectiveBaseSeats + (existingClinic.additionalSeats || 0);
          const activeDoctorCount = await tx.user.count({
            where: {
              clinicId: existingClinic.id,
              role: { in: ['doctor', 'clinic_admin'] },
              status: 'ACTIVE',
            },
          });
          if (activeDoctorCount >= totalAllowedSeats) {
            throw new Error(`This clinic has reached its limit of ${totalAllowedSeats} doctor seats. Ask your clinic administrator to add seats.`);
          }
        }
        activeClinicId = existingClinic.id;
        assignedRole = 'doctor';
        assignedStatus = 'ACTIVE';
      } else {
        const now = new Date();
        const newClinic = await tx.clinic.create({
          data: {
            name: clinicName.trim(),
            address: clinicAddress?.trim() || null,
            phone: clinicPhone?.trim() || phone?.trim() || null,
            email: cleanEmail,
            subscriptionStatus: 'TRIAL',
            subscriptionPlan: 'TRIAL_150_RX',
            subscriptionTier: 'TRIAL',
            prescriptionsCount: 0,
            trialPrescriptionCap: 150,
            subscriptionStartedAt: now,
            trialEndsAt: null,
            subscriptionEndsAt: null,
            baseSeats: 2,
          },
        });
        activeClinicId = newClinic.id;
      }

      // Format doctor/user display name cleanly
      let formattedName = fullName.trim();

      const user = await tx.user.create({
        data: {
          fullName: formattedName,
          email: cleanEmail,
          password: hashedPassword,
          role: assignedRole,
          status: assignedStatus,
          clinicId: activeClinicId,
          specialization: specialization?.trim() || (assignedRole === 'doctor' ? 'General Physician' : null),
          registrationNumber: registrationNumber?.trim() || null,
          phone: phone?.trim() || clinicPhone?.trim() || null,
          verificationStatus: registrationNumber?.trim() ? 'PENDING' : 'UNVERIFIED',
        },
      });

      return { clinicId: activeClinicId, user };
    });

    return NextResponse.json({
      message: 'Clinic workspace and account created successfully.',
      clinicId: result.clinicId,
      userId: result.user.id,
      role: result.user.role,
      status: result.user.status,
    }, { status: 201 });

  } catch (err: any) {
    console.error('Register error:', err);
    const safeMsg =
      err?.message?.includes('invite link') || err?.message?.includes('doctor seats')
        ? err.message
        : 'Registration failed. Please check your details and try again.';
    return NextResponse.json({ error: safeMsg }, { status: 500 });
  }
}
