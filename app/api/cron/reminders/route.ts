export const dynamic = 'force-dynamic';
import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import {
  sendMedicineReminder,
  sendFollowUpReminder,
  sendRefillReminder,
  isMetaConfigured,
} from '@/services/whatsappService';
import { isDemoClinic } from '@/lib/subscription';
import {
  resolveMedicineSlots,
  parseMedicineDurationDays,
} from '@/lib/prescriptionScheduleFormatter';

const CONCURRENCY_LIMIT = parseInt(process.env.META_CONCURRENCY || '10', 10);
const MESSAGES_PER_SECOND = parseInt(process.env.META_MESSAGES_PER_SECOND || '20', 10);
const BATCH_SIZE = parseInt(process.env.REMINDERS_BATCH_SIZE || '50', 10);

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function processSingleReminder(reminder: any): Promise<{ id: string; status: 'SENT' | 'FAILED'; reason?: string }> {
  const { patient, prescription } = reminder;

  if (!patient || !patient.phone) {
    await prisma.reminder.update({
      where: { id: reminder.id },
      data: { status: 'FAILED' },
    });
    return { id: reminder.id, status: 'FAILED', reason: 'No phone number' };
  }

  // DPDP Consent Check: Skip dispatch if patient has opted out of WhatsApp communication
  if (patient.whatsappConsent === false) {
    await prisma.reminder.update({
      where: { id: reminder.id },
      data: { status: 'SUPERSEDED' },
    });
    return { id: reminder.id, status: 'FAILED', reason: 'Patient opted out of WhatsApp communication' };
  }

  // Guard Rail: Skip WhatsApp dispatch if clinic subscription is expired or trial cap is reached
  const clinic = prescription?.clinic;
  if (clinic && !isDemoClinic(clinic.id, clinic.name)) {
    const now = new Date();
    const expiryDate = clinic.subscriptionEndsAt || clinic.trialEndsAt;
    const isExpired = clinic.subscriptionStatus === 'EXPIRED' || (expiryDate && now > new Date(expiryDate) && clinic.subscriptionStatus !== 'ACTIVE');

    if (isExpired) {
      await prisma.reminder.update({
        where: { id: reminder.id },
        data: { status: 'SUPERSEDED' },
      });
      return { id: reminder.id, status: 'FAILED', reason: 'Clinic subscription expired' };
    }

    // Free Trial WhatsApp Message Cap Guard (Max 500 messages per trial)
    if (clinic.subscriptionStatus === 'TRIAL' || clinic.subscriptionPlan === 'TRIAL_14_DAYS') {
      const sentCount = await prisma.reminder.count({
        where: {
          prescription: { clinicId: clinic.id },
          status: 'SENT',
          createdAt: { gte: clinic.subscriptionStartedAt || clinic.createdAt },
        },
      });

      if (sentCount >= 500) {
        await prisma.reminder.update({
          where: { id: reminder.id },
          data: { status: 'SUPERSEDED' },
        });
        return { id: reminder.id, status: 'FAILED', reason: 'Trial WhatsApp quota (500) reached' };
      }
    }

    // Epic 3: Prepaid WhatsApp Wallet Guard for Adherence Reminders
    const isAdherenceMessage = reminder.messageType !== 'FOLLOW_UP';
    if (isAdherenceMessage && clinic.subscriptionStatus === 'ACTIVE') {
      const creditBalance = (clinic as any).whatsappCreditBalance ?? 0;
      const plan = (clinic.subscriptionPlan || '').toUpperCase();
      const tier = ((clinic as any).subscriptionTier || '').toUpperCase();
      const hasPlanWithAdherence =
        plan.includes('STARTER') ||
        plan.includes('PRO') ||
        plan.includes('SPECIALIST') ||
        plan.includes('POLYCLINIC') ||
        plan.includes('ENTERPRISE') ||
        plan.includes('DEMO') ||
        tier.includes('SPECIALIST') ||
        tier.includes('POLYCLINIC') ||
        tier.includes('ENTERPRISE');

      // Only enforce prepaid wallet balance if the clinic does not have an active plan with included dose briefings
      if (!hasPlanWithAdherence && creditBalance <= 0) {
        // Failsafe: Gracefully skip without breaking the cron or prescription system
        await prisma.reminder.update({
          where: { id: reminder.id },
          data: { status: 'SUPERSEDED' },
        });
        console.log(`[Wallet Failsafe] Clinic ${clinic.id} has 0 WhatsApp credits and no active adherence plan. Gracefully skipped adherence message for reminder ${reminder.id}.`);
        return { id: reminder.id, status: 'FAILED', reason: 'Zero WhatsApp credit balance' };
      }
    }
  }

  let sendResult: any = null;

  if (reminder.messageType === 'FOLLOW_UP') {
    const doctorName = prescription?.doctor?.fullName || 'your doctor';
    const clinicName = prescription?.clinic?.name || 'the clinic';

    try {
      sendResult = await sendFollowUpReminder(
        patient.phone,
        patient.name,
        clinicName,
        doctorName,
        prescription?.clinicId || 'default'
      );
    } catch (e) {
      sendResult = null;
    }
  } else if (reminder.messageType === 'REFILL') {
    const doctorName = prescription?.doctor?.fullName || 'your doctor';
    const clinicName = prescription?.clinic?.name || 'the clinic';

    try {
      sendResult = await sendRefillReminder(
        patient.phone,
        patient.name,
        doctorName,
        clinicName,
        prescription?.clinicId || 'default'
      );
    } catch (e) {
      sendResult = null;
    }
  } else {
    // MEDICINE reminder (Single Daily Morning Briefing covering Morning + Afternoon + Night doses, or legacy slots)
    const doctorName = prescription?.doctor?.fullName || 'your doctor';
    const clinicName = prescription?.clinic?.name || 'RxNXT Clinic';

    const formatMedItem = (m: any, slotName?: 'morning' | 'afternoon' | 'night' | 'sos') => {
      const rawName = (m.customName || m.drug?.brandName || m.drug?.genericName || 'Medicine').trim();
      const rawStrength = (m.strength || '').trim();
      const strength =
        rawStrength && !rawName.toLowerCase().includes(rawStrength.toLowerCase())
          ? ` ${rawStrength}`
          : '';
      let rawInst = (m.instructions || '').trim();
      let inst = rawInst;
      if (rawInst) {
        if (/after\s+(meals?|food)/i.test(rawInst)) {
          inst = 'After Food';
        } else if (/before\s+(meals?|food)/i.test(rawInst)) {
          inst = 'Before Food';
        } else if (/with\s+(meals?|food)/i.test(rawInst)) {
          inst = 'With Food';
        } else if (/at\s+bedtime|night/i.test(rawInst)) {
          // Suppress bedtime instruction if displayed in morning or afternoon slot
          if (slotName === 'morning' || slotName === 'afternoon') {
            inst = '';
          } else {
            inst = 'At Bedtime';
          }
        }
      }
      const instStr = inst ? ` (${inst})` : '';
      return `${rawName}${strength}${instStr}`;
    };

    const allPrescribedMeds = prescription?.medicines || [];

    // 🌅 Compute Day of the Week + Course Progress BEFORE filtering medicines by duration
    const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
    const scheduledDate = reminder.scheduledFor ? new Date(reminder.scheduledFor) : new Date();
    const doseReminders = prescription?.reminders || [];
    let currentDay = 1;
    let totalDays = 0;

    const detectedDurations = allPrescribedMeds
      .map((m: any) => parseMedicineDurationDays(m.duration))
      .filter((d: number | null): d is number => d !== null);
    const maxMedDuration = detectedDurations.length > 0 ? Math.max(...detectedDurations) : 1;

    if (doseReminders.length > 0) {
      totalDays = doseReminders.length;
      const idx = doseReminders.findIndex((r: any) => r.id === reminder.id);
      if (idx >= 0) {
        currentDay = idx + 1;
      } else if (reminder.scheduledFor) {
        const schedIstDay = Math.floor((scheduledDate.getTime() + IST_OFFSET_MS) / (24 * 60 * 60 * 1000));
        const matchIdx = doseReminders.findIndex(
          (r: any) =>
            Math.floor((new Date(r.scheduledFor).getTime() + IST_OFFSET_MS) / (24 * 60 * 60 * 1000)) === schedIstDay
        );
        if (matchIdx >= 0) {
          currentDay = matchIdx + 1;
        } else if (prescription?.createdAt) {
          const createdIstDay = Math.floor((new Date(prescription.createdAt).getTime() + IST_OFFSET_MS) / (24 * 60 * 60 * 1000));
          const diffDays = schedIstDay - createdIstDay;
          currentDay = Math.max(1, diffDays > 0 ? diffDays : 1);
        }
      }
    } else {
      totalDays = maxMedDuration;
      if (prescription?.createdAt && reminder.scheduledFor) {
        const createdIstDay = Math.floor((new Date(prescription.createdAt).getTime() + IST_OFFSET_MS) / (24 * 60 * 60 * 1000));
        const schedIstDay = Math.floor((scheduledDate.getTime() + IST_OFFSET_MS) / (24 * 60 * 60 * 1000));
        const diffDays = schedIstDay - createdIstDay;
        currentDay = Math.max(1, diffDays > 0 ? diffDays : 1);
      }
    }

    // Filter out medicines whose prescribed duration has already completed before currentDay
    const activePrescribedMeds = allPrescribedMeds.filter((m: any) => {
      const medDurationDays = parseMedicineDurationDays(m.duration);
      if (medDurationDays === null) return true;
      return currentDay <= medDurationDays;
    });

    if (allPrescribedMeds.length > 0 && activePrescribedMeds.length === 0) {
      await prisma.reminder.update({
        where: { id: reminder.id },
        data: { status: 'SUPERSEDED' },
      });
      return {
        id: reminder.id,
        status: 'FAILED',
        reason: 'All prescribed medicines have completed their duration',
      };
    }

    const isLegacySingleSlot = reminder.messageType === 'MEDICINE_AFTERNOON' || reminder.messageType === 'MEDICINE_NIGHT';

    let slotType = 'DAILY';
    let medicinesList = '';

    if (isLegacySingleSlot) {
      slotType = reminder.messageType === 'MEDICINE_AFTERNOON' ? 'AFTERNOON' : 'NIGHT';
      const targetSlot = slotType === 'AFTERNOON' ? 'afternoon' : 'night';
      const filtered = activePrescribedMeds.filter((m: any) => {
        const slots = resolveMedicineSlots(m.frequency, m.instructions);
        return slotType === 'AFTERNOON' ? slots.afternoon : slots.night;
      });
      const targetMeds = filtered.length > 0 ? filtered : activePrescribedMeds;
      medicinesList = targetMeds.map((m: any) => formatMedItem(m, targetSlot)).join(', • ') || 'Prescribed medicines';
    } else {
      // 🌅 Single Daily Morning Briefing: Formats the COMPLETE DAY'S DOSES (Morning + Afternoon + Night)
      slotType = 'DAILY';

      const morningMeds: string[] = [];
      const afternoonMeds: string[] = [];
      const nightMeds: string[] = [];
      const sosMeds: string[] = [];

      activePrescribedMeds.forEach((m: any) => {
        const slots = resolveMedicineSlots(m.frequency, m.instructions);

        if (slots.morning) morningMeds.push(formatMedItem(m, 'morning'));
        if (slots.afternoon) afternoonMeds.push(formatMedItem(m, 'afternoon'));
        if (slots.night) nightMeds.push(formatMedItem(m, 'night'));
        if (slots.isSos || (!slots.morning && !slots.afternoon && !slots.night)) {
          sosMeds.push(formatMedItem(m, 'sos'));
        }
      });

      const slotLines: string[] = [];
      if (morningMeds.length > 0) {
        slotLines.push(`🌅 MORNING:\n${morningMeds.join(', • ')}`);
      }
      if (afternoonMeds.length > 0) {
        slotLines.push(`☀️ AFTERNOON:\n${afternoonMeds.join(', • ')}`);
      }
      if (nightMeds.length > 0) {
        slotLines.push(`🌙 NIGHT:\n${nightMeds.join(', • ')}`);
      }
      if (sosMeds.length > 0) {
        slotLines.push(`💊 WHEN NEEDED (SOS):\n${sosMeds.join(', • ')}`);
      }

      if (slotLines.length === 0 && activePrescribedMeds.length > 0) {
        slotLines.push(activePrescribedMeds.map((m: any) => formatMedItem(m)).join(', • '));
      }

      medicinesList = slotLines.join('\n\n') || 'Prescribed medicines';
    }

    try {
      sendResult = await sendMedicineReminder(
        patient.phone,
        patient.name,
        medicinesList,
        doctorName,
        clinicName,
        prescription?.clinicId || 'default',
        slotType,
        {
          currentDay,
          totalDays,
          date: scheduledDate,
        }
      );
    } catch (e: any) {
      console.error(`[Reminder Dispatch Error] sendMedicineReminder failed for reminder #${reminder.id}:`, e?.message || e);
      sendResult = null;
    }
  }

  if (sendResult?.success) {
    const isAdherenceMessage = reminder.messageType !== 'FOLLOW_UP';

    // Atomic update of reminder status + credit deduction ledger
    if (isAdherenceMessage && clinic && clinic.subscriptionStatus === 'ACTIVE' && (prisma as any).whatsAppCreditTransaction) {
      try {
        const currentBalance = (clinic as any).whatsappCreditBalance ?? 0;
        const newBalance = Math.max(0, currentBalance - 1);
        const shouldAlertLowBalance = newBalance < 100 && !(clinic as any).whatsappLowBalanceAlertSent;

        await prisma.$transaction([
          prisma.reminder.update({
            where: { id: reminder.id },
            data: {
              status: 'SENT',
              sentAt: new Date(),
              providerMessageId: sendResult.messageId || null,
            },
          }),
          prisma.clinic.update({
            where: { id: clinic.id },
            data: {
              whatsappCreditBalance: { decrement: 1 },
              whatsappLowBalanceAlertSent: shouldAlertLowBalance ? true : (clinic as any).whatsappLowBalanceAlertSent,
            },
          }),
          (prisma as any).whatsAppCreditTransaction.create({
            data: {
              clinicId: clinic.id,
              type: reminder.messageType === 'REFILL' ? 'REFILL_ALERT' : 'ADHERENCE_DOSE',
              amount: -1,
              balanceAfter: newBalance,
              referenceId: reminder.id,
              description: `WhatsApp Adherence deduction for reminder #${reminder.id}`,
            },
          }),
        ]);
        return { id: reminder.id, status: 'SENT' };
      } catch (txErr) {
        console.warn('Transaction fallback for reminder update:', txErr);
      }
    }

    // Standard fallback reminder update
    await prisma.reminder.update({
      where: { id: reminder.id },
      data: {
        status: 'SENT',
        sentAt: new Date(),
        providerMessageId: sendResult.messageId || null,
      },
    });
    return { id: reminder.id, status: 'SENT' };
  } else {
    await prisma.reminder.update({
      where: { id: reminder.id },
      data: { status: 'FAILED' },
    });
    return { id: reminder.id, status: 'FAILED', reason: 'WhatsApp send failed' };
  }
}

