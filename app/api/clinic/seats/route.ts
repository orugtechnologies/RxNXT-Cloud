export const dynamic = 'force-dynamic';
import { NextResponse } from 'next/server';
import { getAuthenticatedUser } from '@/lib/auth-server';
import { prisma } from '@/lib/prisma';
import { verifyBillingAuthorization } from '@/lib/paymentVerification';

export async function GET() {
  const user = await getAuthenticatedUser();
  const allowedRoles = ['clinic_admin', 'admin', 'doctor', 'superadmin'];
  if (!user || !allowedRoles.includes(user.role?.toLowerCase())) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const clinic = await prisma.clinic.findUnique({
      where: { id: user.clinicId },
      select: {
        subscriptionTier: true,
        baseSeats: true,
        additionalSeats: true,
      },
    });

    const activeDoctorCount = await prisma.user.count({
      where: {
        clinicId: user.clinicId,
        role: { in: ['doctor', 'clinic_admin'] },
        status: 'ACTIVE',
      },
    });

    const isTrial = clinic?.subscriptionTier === 'TRIAL';
    const effectiveBaseSeats = clinic?.baseSeats ?? (isTrial ? 2 : 1);
    const totalSeats = effectiveBaseSeats + (clinic?.additionalSeats || 0);

    return NextResponse.json({
      success: true,
      tier: clinic?.subscriptionTier || 'SOLO_GP',
      baseSeats: effectiveBaseSeats,
      additionalSeats: clinic?.additionalSeats || 0,
      totalSeats,
      activeDoctorCount,
      availableSeats: Math.max(0, totalSeats - activeDoctorCount),
      seatPriceMonthly: 499,
    });
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'Failed to fetch seats' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const user = await getAuthenticatedUser();
  if (!user || (!user.isClinicAdmin && user.role !== 'superadmin')) {
    return NextResponse.json({ error: 'Forbidden: Only the clinic owner or administrator can purchase doctor seats.' }, { status: 403 });
  }

  try {
    const body = await request.json();
    const { seatsToAdd = 1, paymentRef, razorpayOrderId, razorpayPaymentId, razorpaySignature } = body || {};
    const parsedSeats = Number(seatsToAdd);

    if (!Number.isInteger(parsedSeats) || parsedSeats < 1 || parsedSeats > 25) {
      return NextResponse.json({ error: 'seatsToAdd must be a valid integer between 1 and 25.' }, { status: 400 });
    }

    const authCheck = verifyBillingAuthorization({
      userRole: user.role,
      razorpayOrderId,
      razorpayPaymentId: razorpayPaymentId || paymentRef,
      razorpaySignature,
    });
    if (!authCheck.authorized) {
      return NextResponse.json(
        { error: authCheck.error, message: authCheck.message },
        { status: authCheck.status || 402 }
      );
    }

    const result = await prisma.$transaction(async (tx) => {
      const updated = await tx.clinic.update({
        where: { id: user.clinicId },
        data: {
          additionalSeats: { increment: parsedSeats },
        },
        select: {
          id: true,
          baseSeats: true,
          additionalSeats: true,
        },
      });

      return updated;
    });

    return NextResponse.json({
      success: true,
      message: `Successfully added ${parsedSeats} additional doctor seat(s).`,
      totalSeats: result.baseSeats + result.additionalSeats,
      additionalSeats: result.additionalSeats,
    });
  } catch (err: any) {
    console.error('Error adding seats:', err);
    return NextResponse.json({ error: err.message || 'Failed to purchase seat' }, { status: 500 });
  }
}
