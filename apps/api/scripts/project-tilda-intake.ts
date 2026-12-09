/**
 * One-off, additive projection of Tilda intake rows (tilda_webhook_submission)
 * into EXISTING passport users matched by email. Dry-run by default; pass
 * --apply to write. Never creates users or identity accounts, never
 * overwrites a non-empty profile field.
 *
 *   pnpm --filter @streetlifting/api exec tsx scripts/project-tilda-intake.ts [--apply]
 */
import { prisma } from '../src/lib/db.js';
import { projectTildaIntakeIntoUser } from '../src/lib/tilda-projection.js';

const apply = process.argv.includes('--apply');

async function main() {
  const emails = await prisma.tildaWebhookSubmission.findMany({
    where: { status: 'received', email: { not: null } },
    select: { email: true },
    distinct: ['email'],
  });

  let usersMatched = 0;
  let phonesFilled = 0;
  let rowsConsumed = 0;

  for (const { email } of emails) {
    if (!email) continue;
    const user = await prisma.user.findFirst({
      where: { email: { equals: email, mode: 'insensitive' } },
      select: { id: true, email: true, phone: true, displayName: true },
    });
    if (!user) continue;

    usersMatched += 1;
    const result = await projectTildaIntakeIntoUser(prisma, user, { apply });
    rowsConsumed += result.submissionsMatched;
    if (result.phoneApplied) {
      phonesFilled += 1;
      console.log(
        `${apply ? 'SET ' : 'WOULD SET '}phone for ${user.email} (${user.displayName}): ${result.phoneApplied}`,
      );
    } else {
      console.log(
        `no-op for ${user.email} (${user.displayName}): ${
          user.phone ? 'phone already set' : 'no phone in intake'
        }, ${result.submissionsMatched} intake row(s)`,
      );
    }
  }

  console.log('---');
  console.log(`mode:            ${apply ? 'APPLY' : 'DRY-RUN (pass --apply to write)'}`);
  console.log(`intake emails:   ${emails.length}`);
  console.log(`users matched:   ${usersMatched}`);
  console.log(`phones filled:   ${phonesFilled}`);
  console.log(`rows consumed:   ${rowsConsumed}${apply ? '' : ' (would be marked projected)'}`);
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
