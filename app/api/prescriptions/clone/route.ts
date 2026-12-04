export const dynamic = 'force-dynamic';
import { NextResponse } from 'next/server';
import { getAuthenticatedUser } from '@/lib/auth-server';
import { prisma } from '@/lib/prisma';
import { parseMedicineDurationDays } from '@/lib/prescriptionScheduleFormatter';
import { isDrugNameRestricted } from '@/lib/restrictedDrugs';
import { getClinicSubscription } from '@/lib/subscription';

// Clone a prescription for the same or a different patient
export async function POST(request: Request) {
  const user = await getAuthenticatedUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  // Clinical RBAC: Strictly restricted to licensed doctors
  if (user.role !== 'doctor') {
    return NextResponse.json(
      { error: 'Permission denied. Only authorized medical practitioners (doctors) can issue or clone prescriptions.' },
      { status: 403 }
    );
  }

  try {
    const sub = await getClinicSubscription(user.clinicId);
    if (!sub.allowed) {
      return NextResponse.json({
        error: sub.isUsageLocked ? 'TRIAL_USAGE_LIMIT_REACHED' : 'SUBSCRIPTION_EXPIRED',
        message: sub.isUsageLocked
          ? 'You have reached your 150 free prescription trial limit. Please select a subscription tier to continue.'
          : 'Your subscription has expired. Please renew your subscription to continue.',
        subscription: sub,
      }, { status: 403 });
    }

    const { sourcePrescriptionId, targetPatientId, chiefComplaint, diagnosis, notes, followUpDate } = await request.json();

    // Fetch the source prescription + medicines
    const source = await prisma.prescription.findFirst({
      where: { id: sourcePrescriptionId, clinicId: user.clinicId },
      include: {
        medicines: {
          include: { drug: { select: { isRestricted: true } } },
        },
        encounter: true,
      },
    });

    if (!source) return NextResponse.json({ error: 'Source prescription not found' }, { status: 404 });

    const hasRestricted = source.medicines.some(
      (m) => m.drug?.isRestricted || isDrugNameRestricted(m.customName || '')
    );
    if (hasRestricted) {
      return NextResponse.json(
        { error: 'Cannot prescribe or clone restricted drugs or narcotics via telemedicine.' },
        { status: 400 }
      );
    }

    if (targetPatientId) {
      const targetPatient = await prisma.patient.findFirst({
        where: { id: targetPatientId, clinicId: user.clinicId }
      });
      if (!targetPatient) {
        return NextResponse.json({ error: 'Target patient not found in this clinic' }, { status: 404 });
      }
    }

    const patientId = targetPatientId || source.patientId;

    const result = await prisma.$transaction(async (tx) => {
      const encounter = await tx.encounter.create({
        data: {
          clinicId: user.clinicId,
          doctorId: user.id,
          patientId,
          chiefComplaint: chiefComplaint ?? source.encounter?.chiefComplaint ?? null,
          diagnosis: diagnosis ?? source.encounter?.diagnosis ?? null,
          notes: notes ?? source.encounter?.notes ?? null,
          followUpDate: followUpDate ?? null,
        },
      });

      const prescription = await tx.prescription.create({
        data: {
          clinicId: user.clinicId,
          encounterId: encounter.id,
          doctorId: user.id,
          patientId,
        },
      });

      await tx.prescriptionMedicine.createMany({
        data: source.medicines.map((m) => ({
          prescriptionId: prescription.id,
          drugId: m.drugId,
          customName: m.customName,
          dosageForm: m.dosageForm,
          strength: m.strength,
          route: m.route,
          frequency: m.frequency,
          duration: m.duration,
          instructions: m.instructions,
        })),
      });

      // Supersede old PENDING reminders for this patient so new prescriptions replace old schedules
      // ── Doctor-Scoped & Type-Aware Smart Superseding ──────────────────────────
      const prevDocPrescriptions = await tx.prescription.findMany({
        where: {
          patientId,
          doctorId: user.id,
        },
        select: { id: true },
      });
      const prevPrescriptionIds = prevDocPrescriptions.map((p) => p.id);

      if (prevPrescriptionIds.length > 0) {
        await tx.reminder.updateMany({
          where: {
            patientId,
            prescriptionId: { in: prevPrescriptionIds },
            status: 'PENDING',
            messageType: {
              in: ['MEDICINE', 'MEDICINE_MORNING', 'MEDICINE_AFTERNOON', 'MEDICINE_NIGHT', 'FOLLOW_UP'],
            },
          },
          data: {
            status: 'SUPERSEDED',
          },
        });
      }

      // Create Follow-up Reminder if followUpDate exists
      if (followUpDate) {
        await tx.reminder.create({
          data: {
            prescriptionId: prescription.id,
            patientId,
            scheduledFor: new Date(followUpDate),
            status: 'PENDING',
            messageType: 'FOLLOW_UP',
          }
        });
      }

      // Determine medication course duration (e.g. 5 days, 7 days, 2 weeks)
      const detectedDurations = source.medicines
        .map((m) => parseMedicineDurationDays(m.duration))
        .filter((d): d is number => d !== null);
      const maxDurationDays = Math.min(
        detectedDurations.length > 0 ? Math.max(...detectedDurations) : 5,
        14
      );

      const now = new Date();
      const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
      const nowIst = new Date(now.getTime() + IST_OFFSET_MS);
      for (let day = 1; day <= maxDurationDays; day++) {
        const reminderDate = new Date(Date.UTC(
          nowIst.getUTCFullYear(),
          nowIst.getUTCMonth(),
          nowIst.getUTCDate() + day,
          2, 30, 0, 0
        )); // 8:00 AM IST

        await tx.reminder.create({
          data: {
            prescriptionId: prescription.id,
            patientId,
            scheduledFor: reminderDate,
            status: 'PENDING',
            messageType: 'MEDICINE',
          }
        });
      }

      if (tx.clinic?.update) {
        try {
          await tx.clinic.update({
            where: { id: user.clinicId },
            data: { prescriptionsCount: { increment: 1 } },
          });
        } catch {}
      }

      return { encounter, prescription, medicines_copied: source.medicines.length };
    });

    return NextResponse.json({
      encounter_id: result.encounter.id,
      prescription_id: result.prescription.id,
      patient_id: patientId,
      medicines_copied: result.medicines_copied,
    }, { status: 201 });

  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

