import { moduleLogger } from './logger.js';

const log = moduleLogger('tilda-projection');

// Tilda Members CSV backfill rows; live form submissions win over them.
const BACKFILL_FORM_ID = 'members-csv';
// Mirrors the passport profile.update validation (max 40 chars).
const PHONE_MAX_LENGTH = 40;

interface SubmissionRow {
  id: string;
  formId: string | null;
  phone: string | null;
}

interface ProjectionDb {
  tildaWebhookSubmission: {
    findMany(args: {
      where: { email: string; status: string };
      orderBy: { receivedAt: 'desc' };
      select: { id: true; formId: true; phone: true };
    }): Promise<SubmissionRow[]>;
    updateMany(args: {
      where: { id: { in: string[] } };
      data: { status: string; processedAt: Date };
    }): Promise<{ count: number }>;
  };
  user: {
    update(args: { where: { id: string }; data: { phone: string } }): Promise<unknown>;
  };
}

export interface TildaProjectionTarget {
  id: string;
  email: string;
  phone: string | null;
}

export interface TildaProjectionResult {
  /** Phone that was (or, in dry mode, would be) written into the user. */
  phoneApplied: string | null;
  /** Intake rows matched by email and consumed by this projection. */
  submissionsMatched: number;
  applied: boolean;
}

function pickPhone(rows: SubmissionRow[]): string | null {
  const withPhone = rows.filter((row) => row.phone?.trim());
  const live = withPhone.find((row) => row.formId !== BACKFILL_FORM_ID);
  const chosen = live ?? withPhone[0];
  return chosen?.phone?.trim().slice(0, PHONE_MAX_LENGTH) ?? null;
}

/**
 * Additive projection of Tilda intake rows into an existing passport user:
 * fills the phone when the user has none and marks the consumed rows as
 * projected. Never overwrites existing profile fields and never creates
 * users or identity accounts.
 */
export async function projectTildaIntakeIntoUser(
  db: ProjectionDb,
  user: TildaProjectionTarget,
  options: { apply?: boolean } = {},
): Promise<TildaProjectionResult> {
  const apply = options.apply ?? true;
  const email = user.email.trim().toLowerCase();
  if (!email) return { phoneApplied: null, submissionsMatched: 0, applied: apply };

  const rows = await db.tildaWebhookSubmission.findMany({
    where: { email, status: 'received' },
    orderBy: { receivedAt: 'desc' },
    select: { id: true, formId: true, phone: true },
  });
  if (rows.length === 0) return { phoneApplied: null, submissionsMatched: 0, applied: apply };

  const phoneApplied = user.phone ? null : pickPhone(rows);
  if (apply) {
    if (phoneApplied) {
      await db.user.update({ where: { id: user.id }, data: { phone: phoneApplied } });
    }
    await db.tildaWebhookSubmission.updateMany({
      where: { id: { in: rows.map((row) => row.id) } },
      data: { status: 'projected', processedAt: new Date() },
    });
    log.info(
      { userId: user.id, submissions: rows.length, phoneApplied: Boolean(phoneApplied) },
      'tilda intake projected into user',
    );
  }

  return { phoneApplied, submissionsMatched: rows.length, applied: apply };
}
