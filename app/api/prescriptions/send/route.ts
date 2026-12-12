export const dynamic = 'force-dynamic';
import { NextResponse } from 'next/server';
import { getAuthenticatedUser } from '@/lib/auth-server';
import { prisma } from '@/lib/prisma';
import { sendPrescriptionPDF } from '@/services/whatsappService';
import { getPublicAppUrl } from '@/lib/utils';
import { formatPrescriptionSchedule } from '@/lib/prescriptionScheduleFormatter';
import { generatePrescriptionBase64 } from '@/lib/prescriptionPdfGenerator';
import { getCompletedLabReportsForPatient } from '@/lib/prescriptionLabHelper';
import { getClinicSubscription, getClinicWhatsAppUsage } from '@/lib/subscription';
import { logAudit } from '@/lib/audit';

export async function POST(request: Request) {
  const user = await getAuthenticatedUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  try {
    const sub = await getClinicSubscription(user.clinicId);
    if (!sub.allowed) {
      return NextResponse.json({
        error: sub.isUsageLocked ? 'TRIAL_USAGE_LIMIT_REACHED' : 'SUBSCRIPTION_EXPIRED',
        message: sub.isUsageLocked
          ? `Your 150-prescription free trial has ended (${sub.prescriptionsCount || 150}/${sub.trialPrescriptionCap || 150} used). Please select a subscription plan to continue sending prescriptions.`
          : 'Your subscription has expired. Please renew your subscription to continue sending WhatsApp prescriptions.',
        subscription: sub,
      }, { status: 403 });
    }

    // Guard Rail 2: Free Trial WhatsApp Cap (500 messages max per trial)
    const usage = await getClinicWhatsAppUsage(user.clinicId);
    if (!usage.allowed) {
      return NextResponse.json({
        error: 'TRIAL_WHATSAPP_CAP_EXCEEDED',
        message: `Your free trial has reached the limit of ${usage.cap} WhatsApp messages (${usage.used} sent). Please upgrade to an annual plan to continue automated WhatsApp delivery.`,
        usage,
      }, { status: 403 });
    }

    const { prescriptionId, pdfBase64, overridePhone } = await request.json();

    if (!prescriptionId) {
      return NextResponse.json({ error: 'Missing prescriptionId' }, { status: 400 });
    }

    // Fetch Prescription, Patient, Encounter, and Medicines
    const prescription = await prisma.prescription.findUnique({
      where: { id: prescriptionId },
      include: {
        patient: true,
        clinic: true,
        encounter: true,
        medicines: {
          include: {
            drug: true,
          }
        }
      }
    });

    if (!prescription || !prescription.patient) {
      return NextResponse.json({ error: 'Prescription or Patient not found' }, { status: 404 });
    }

    // Strict Multi-Tenant Authorization Guard
    if (prescription.clinicId !== user.clinicId && user.role !== 'superadmin') {
      return NextResponse.json(
        { error: 'Forbidden: Access to this prescription is not allowed for your clinic' },
        { status: 403 }
      );
    }

    // DPDP Act Section 6/7: Do not dispatch WhatsApp messages when the patient has opted out
    if (prescription.patient.whatsappConsent === false) {
      return NextResponse.json(
        {
          error: 'WHATSAPP_CONSENT_OPTED_OUT',
          message: 'Patient has opted out of WhatsApp delivery. Please download or print the PDF instead.',
        },
        { status: 403 }
      );
    }

    // Ensure we have a destination phone number to send to
    const destinationPhone = overridePhone?.trim() || prescription.patient.phone;
    if (!destinationPhone) {
      return NextResponse.json({ error: 'No phone number provided for prescription delivery' }, { status: 400 });
    }

    const baseUrl = getPublicAppUrl();
    const pdfDirectUrl = `${baseUrl}/api/prescriptions/${prescription.id}/pdf`;

    // Query completed lab reports for this patient & visit (for zero-cost unified dossier)
    const doctor = await prisma.user.findUnique({
      where: { id: prescription.doctorId || user.id }
    });

    const labReports = await getCompletedLabReportsForPatient({
      patientId: prescription.patientId,
      clinicId: prescription.clinicId,
      referenceDate: prescription.createdAt,
      fallbackDoctorName: doctor?.fullName || user.fullName,
      fallbackClinic: prescription.clinic ? {
        name: prescription.clinic.name,
        address: prescription.clinic.address,
        phone: prescription.clinic.phone,
      } : undefined,
      patient: prescription.patient ? {
        name: prescription.patient.name,
        age: prescription.patient.age,
        gender: prescription.patient.gender,
        phone: prescription.patient.phone,
      } : undefined,
    });

    // Synthesize structured time-of-day Medication Schedule
    const formatted = formatPrescriptionSchedule({
      patientName: prescription.patient.name,
      clinicName: prescription.clinic.name,
      medicines: prescription.medicines || [],
      diagnosis: prescription.encounter?.diagnosis,
      doctorNotes: prescription.encounter?.notes,
      followUpDate: prescription.encounter?.followUpDate,
      pdfDirectUrl,
      labReportCount: labReports.length,
    });

    // Ensure PDF Base64 is generated if not sent by client (guaranteed fallback)
    let finalPdfBase64 = pdfBase64;
    if (!finalPdfBase64) {
      try {
        finalPdfBase64 = generatePrescriptionBase64({
          rxId: prescription.id,
          prescriptionId: prescription.id,
          patient: prescription.patient,
          medicines: (prescription.medicines || []).map(m => ({
            id: m.id,
            name: m.customName || m.drug?.brandName || m.drug?.genericName || 'Medicine',
            dosage_form: m.dosageForm || undefined,
            strength: m.strength || undefined,
            route: m.route || undefined,
            frequency: m.frequency || '',
            duration: m.duration || '',
            instructions: m.instructions || ''
          })),
          chiefComplaint: prescription.encounter?.chiefComplaint || undefined,
          diagnosis: prescription.encounter?.diagnosis || undefined,
          notes: prescription.encounter?.notes || undefined,
          followUpDate: prescription.encounter?.followUpDate || undefined,
          doctorName: doctor?.fullName || user.fullName || undefined,
          clinicName: prescription.clinic?.name || undefined,
          clinicAddress: prescription.clinic?.address || undefined,
          clinicPhone: prescription.clinic?.phone || undefined,
          doctorRegNo: doctor?.registrationNumber || undefined,
          doctorSpecialization: doctor?.specialization || undefined,
          verificationStatus: doctor?.verificationStatus || undefined,
          medicalCouncil: doctor?.medicalCouncil || undefined,
          logoUrl: prescription.clinic?.logoUrl || undefined,
          signatureUrl: doctor?.signatureUrl || undefined,
          prescriptionPadUrl: (prescription.clinic as any)?.prescriptionPadUrl || undefined,
          prescriptionHeaderHeight: (prescription.clinic as any)?.prescriptionHeaderHeight ?? 48,
          prescriptionFooterHeight: (prescription.clinic as any)?.prescriptionFooterHeight ?? 30,
          labReports,
        });
      } catch (genErr) {
        console.warn('[Server PDF Gen Warning]:', genErr);
      }
    }

    // Dispatch WhatsApp Super-Prescription Message with Medication Schedule and Official PDF
    const result = await sendPrescriptionPDF(
      destinationPhone,
      prescription.patient.name,
      prescription.clinic.name,
      pdfDirectUrl,
      finalPdfBase64,
      prescription.clinicId,
      formatted.templateSummary,
      prescription.id,
      {
        templateSummary: formatted.templateSummary,
        fullMessageBody: formatted.fullMessageBody,
        slotDetails: formatted.slotDetails,
      }
    );

    await logAudit({
      clinicId: user.clinicId,
      userId: user.id,
      userRole: user.role,
      action: 'RX_WHATSAPP_SEND',
      resourceType: 'PRESCRIPTION',
      resourceId: prescription.id,
      metadata: { template: (result as any)?.template || 'unknown' },
    });

    return NextResponse.json({ success: true, result });
  } catch (error: any) {
    console.error('Error in send-prescription API:', error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

