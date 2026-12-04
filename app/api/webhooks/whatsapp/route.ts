export const dynamic = 'force-dynamic';

import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { maskPhoneForLog, sendWhatsAppServiceReply } from '@/services/whatsappService';

const OPT_OUT_KEYWORDS = new Set([
  'STOP',
  'STOP ALL',
  'STOP REMINDERS',
  'UNSUBSCRIBE',
  'CANCEL',
  'OPT OUT',
  'OPTOUT',
  'PAUSE',
  'NO MORE',
]);

const OPT_IN_KEYWORDS = new Set([
  'START',
  'RESUME',
  'SUBSCRIBE',
  'OPT IN',
  'OPTIN',
  'UNPAUSE',
  'YES',
]);

function timingSafeMatch(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function verifyMetaWebhookSignature(rawBody: string, signatureHeader: string | null): { ok: boolean; status: number; reason?: string } {
  const appSecret = (process.env.META_WA_APP_SECRET || '').trim();
  if (!appSecret) {
    return {
      ok: false,
      status: 503,
      reason: 'META_WA_APP_SECRET not configured',
    };
  }

  if (!signatureHeader || !signatureHeader.startsWith('sha256=')) {
    return { ok: false, status: 401, reason: 'Missing or invalid X-Hub-Signature-256 header' };
  }

  const providedHex = signatureHeader.slice('sha256='.length).trim().toLowerCase();
  const expectedHex = crypto
    .createHmac('sha256', appSecret)
    .update(rawBody, 'utf8')
    .digest('hex')
    .toLowerCase();

  if (!timingSafeMatch(providedHex, expectedHex)) {
    return { ok: false, status: 401, reason: 'Webhook signature mismatch' };
  }

  return { ok: true, status: 200 };
}

function extractIncomingText(msg: any): string {
  if (!msg || typeof msg !== 'object') return '';
  if (msg.type === 'text') return String(msg.text?.body || '').trim();
  if (msg.type === 'button') return String(msg.button?.text || msg.button?.payload || '').trim();
  if (msg.type === 'interactive') {
    return String(
      msg.interactive?.button_reply?.title ||
      msg.interactive?.button_reply?.id ||
      msg.interactive?.list_reply?.title ||
      ''
    ).trim();
  }
  return '';
}

function normalizeKeyword(raw: string): string {
  return raw
    .toUpperCase()
    .replace(/[^\w\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

async function findPatientIdsByPhone(senderPhone: string): Promise<string[]> {
  const digits = senderPhone.replace(/\D/g, '');
  if (!digits) return [];

  const last10 = digits.length >= 10 ? digits.slice(-10) : digits;
  const candidates = await prisma.patient.findMany({
    where: {
      phone: {
        endsWith: last10,
      },
    },
    select: {
      id: true,
      phone: true,
    },
  });

  return candidates
    .filter((p) => {
      const pDigits = (p.phone || '').replace(/\D/g, '');
      if (!pDigits) return false;
      const pLast10 = pDigits.length >= 10 ? pDigits.slice(-10) : pDigits;
      return pLast10 === last10;
    })
    .map((p) => p.id);
}

/**
 * Meta WhatsApp Cloud API Webhook Verification Challenge (GET)
 */
export async function GET(request: NextRequest) {
  const searchParams = request.nextUrl.searchParams;
  const mode = searchParams.get('hub.mode');
  const token = searchParams.get('hub.verify_token') || '';
  const challenge = searchParams.get('hub.challenge') || '';

  const expectedToken = (process.env.META_WA_WEBHOOK_VERIFY_TOKEN || '').trim();
  if (!expectedToken) {
    return NextResponse.json({ error: 'Webhook verification token not configured' }, { status: 503 });
  }

  if (mode === 'subscribe' && timingSafeMatch(token, expectedToken)) {
    return new NextResponse(challenge, {
      status: 200,
      headers: { 'Content-Type': 'text/plain' },
    });
  }

  return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
}

/**
 * Meta WhatsApp Cloud API Inbound Event Handler (POST)
 * Enforces X-Hub-Signature-256 verification and processes DPDP STOP/START opt-out commands.
 */
export async function POST(request: NextRequest) {
  try {
    const rawBody = await request.text();
    const signatureHeader = request.headers.get('x-hub-signature-256');
    const verification = verifyMetaWebhookSignature(rawBody, signatureHeader);

    if (!verification.ok) {
      return NextResponse.json({ error: verification.reason || 'Unauthorized' }, { status: verification.status });
    }

    let payload: any;
    try {
      payload = JSON.parse(rawBody);
    } catch {
      return NextResponse.json({ error: 'Invalid JSON payload' }, { status: 400 });
    }

    const entries = Array.isArray(payload?.entry) ? payload.entry : [];
    let optOutsProcessed = 0;
    let optInsProcessed = 0;

    for (const entry of entries) {
      const changes = Array.isArray(entry?.changes) ? entry.changes : [];
      for (const change of changes) {
        const messages = Array.isArray(change?.value?.messages) ? change.value.messages : [];
        for (const msg of messages) {
          const fromPhone = String(msg?.from || '').trim();
          const rawText = extractIncomingText(msg);
          if (!fromPhone || !rawText) continue;

          const command = normalizeKeyword(rawText);
          const isOptOut =
            OPT_OUT_KEYWORDS.has(command) ||
            command.startsWith('STOP ') ||
            command.startsWith('UNSUBSCRIBE ');
          const isOptIn = OPT_IN_KEYWORDS.has(command);

          if (!isOptOut && !isOptIn) continue;

          const patientIds = await findPatientIdsByPhone(fromPhone);

          if (isOptOut) {
            if (patientIds.length > 0) {
              await prisma.patient.updateMany({
                where: { id: { in: patientIds } },
                data: { whatsappConsent: false },
              });
              await prisma.reminder.updateMany({
                where: {
                  patientId: { in: patientIds },
                  status: 'PENDING',
                },
                data: { status: 'SUPERSEDED' },
              });
            }
            optOutsProcessed++;
            console.log(`[WhatsApp Webhook] Opt-out processed for ${maskPhoneForLog(fromPhone)} (${patientIds.length} record(s))`);

            try {
              await sendWhatsAppServiceReply(
                fromPhone,
                'You have been unsubscribed from automated RxNXT WhatsApp prescriptions and dose reminders. Reply START anytime to re-enable, or ask your clinic for a printed/PDF copy.'
              );
            } catch (replyErr) {
              console.warn('[WhatsApp Webhook] Failed sending opt-out confirmation:', replyErr);
            }
          } else if (isOptIn) {
            if (patientIds.length > 0) {
              await prisma.patient.updateMany({
                where: { id: { in: patientIds } },
                data: { whatsappConsent: true },
              });
            }
            optInsProcessed++;
            console.log(`[WhatsApp Webhook] Opt-in restored for ${maskPhoneForLog(fromPhone)} (${patientIds.length} record(s))`);

            try {
              await sendWhatsAppServiceReply(
                fromPhone,
                'Welcome back! You have re-enabled digital prescriptions and medicine reminders on WhatsApp from your RxNXT clinic. Reply STOP anytime to opt out.'
              );
            } catch (replyErr) {
              console.warn('[WhatsApp Webhook] Failed sending opt-in confirmation:', replyErr);
            }
          }
        }
      }
    }

    return NextResponse.json({
      received: true,
      optOutsProcessed,
      optInsProcessed,
    });
  } catch (err) {
    console.error('[WhatsApp Webhook] Error:', err);
    return NextResponse.json({ error: 'Webhook processing failed' }, { status: 500 });
  }
}