export async function GET(request: Request) {
  const startTime = Date.now();
  const authHeader = request.headers.get('authorization');
  const cronSecret = process.env.CRON_SECRET;

  // Authorization check for production: fail-closed if CRON_SECRET is not configured
  if (process.env.NODE_ENV === 'production') {
    if (!cronSecret) {
      console.error('[CRON Reminders] CRON_SECRET is not configured in production.');
      return new Response('CRON_SECRET not configured', { status: 500 });
    }
    const urlSecret = new URL(request.url).searchParams.get('secret');
    const isAuthorized = authHeader === `Bearer ${cronSecret}` || urlSecret === cronSecret;
    if (!isAuthorized) {
      return new Response('Unauthorized', { status: 401 });
    }
  }

  try {
    const now = new Date();

    // 1. Stalled Job Recovery Safety Net:
    // For jobs stuck in 'PROCESSING' > 15 mins:
    // - If already attempted >= 2 times: Hard-fail to prevent duplicate sends
    // - If attempted 1 time: Reset to 'PENDING' for one safe retry
    const fifteenMinutesAgo = new Date(Date.now() - 15 * 60 * 1000);
    
    await prisma.reminder.updateMany({
      where: {
        status: 'PROCESSING',
        updatedAt: { lte: fifteenMinutesAgo },
        attempts: { gte: 2 },
      },
      data: {
        status: 'FAILED',
      },
    });

    const recovered = await prisma.reminder.updateMany({
      where: {
        status: 'PROCESSING',
        updatedAt: { lte: fifteenMinutesAgo },
        attempts: { lt: 2 },
      },
      data: {
        status: 'PENDING',
      },
    });

    // 2. Truly Atomic Batch Claiming:
    // Atomically claim due reminders & increment attempt counter
    // 10-minute lookahead buffer to absorb Vercel cron invocation jitter (e.g. firing at 02:29:55 UTC)
    const dueWindow = new Date(now.getTime() + 10 * 60 * 1000);
    let claimedIds: string[] = [];

    try {
      // PostgreSQL atomic lock & claim using SKIP LOCKED
      const claimedRows: Array<{ id: string }> = await prisma.$queryRaw`
        WITH due_batch AS (
          SELECT id FROM "Reminder"
          WHERE "status" = 'PENDING' AND "scheduledFor" <= ${dueWindow}
          ORDER BY "scheduledFor" ASC
          LIMIT ${BATCH_SIZE}
          FOR UPDATE SKIP LOCKED
        )
        UPDATE "Reminder" r
        SET "status" = 'PROCESSING', "attempts" = r."attempts" + 1, "lastAttemptAt" = NOW(), "updatedAt" = NOW()
        FROM due_batch
        WHERE r.id = due_batch.id
        RETURNING r.id;
      `;
      claimedIds = claimedRows.map((r) => r.id);
    } catch (sqlErr) {
      // Fallback for non-PostgreSQL / SQLite test environments
      claimedIds = await prisma.$transaction(async (tx) => {
        const pending = await tx.reminder.findMany({
          where: {
            status: 'PENDING',
            scheduledFor: { lte: dueWindow },
          },
          select: { id: true },
          take: BATCH_SIZE,
          orderBy: { scheduledFor: 'asc' },
        });

        if (pending.length === 0) return [];
        const ids = pending.map((p) => p.id);

        await tx.reminder.updateMany({
          where: { id: { in: ids }, status: 'PENDING' },
          data: {
            status: 'PROCESSING',
            attempts: { increment: 1 },
            lastAttemptAt: new Date(),
          },
        });

        return ids;
      });
    }

    if (claimedIds.length === 0) {
      return NextResponse.json({
        message: 'No reminders due.',
        recoveredCount: recovered.count,
        processedCount: 0,
        durationMs: Date.now() - startTime,
      });
    }

    // 3. Fetch Full Clinical Details for Claimed Reminders
    const reminders = await prisma.reminder.findMany({
      where: { id: { in: claimedIds } },
      include: {
        patient: true,
        prescription: {
          include: {
            clinic: true,
            doctor: true,
            medicines: {
              include: {
                drug: true,
              },
            },
            reminders: {
              where: {
                messageType: { in: ['MEDICINE', 'MEDICINE_MORNING'] },
              },
              orderBy: { scheduledFor: 'asc' },
              select: { id: true, scheduledFor: true },
            },
          },
        },
      },
    });

    const results: Array<{ id: string; status: 'SENT' | 'FAILED'; reason?: string }> = [];

    // 4. Dispatch with Controlled Concurrency & Rate Limiting via Meta Cloud API
    const chunkSize = CONCURRENCY_LIMIT;
    const delayBetweenChunksMs = Math.max(50, Math.floor((1000 / MESSAGES_PER_SECOND) * chunkSize));

    for (let i = 0; i < reminders.length; i += chunkSize) {
      const chunk = reminders.slice(i, i + chunkSize);
      const chunkResults = await Promise.allSettled(
        chunk.map((reminder) => processSingleReminder(reminder))
      );

      chunkResults.forEach((cr, idx) => {
        if (cr.status === 'fulfilled') {
          results.push(cr.value);
        } else {
          results.push({
            id: chunk[idx].id,
            status: 'FAILED',
            reason: cr.reason?.message || 'Processing error',
          });
        }
      });

      if (i + chunkSize < reminders.length) {
        await sleep(delayBetweenChunksMs);
      }
    }

    const successCount = results.filter((r) => r.status === 'SENT').length;
    const failedCount = results.filter((r) => r.status === 'FAILED').length;

    return NextResponse.json({
      provider: isMetaConfigured() ? 'meta_cloud_api' : 'meta_mock',
      recoveredCount: recovered.count,
      processedCount: results.length,
      successCount,
      failedCount,
      durationMs: Date.now() - startTime,
      results,
    });
  } catch (error: any) {
    console.error('Reminder Cron Error:', error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

