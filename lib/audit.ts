import { prisma } from '@/lib/prisma';

export interface AuditLogInput {
  clinicId: string;
  userId?: string | null;
  userRole?: string | null;
  action: string;
  resourceType: 'PATIENT' | 'PRESCRIPTION' | 'LAB_ORDER' | 'BILL' | 'AUTH';
  resourceId?: string | null;
  metadata?: Record<string, unknown>;
  ipAddress?: string | null;
}

/**
 * Non-blocking DPDP access & action audit logger.
 * Never throws so it cannot disrupt clinical workflows.
 */
export async function logAudit(input: AuditLogInput): Promise<void> {
  try {
    await prisma.auditLog.create({
      data: {
        clinicId: input.clinicId,
        userId: input.userId || null,
        userRole: input.userRole || null,
        action: input.action,
        resourceType: input.resourceType,
        resourceId: input.resourceId || null,
        metadata: input.metadata ? JSON.stringify(input.metadata) : null,
        ipAddress: input.ipAddress || null,
      },
    });
  } catch (err) {
    console.warn('[AuditLog] Failed to write audit entry:', err);
  }
}
