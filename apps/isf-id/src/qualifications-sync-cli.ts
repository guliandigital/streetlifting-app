/**
 * Pull committee-approved qualifications from streetlifting.pro and verify the matching ISF ID roles.
 *
 *   node dist/qualifications-sync-cli.js            # preview, writes nothing
 *   node dist/qualifications-sync-cli.js --apply    # systemd timer isf-id-qualifications.timer
 *
 * Env: DATABASE_URL, SITE_QUALIFICATIONS_URL (default https://streetlifting.pro/api/certificates/?op=qualifications),
 * SITE_QUALIFICATIONS_TOKEN (= ISF_QUALIFICATIONS_TOKEN of the site).
 */
import { PrismaClient } from '../generated/prisma/index.js';
import {
  planQualificationSync,
  SOURCE,
  type PersonForSync,
  type SiteQualification,
} from './qualifications.js';

const ACTOR = 'sync:site-qualifications';

async function main() {
  const apply = process.argv.includes('--apply');
  const url =
    process.env.SITE_QUALIFICATIONS_URL ||
    'https://streetlifting.pro/api/certificates/?op=qualifications';
  const token = process.env.SITE_QUALIFICATIONS_TOKEN || '';
  if (!token) throw new Error('SITE_QUALIFICATIONS_TOKEN is not set');
  const res = await fetch(url, { headers: { authorization: `Bearer ${token}` } });
  if (!res.ok) throw new Error(`site answered ${res.status}`);
  const feed =
    ((await res.json()) as { qualifications?: SiteQualification[] }).qualifications ?? [];

  const db = new PrismaClient();
  try {
    const subjects = [...new Set(feed.map((q) => q.subject).filter(Boolean))];
    const links = await db.personAccount.findMany({
      where: { accountId: { in: subjects }, person: { status: 'active' } },
      select: {
        accountId: true,
        person: {
          select: {
            id: true,
            number: true,
            roles: { select: { role: true, level: true, status: true, verifiedBy: true } },
          },
        },
      },
    });
    const people = new Map<string, PersonForSync>(links.map((l) => [l.accountId, l.person]));
    const plan = planQualificationSync(feed, people, new Date().toISOString().slice(0, 10));
    let applied = 0;
    if (apply) {
      for (const action of plan.actions) {
        await db.$transaction(async (tx) => {
          const where = { personId_role: { personId: action.personId, role: action.role } };
          if (action.kind === 'verify') {
            const data = {
              level: action.level,
              status: 'verified',
              validFrom: action.validFrom,
              validTo: action.validTo,
              evidence: action.evidence,
              verifiedBy: action.verifiedBy,
              verifiedAt: new Date(),
            };
            await tx.personRole.upsert({
              where,
              create: {
                id: crypto.randomUUID(),
                personId: action.personId,
                role: action.role,
                source: SOURCE,
                ...data,
              },
              update: data,
            });
          } else {
            await tx.personRole.updateMany({
              where: {
                personId: action.personId,
                role: action.role,
                verifiedBy: action.verifiedBy,
              },
              data: {
                status: 'declared',
                verifiedBy: null,
                verifiedAt: null,
                validTo: null,
                evidence: `${action.reason}; was ${action.verifiedBy}`,
              },
            });
          }
          await tx.personChange.create({
            data: { personId: action.personId, kind: 'updated', actor: ACTOR },
          });
        });
        applied++;
      }
    }
    process.stdout.write(
      `${JSON.stringify({
        mode: apply ? 'apply' : 'preview',
        feed: feed.length,
        unchanged: plan.unchanged,
        applied,
        actions: plan.actions.map((a) => ({
          kind: a.kind,
          number: a.number,
          role: a.role,
          level: 'level' in a ? a.level : undefined,
          by: a.verifiedBy,
        })),
        held: plan.held,
      })}\n`,
    );
  } finally {
    await db.$disconnect();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
