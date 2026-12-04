export const dynamic = 'force-dynamic';
import { NextResponse } from 'next/server';
import { getAuthenticatedUser } from '@/lib/auth-server';
import { prisma } from '@/lib/prisma';
import { getClinicSubscription } from '@/lib/subscription';

export async function POST(request: Request) {
  const user = await getAuthenticatedUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const allowedQueueRoles = ['receptionist', 'nurse', 'doctor', 'clinic_admin', 'admin', 'superadmin'];
  if (!allowedQueueRoles.includes((user.role || '').toLowerCase())) {
    return NextResponse.json({ error: 'Forbidden: Insufficient permissions to manage OPD queue.' }, { status: 403 });
  }

  try {
    const clinicId = user.clinicId;
    if (!clinicId) {
      return NextResponse.json({ error: 'Clinic ID is required' }, { status: 400 });
    }

    const sub = await getClinicSubscription(clinicId);
    if (!sub.allowed) {
      return NextResponse.json({
        error: sub.isUsageLocked ? 'TRIAL_USAGE_LIMIT_REACHED' : 'SUBSCRIPTION_EXPIRED',
        message: sub.isUsageLocked
          ? `Your 150-prescription free trial has ended (${sub.prescriptionsCount || 150}/${sub.trialPrescriptionCap || 150} used). Please select a subscription plan to manage patient queue.`
          : 'Your subscription has expired. Please renew your subscription to manage patient queue.',
        subscription: sub,
      }, { status: 403 });
    }

    const { patientId, doctorId, bp, pulse, temperature, weight, height, spo2 } = await request.json();

    if (!patientId || !doctorId) {
      return NextResponse.json({ error: 'Patient ID and Doctor ID are required' }, { status: 400 });
    }

    // Tenant Boundary Check: Verify both patient and target doctor belong to this clinic
    const [ownedPatient, ownedDoctor] = await Promise.all([
      prisma.patient.findFirst({
        where: { id: patientId, clinicId: user.clinicId },
        select: { id: true },
      }),
      prisma.user.findFirst({
        where: {
          id: doctorId,
          clinicId: user.clinicId,
          status: 'ACTIVE',
          role: { in: ['doctor', 'clinic_admin', 'admin'] },
        },
        select: { id: true },
      }),
    ]);

    if (!ownedPatient) {
      return NextResponse.json({ error: 'Patient not found in your clinic.' }, { status: 404 });
    }
    if (!ownedDoctor) {
      return NextResponse.json({ error: 'Selected doctor not found or inactive in your clinic.' }, { status: 404 });
    }

    // Check if there is already a WAITING queue item for this patient today
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const existingQueueItem = await prisma.queueItem.findFirst({
      where: {
        clinicId: user.clinicId,
        patientId,
        status: 'WAITING',
        createdAt: { gte: today },
      },
    });

    if (existingQueueItem) {
      let currentToken = existingQueueItem.tokenNumber;
      if (!currentToken) {
        const todayCount = await prisma.queueItem.count({
          where: { clinicId: user.clinicId, createdAt: { gte: today } }
        });
        currentToken = todayCount + 1;
      }

      // Update it to the new doctor and assign token if missing, plus save vitals
      const updatedItem = await prisma.queueItem.update({
        where: { id: existingQueueItem.id },
        data: {
          doctorId,
          tokenNumber: currentToken,
          ...(bp !== undefined && { bp }),
          ...(pulse !== undefined && { pulse }),
          ...(temperature !== undefined && { temperature }),
          ...(weight !== undefined && { weight }),
          ...(height !== undefined && { height }),
          ...(spo2 !== undefined && { spo2 }),
        },
      });
      return NextResponse.json({ success: true, data: updatedItem });
    }

    const todayCount = await prisma.queueItem.count({
      where: {
        clinicId: user.clinicId,
        createdAt: { gte: today },
      }
    });
    const tokenNumber = todayCount + 1;

    const newQueueItem = await prisma.queueItem.create({
      data: {
        clinicId: user.clinicId,
        doctorId,
        patientId,
        status: 'WAITING',
        tokenNumber,
        bp: bp || null,
        pulse: pulse || null,
        temperature: temperature || null,
        weight: weight || null,
        height: height || null,
        spo2: spo2 || null,
      },
    });

    return NextResponse.json({ success: true, data: newQueueItem }, { status: 201 });
  } catch (error: any) {
    console.error('Queue error:', error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
