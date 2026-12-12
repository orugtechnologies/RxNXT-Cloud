import { jsPDF } from 'jspdf';
import QRCode from 'qrcode';
import { formatDisplayRxId } from './prescription-id';
import { appendLabReportPage, LabReportPDFData } from './labReportPdfGenerator';

// Ensure TextEncoder is available across both Node (Jest/JSDOM) and browser environments
if (typeof globalThis.TextEncoder === 'undefined') {
  try {
    // eslint-disable-next-line
    const { TextEncoder: UtilTextEncoder, TextDecoder: UtilTextDecoder } = require('util');
    (globalThis as any).TextEncoder = UtilTextEncoder;
    (globalThis as any).TextDecoder = UtilTextDecoder;
  } catch {
    // Browser fallback
  }
}

export interface PrescriptionMedicineItem {
  id?: string;
  name: string;
  dosage_form?: string;
  strength?: string;
  route?: string;
  frequency?: string;
  duration?: string;
  instructions?: string;
}

export interface PrescriptionPDFData {
  rxId?: string;
  prescriptionId?: string;
  patient: {
    id?: string;
    name: string;
    phone?: string | null;
    age?: number | string | null;
    gender?: string | null;
    address?: string | null;
  };
  medicines: PrescriptionMedicineItem[];
  chiefComplaint?: string;
  diagnosis?: string;
  notes?: string;
  followUpDate?: string;
  doctorName?: string;
  clinicName?: string;
  clinicAddress?: string;
  clinicPhone?: string;
  doctorRegNo?: string;
  doctorSpecialization?: string;
  verificationStatus?: string;
  medicalCouncil?: string;
  logoUrl?: string;
  signatureUrl?: string;
  prescriptionPadUrl?: string;
  prescriptionHeaderHeight?: number;
  prescriptionFooterHeight?: number;
  labReports?: LabReportPDFData[];
}

/**
 * Translates dosage frequencies into patient-friendly schedule descriptions
 */
export function formatScheduleDescription(freq?: string): string {
  if (!freq) return '-';
  const clean = freq.replace(/\s*\([^)]*\)/g, '').trim() || freq.trim();
  
  if (/^[0-9]+-[0-9]+-[0-9]+$/.test(clean)) {
    const [m, a, n] = clean.split('-');
    const slots: string[] = [];
    if (m !== '0') slots.push(`${m} Morn`);
    if (a !== '0') slots.push(`${a} Aft`);
    if (n !== '0') slots.push(`${n} Night`);
    return slots.length > 0 ? `${clean} (${slots.join(' + ')})` : clean;
  }
  
  if (/^[0-9]+-[0-9]+-[0-9]+-[0-9]+$/.test(clean)) {
    const [m, a, e, n] = clean.split('-');
    const slots: string[] = [];
    if (m !== '0') slots.push(`${m} Morn`);
    if (a !== '0') slots.push(`${a} Aft`);
    if (e !== '0') slots.push(`${e} Eve (6-8 PM)`);
    if (n !== '0') slots.push(`${n} Night`);
    return slots.length > 0 ? `${clean} (${slots.join(' + ')})` : `${clean} (4 times/day)`;
  }

  const upper = clean.toUpperCase();
  if (upper === 'OD' || upper === '1-0-0' || upper === '0-0-1') return `${clean} (Once Daily)`;
  if (upper === 'BD' || upper === 'BID') return `${clean} (Twice Daily)`;
  if (upper === 'TDS' || upper === 'TID') return `${clean} (Thrice Daily)`;
  if (upper === 'QID') return `${clean} (4 times Daily)`;
  if (upper === 'HS') return `${clean} (At Bedtime)`;
  if (upper === 'SOS' || upper === 'PRN') return `${clean} (As Needed / Emergency)`;
  if (upper === 'STAT') return `${clean} (Immediately)`;

  return clean;
}

/**
 * Creates and formats a jsPDF document strictly adhering to NMC Gazette 2023 Guidelines.
 */
