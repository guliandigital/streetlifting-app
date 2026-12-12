/**
 * Import of people data held by streetlifting.pro: Passport profiles and confirmed "this is my card" claims.
 *
 *   node dist/people-site-import-cli.js --file site-export.json --out preview.json                     # dry run
 *   node dist/people-site-import-cli.js --file site-export.json --out applied.json --apply --plan-hash <sha256>
 *
 * The export is read from the site database (read-only) and carries no contacts or photos.
 * Env: DATABASE_URL (ISF ID, written only with --apply).
 */
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { PrismaClient } from '../generated/prisma/index.js';
import { applySitePlan, planSiteImport, type SiteExport } from './people-site.js';

function argument(name: string): string | undefined {
  const index = process.argv.indexOf(`--${name}`);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

async function main() {
  const file = argument('file');
  const out = argument('out');
  if (!file || !out) throw new Error('--file <export.json> and --out <report.json> are required');
  const apply = process.argv.includes('--apply');
  const input = JSON.parse(readFileSync(file, 'utf8')) as SiteExport;
  const db = new PrismaClient();
  try {
    const [people, accounts] = await Promise.all([
      db.person.findMany({
        where: { status: 'active' },
        select: {
          id: true,
          number: true,
          displayName: true,
          latinName: true,
          aliases: true,
          account: { select: { accountId: true } },
          sources: { where: { system: 'archive' }, select: { externalId: true } },
        },
        orderBy: { number: 'asc' },
      }),
      db.identityAccount.findMany({ where: { status: 'active' }, select: { id: true } }),
    ]);
    const existing = people.map((person) => ({
      id: person.id,
      number: person.number,
      names: [
        person.displayName,
        person.latinName ?? '',
        ...(Array.isArray(person.aliases) ? (person.aliases as string[]) : []),
      ],
      archiveIds: person.sources.map((source) => source.externalId),
      accountId: person.account?.accountId ?? null,
    }));
    const plan = planSiteImport(input, existing, new Set(accounts.map((account) => account.id)));
    const planHash = createHash('sha256').update(JSON.stringify(plan.actions)).digest('hex');
    const report: Record<string, unknown> = {
      generatedAt: new Date().toISOString(),
      mode: apply ? 'apply' : 'preview',
      planHash,
      counts: plan.counts,
      actions: plan.actions.map((action) =>
        action.kind === 'create'
          ? { ...action, birthDate: action.birthDate ? 'set' : null }
          : action,
      ),
      held: plan.held,
      ignored: plan.ignored,
    };
    if (apply) {
      if (argument('plan-hash') !== planHash)
        throw new Error(
          `Plan changed since the reviewed preview (now ${planHash}); build a new preview first`,
        );
      report.applied = await applySitePlan(db, plan, 'import:site-2026-12-12');
    }
    writeFileSync(out, JSON.stringify(report, null, 2));
    process.stdout.write(
      `${JSON.stringify({ mode: report.mode, planHash, counts: plan.counts, applied: report.applied ?? null }, null, 2)}\n`,
    );
  } finally {
    await db.$disconnect();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