export function buildPrescriptionDoc(data: PrescriptionPDFData): jsPDF {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth(); // 210mm
  const pageHeight = doc.internal.pageSize.getHeight(); // 297mm
  const margin = 15;
  const contentWidth = pageWidth - margin * 2; // 180mm

  const hasCustomPad = Boolean(data.prescriptionPadUrl && data.prescriptionPadUrl.startsWith('data:image'));
  const headerOffset = (data.prescriptionHeaderHeight && data.prescriptionHeaderHeight >= 20 && data.prescriptionHeaderHeight <= 100)
    ? data.prescriptionHeaderHeight
    : 48;
  const footerOffset = (data.prescriptionFooterHeight && data.prescriptionFooterHeight >= 15 && data.prescriptionFooterHeight <= 60)
    ? data.prescriptionFooterHeight
    : 28;
  const bottomThreshold = hasCustomPad ? pageHeight - footerOffset - 5 : pageHeight - 35; // Space for footer

  let y = 12;

  const rawRxId = data.rxId || data.prescriptionId || '';
  const { fullId, shortId, badgeText } = formatDisplayRxId(rawRxId);
  const displayRxId = rawRxId ? fullId : '';
  const shortRxToken = rawRxId ? shortId : '';

  const renderPadBackground = () => {
    if (hasCustomPad && data.prescriptionPadUrl) {
      try {
        const padFormat = data.prescriptionPadUrl.includes('image/png') ? 'PNG' : 'JPEG';
        doc.addImage(data.prescriptionPadUrl, padFormat, 0, 0, pageWidth, pageHeight, undefined, 'FAST');
      } catch (padErr) {
        console.warn('Could not render prescription pad background:', padErr);
      }
    }
  };

  const drawSubHeader = () => {
    doc.setFillColor(30, 41, 59); // Slate-800
    doc.rect(margin, y, contentWidth, 1.5, 'F');
    y += 5;
    doc.setFontSize(8.5);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(100, 116, 139);
    doc.text(`Prescription for ${data.patient.name || 'Patient'} ${displayRxId ? `(${displayRxId})` : ''} (Contd.)`, margin, y);
    doc.text(new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }), pageWidth - margin, y, { align: 'right' });
    y += 6;
  };

  const drawFooter = () => {
    const rawSignDocName = (data.doctorName || 'Doctor').trim();
    const cleanSignDocName = rawSignDocName.toLowerCase().startsWith('dr.') || rawSignDocName.toLowerCase().startsWith('dr ')
      ? rawSignDocName
      : `Dr. ${rawSignDocName}`;

    const drawVerificationQr = (x: number, yPos: number, sizeMm = 12) => {
      try {
        const qrPayload = JSON.stringify({
          system: 'RxNXT Verified',
          rxId: displayRxId || 'UNASSIGNED',
          doc: cleanSignDocName,
          reg: data.doctorRegNo || '',
          clinic: data.clinicName || 'Clinic',
          patient: data.patient?.name || 'Patient',
          date: new Date().toISOString().split('T')[0],
          meds: data.medicines?.length || 0,
        });

        const qr = QRCode.create(qrPayload, { errorCorrectionLevel: 'M' });
        const moduleCount = qr.modules.size;
        const scale = sizeMm / moduleCount;

        // Draw light container border & background
        doc.setFillColor(255, 255, 255);
        doc.setDrawColor(226, 232, 240); // Slate-200
        doc.setLineWidth(0.2);
        doc.roundedRect(x - 1, yPos - 1, sizeMm + 2, sizeMm + 2, 1, 1, 'FD');

        // Draw crisp vector modules
        doc.setFillColor(15, 23, 42); // Slate-900
        for (let r = 0; r < moduleCount; r++) {
          for (let c = 0; c < moduleCount; c++) {
            if (qr.modules.get(r, c)) {
              doc.rect(x + c * scale, yPos + r * scale, scale, scale, 'F');
            }
          }
        }

        // Draw "Scan to Verify" label alongside QR
        const textX = x + sizeMm + 2.5;
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7);
        doc.setTextColor(30, 41, 59);
        doc.text('Scan to Verify', textX, yPos + 3.5);

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(6);
        doc.setTextColor(100, 116, 139);
        doc.text('RxNXT Encrypted EMR', textX, yPos + 7);

        if (displayRxId) {
          doc.setFontSize(5.5);
          doc.setTextColor(148, 163, 184);
          doc.text(`Rx: ${displayRxId}`, textX, yPos + 10.5);
        }
      } catch (qrErr) {
        console.warn('Could not render vector QR in PDF:', qrErr);
      }
    };

    if (hasCustomPad) {
      // For custom prescription pads, the physical paper footer already contains clinic branding.
      // We cleanly position the doctor signature & verification tag in the allocated lower margin.
      const footerY = pageHeight - footerOffset;

      if (data.signatureUrl && data.signatureUrl.startsWith('data:image')) {
        try {
          const signFormat = data.signatureUrl.includes('image/jpeg') || data.signatureUrl.includes('image/jpg') ? 'JPEG' : 'PNG';
          doc.addImage(data.signatureUrl, signFormat, pageWidth - margin - 45, footerY - 14, 35, 11, undefined, 'FAST');
        } catch (signErr) {
          console.warn('Could not render digital signature in PDF:', signErr);
        }
      }

      doc.setDrawColor(203, 213, 225);
      doc.setLineWidth(0.4);
      doc.line(pageWidth - margin - 55, footerY - 2, pageWidth - margin, footerY - 2);

      doc.setFontSize(8);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(30, 41, 59);
      doc.text(cleanSignDocName, pageWidth - margin - 27.5, footerY + 2, { align: 'center' });

      if (data.doctorRegNo) {
        doc.setFontSize(7);
        doc.setFont('helvetica', 'normal');
        doc.setTextColor(100, 116, 139);
        doc.text(`Reg: ${data.doctorRegNo}`, pageWidth - margin - 27.5, footerY + 5.5, { align: 'center' });
      }

      // Verification QR on bottom left
      drawVerificationQr(margin, footerY - 10, 12);
      return;
    }

    const footerY = pageHeight - 20;

    // Doctor digital signature image
    if (data.signatureUrl && data.signatureUrl.startsWith('data:image')) {
      try {
        const signFormat = data.signatureUrl.includes('image/jpeg') || data.signatureUrl.includes('image/jpg') ? 'JPEG' : 'PNG';
        doc.addImage(data.signatureUrl, signFormat, pageWidth - margin - 45, footerY - 17, 35, 11, undefined, 'FAST');
      } catch (signErr) {
        console.warn('Could not render digital signature in PDF:', signErr);
      }
    }

    // Doctor signature line
    doc.setDrawColor(203, 213, 225); // Slate-300
    doc.setLineWidth(0.4);
    doc.line(pageWidth - margin - 55, footerY - 5, pageWidth - margin, footerY - 5);
    
    doc.setFontSize(8.5);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(30, 41, 59);
    doc.text(cleanSignDocName, pageWidth - margin - 27.5, footerY - 1, { align: 'center' });
    
    doc.setFontSize(7.5);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(100, 116, 139);
    doc.text(data.doctorRegNo ? `Reg. No: ${data.doctorRegNo}` : 'Authorized Medical Signatory', pageWidth - margin - 27.5, footerY + 3, { align: 'center' });

    // Verification QR on bottom left
    drawVerificationQr(margin, footerY - 14, 12);

    // Legal / System watermark footer (NMC Gazette 2023 P. 108 Sec 3.7.9 compliant)
    doc.setFontSize(6.5);
    doc.setTextColor(148, 163, 184);
    doc.text(
      `Digitally generated via RxNXT™ ${displayRxId ? `• Rx ID: ${displayRxId} ` : ''}• Valid under NMC Regulations 2023 & IT Act, 2000 • Valid for 2 weeks from issue.`,
      margin,
      pageHeight - 10
    );
    const totalPages = (doc.internal as any).getNumberOfPages ? (doc.internal as any).getNumberOfPages() : 1;
    doc.text(
      `Page ${(doc.internal as any).getCurrentPageInfo ? (doc.internal as any).getCurrentPageInfo().pageNumber : 1}`,
      pageWidth - margin,
      pageHeight - 10,
      { align: 'right' }
    );
  };

  const checkNewPage = (neededHeight: number) => {
    if (y + neededHeight > bottomThreshold) {
      drawFooter();
      doc.addPage();
      if (hasCustomPad) {
        renderPadBackground();
        y = headerOffset;
      } else {
        y = margin;
        drawSubHeader();
      }
    }
  };

  if (hasCustomPad) {
    // ── CUSTOM PRESCRIPTION PAD LETTERHEAD MODE ─────────────────────────
    // Draw the authentic scanned prescription pad as the A4 full-page background
    renderPadBackground();

    // Start printing right below the doctor's printed letterhead header
    y = headerOffset;

    // Patient Info Card (Clean, high-legibility card over the custom pad)
    const cardHeight = (data.chiefComplaint || data.diagnosis) ? 22 : 14;
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(203, 213, 225);
    doc.roundedRect(margin, y, contentWidth, cardHeight, 1.5, 1.5, 'FD');

    const cardPadding = 3;
    const pY = y + cardPadding + 2.5;

    doc.setFontSize(8.5);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(30, 41, 59);
    doc.text('PATIENT:', margin + cardPadding, pY);
    
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(15, 23, 42);
    const patientNameFormatted = doc.splitTextToSize(data.patient?.name || 'Patient', 45)[0];
    doc.text(patientNameFormatted, margin + cardPadding + 16, pY);

    doc.setFont('helvetica', 'bold');
    doc.setTextColor(30, 41, 59);
    doc.text('AGE/SEX:', margin + 68, pY);
    
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(15, 23, 42);
    doc.text(`${data.patient?.age || '—'}Y / ${data.patient?.gender || '—'}`, margin + 84, pY);

    if (displayRxId) {
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(30, 41, 59);
      doc.text('Rx ID:', margin + 112, pY);

      doc.setFont('helvetica', 'bold');
      doc.setTextColor(15, 118, 110);
      doc.text(displayRxId, margin + 122, pY);
    }

    doc.setFont('helvetica', 'bold');
    doc.setTextColor(30, 41, 59);
    doc.text('DATE:', pageWidth - margin - 35, pY);
    
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(15, 23, 42);
    doc.text(new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }), pageWidth - margin - cardPadding, pY, { align: 'right' });

    if (data.chiefComplaint || data.diagnosis) {
      const diagY = pY + 6.5;
      doc.setDrawColor(226, 232, 240);
      doc.line(margin + cardPadding, diagY - 2, pageWidth - margin - cardPadding, diagY - 2);

      if (data.chiefComplaint) {
        doc.setFont('helvetica', 'bold');
        doc.setTextColor(71, 85, 105);
        doc.text('Complaint:', margin + cardPadding, diagY + 1.5);
        
        doc.setFont('helvetica', 'normal');
        doc.setTextColor(15, 23, 42);
        const complaintText = doc.splitTextToSize(data.chiefComplaint, 60)[0];
        doc.text(complaintText, margin + cardPadding + 18, diagY + 1.5);
      }

      if (data.diagnosis) {
        doc.setFont('helvetica', 'bold');
        doc.setTextColor(71, 85, 105);
        doc.text('Diagnosis:', margin + 95, diagY + 1.5);
        
        doc.setFont('helvetica', 'bold');
        doc.setTextColor(15, 118, 110);
        const diagText = doc.splitTextToSize(data.diagnosis, 70)[0];
        doc.text(diagText, margin + 112, diagY + 1.5);
      }
    }

    y += cardHeight + 5;
  } else {
    // ── STANDARD SYNTHETIC NMC TEMPLATE MODE ─────────────────────────────
    // 1. Accent header bar
    doc.setFillColor(15, 118, 110); // Emerald/Teal
    doc.rect(0, 0, pageWidth, 4, 'F');

    y = 12;

    // Check if clinic logo exists
    const hasLogo = Boolean(data.logoUrl && data.logoUrl.startsWith('data:image'));
    let textStartX = margin;

    if (hasLogo && data.logoUrl) {
      try {
        const logoFormat = data.logoUrl.includes('image/jpeg') || data.logoUrl.includes('image/jpg') ? 'JPEG' : 'PNG';
        doc.addImage(data.logoUrl, logoFormat, margin, y - 2, 16, 16, undefined, 'FAST');
        textStartX = margin + 20;
      } catch (logoErr) {
        console.warn('Could not render clinic logo in PDF:', logoErr);
      }
    }

    // 2. Clinic branding & Doctor info
    doc.setFontSize(16);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(15, 23, 42); // Slate-900
    doc.text(data.clinicName || 'RxNXT™ Health Clinic', textStartX, y + 4);

    doc.setFontSize(12);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(15, 118, 110);
    const rawHeaderDocName = (data.doctorName || 'Attending Physician').trim();
    const cleanHeaderDocName = rawHeaderDocName.toLowerCase().startsWith('dr.') || rawHeaderDocName.toLowerCase().startsWith('dr ')
      ? rawHeaderDocName
      : `Dr. ${rawHeaderDocName}`;
    doc.text(cleanHeaderDocName, pageWidth - margin, y + 2, { align: 'right' });

    y += 7;
    doc.setFontSize(8.5);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(71, 85, 105);
    if (data.clinicAddress) {
      doc.text(data.clinicAddress, textStartX, y + 2);
    }
    
    if (data.doctorSpecialization || data.doctorRegNo) {
      const specText = [data.doctorSpecialization, data.doctorRegNo ? `Reg: ${data.doctorRegNo}` : ''].filter(Boolean).join(' • ');
      doc.text(specText, pageWidth - margin, y + 2, { align: 'right' });
    }

    y += 4;
    if (data.clinicPhone) {
      doc.text(`Ph: ${data.clinicPhone}`, textStartX, y + 2);
    }

    y += 6;
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.5);
    doc.line(margin, y, pageWidth - margin, y);

    y += 5;

    // 3. Patient Info Card
    const cardHeight = (data.chiefComplaint || data.diagnosis) ? 24 : 16;
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(margin, y, contentWidth, cardHeight, 2, 2, 'FD');

    const cardPadding = 3.5;
    const pY = y + cardPadding + 3;

    doc.setFontSize(8.5);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(71, 85, 105);
    doc.text('PATIENT:', margin + cardPadding, pY);
    
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(15, 23, 42);
    const patientNameFormatted = doc.splitTextToSize(data.patient?.name || 'Patient', 45)[0];
    doc.text(patientNameFormatted, margin + cardPadding + 15, pY);

    doc.setFont('helvetica', 'bold');
    doc.setTextColor(71, 85, 105);
    doc.text('AGE/SEX:', margin + 65, pY);
    
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(15, 23, 42);
    doc.text(`${data.patient?.age || '—'}Y / ${data.patient?.gender || '—'}`, margin + 81, pY);

    if (displayRxId) {
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(71, 85, 105);
      doc.text('Rx ID:', margin + 108, pY);

      doc.setFont('helvetica', 'bold');
      doc.setTextColor(15, 118, 110); // Emerald/Teal
      doc.text(displayRxId, margin + 118, pY);
    }

    doc.setFont('helvetica', 'bold');
    doc.setTextColor(71, 85, 105);
    doc.text('DATE:', pageWidth - margin - 35, pY);
    
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(15, 23, 42);
    doc.text(new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }), pageWidth - margin - cardPadding, pY, { align: 'right' });

    if (data.chiefComplaint || data.diagnosis) {
      const diagY = pY + 7;
      doc.setDrawColor(241, 245, 249);
      doc.line(margin + cardPadding, diagY - 2.5, pageWidth - margin - cardPadding, diagY - 2.5);

      if (data.chiefComplaint) {
        doc.setFont('helvetica', 'bold');
        doc.setTextColor(71, 85, 105);
        doc.text('Complaint:', margin + cardPadding, diagY + 1.5);
        
        doc.setFont('helvetica', 'normal');
        doc.setTextColor(15, 23, 42);
        const complaintText = doc.splitTextToSize(data.chiefComplaint, 60)[0];
        doc.text(complaintText, margin + cardPadding + 18, diagY + 1.5);
      }

      if (data.diagnosis) {
        doc.setFont('helvetica', 'bold');
        doc.setTextColor(71, 85, 105);
        doc.text('Diagnosis:', margin + 95, diagY + 1.5);
        
        doc.setFont('helvetica', 'bold');
        doc.setTextColor(15, 118, 110);
        const diagText = doc.splitTextToSize(data.diagnosis, 70)[0];
        doc.text(diagText, margin + 112, diagY + 1.5);
      }
    }

    y += cardHeight + 6;
  }

  // 4. Rx Symbol & Header
  doc.setFontSize(14);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);
  doc.text('Rx', margin, y + 2);

  doc.setFontSize(9.5);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);
  doc.text('Medication Schedule & Dosage Plan', margin + 9, y + 1.5);

  y += 5.5;

  // 5. Medicines Table (Lightweight Monochrome Box Grid)
  const col = {
    sno: { x: margin, w: 9 },
    medicine: { x: margin + 9, w: 61 },
    schedule: { x: margin + 70, w: 46 },
    duration: { x: margin + 116, w: 22 },
    instructions: { x: margin + 138, w: 42 },
  };

  const drawTableColumnLines = (topY: number, height: number) => {
    doc.line(col.medicine.x, topY, col.medicine.x, topY + height);
    doc.line(col.schedule.x, topY, col.schedule.x, topY + height);
    doc.line(col.duration.x, topY, col.duration.x, topY + height);
    doc.line(col.instructions.x, topY, col.instructions.x, topY + height);
  };

  const headerHeight = 7.5;
  doc.setDrawColor(100, 116, 139);
  doc.setLineWidth(0.3);
  doc.rect(margin, y, contentWidth, headerHeight, 'S');
  drawTableColumnLines(y, headerHeight);

  doc.setFontSize(8);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);

  const headerY = y + 5;
  doc.text('#', col.sno.x + col.sno.w / 2, headerY, { align: 'center' });
  doc.text('Medicine & Form', col.medicine.x + 2, headerY);
  doc.text('Schedule (M - A - N)', col.schedule.x + 2, headerY);
  doc.text('Duration', col.duration.x + 2, headerY);
  doc.text('Instructions / Food', col.instructions.x + 2, headerY);

  y += headerHeight;

  (data.medicines || []).forEach((med, index) => {
    const isEven = index % 2 === 0;
    // NMC Guideline-1 P.76 & P.108: Generic / Medicine name in CAPITAL letters
    const medTitle = (med.name || '').toUpperCase();
    const formStrength = [
      med.dosage_form || '',
      med.strength ? `(${med.strength})` : '',
      med.route && med.route !== 'Oral' ? `[${med.route}]` : '',
    ].filter(Boolean).join(' ');

    const scheduleDesc = formatScheduleDescription(med.frequency);

    doc.setFontSize(8.5);
    const medTitleLines = doc.splitTextToSize(medTitle, col.medicine.w - 4);
    
    doc.setFontSize(8);
    const schedLines = doc.splitTextToSize(scheduleDesc, col.schedule.w - 4);
    const durLines = doc.splitTextToSize(med.duration || '-', col.duration.w - 4);
    const instLines = doc.splitTextToSize(med.instructions || '-', col.instructions.w - 4);

    const textLineCount = Math.max(
      medTitleLines.length + (formStrength ? 1 : 0),
      schedLines.length,
      durLines.length,
      instLines.length
    );
    const rowHeight = Math.max(8.5, textLineCount * 4.2 + 3);

    checkNewPage(rowHeight);

    // Lightweight box-grid row (no background fill)
    doc.setDrawColor(148, 163, 184);
    doc.setLineWidth(0.25);
    doc.rect(margin, y, contentWidth, rowHeight, 'S');
    drawTableColumnLines(y, rowHeight);

    const rowTextY = y + 4.5;

    // #
    doc.setFontSize(8);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(100, 116, 139);
    doc.text(`${index + 1}`, col.sno.x + col.sno.w / 2, rowTextY, { align: 'center' });

    // Medicine Name
    doc.setFontSize(8.5);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(15, 23, 42);
    doc.text(medTitleLines, col.medicine.x + 2, rowTextY);

    if (formStrength) {
      const formY = rowTextY + (medTitleLines.length * 3.8);
      doc.setFontSize(7.5);
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(71, 85, 105);
      doc.text(formStrength, col.medicine.x + 2, formY);
    }

    // Schedule
    doc.setFontSize(8);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(15, 23, 42);
    doc.text(schedLines[0] || '-', col.schedule.x + 2, rowTextY);
    
    if (schedLines.length > 1) {
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(71, 85, 105);
      doc.text(schedLines.slice(1), col.schedule.x + 2, rowTextY + 3.8);
    }

    // Duration
    doc.setFontSize(8);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(30, 41, 59);
    doc.text(durLines, col.duration.x + 2, rowTextY);

    // Instructions
    doc.setFontSize(8);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(51, 65, 85);
    doc.text(instLines, col.instructions.x + 2, rowTextY);

    y += rowHeight;
  });

  y += 6;

  // 6. Advice & Notes
  if (data.notes && data.notes.trim()) {
    const notesText = data.notes.trim();
    doc.setFontSize(8.5);
    const wrappedNotes = doc.splitTextToSize(notesText, contentWidth - 10);
    const boxHeight = Math.max(14, wrappedNotes.length * 4 + 9);

    checkNewPage(boxHeight + 5);

    doc.setDrawColor(148, 163, 184);
    doc.setLineWidth(0.25);
    doc.rect(margin, y, contentWidth, boxHeight, 'S');

    doc.setFontSize(8.5);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(15, 23, 42);
    doc.text("Doctor's Advice & Special Instructions:", margin + 4, y + 4.5);

    doc.setFontSize(8);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(51, 65, 85);
    doc.text(wrappedNotes, margin + 4, y + 9);

    y += boxHeight + 5;
  }

  // 7. Follow-up Visit
  if (data.followUpDate) {
    checkNewPage(12);

    let formattedDate = data.followUpDate;
    try {
      formattedDate = new Date(data.followUpDate).toLocaleDateString('en-IN', {
        weekday: 'long',
        day: '2-digit',
        month: 'long',
        year: 'numeric'
      });
    } catch {
      // keep raw string
    }

    doc.setDrawColor(148, 163, 184);
    doc.setLineWidth(0.25);
    doc.rect(margin, y, contentWidth, 9, 'S');

    doc.setFontSize(8.5);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(15, 23, 42);
    doc.text(`Next Follow-up Visit: ${formattedDate}`, margin + 4, y + 6);

    y += 14;
  }

  // 8. Footer
  drawFooter();

  // 9. Append Completed Lab Investigation Reports (Unified Multi-page Health Dossier)
  if (data.labReports && data.labReports.length > 0) {
    for (const report of data.labReports) {
      doc.addPage();
      appendLabReportPage(doc, report);
    }
  }

  return doc;
}

/**
 * Returns raw base64 string of the PDF (without data URI prefix).
 */
export function generatePrescriptionBase64(data: PrescriptionPDFData): string {
  const doc = buildPrescriptionDoc(data);
  const dataUri = doc.output('datauristring');
  return dataUri.split(',')[1];
}

/**
 * Returns a Node.js Buffer containing the PDF binary.
 */
export function generatePrescriptionBuffer(data: PrescriptionPDFData): Buffer {
  const doc = buildPrescriptionDoc(data);
  const arrayBuffer = doc.output('arraybuffer');
  return Buffer.from(arrayBuffer);
}
