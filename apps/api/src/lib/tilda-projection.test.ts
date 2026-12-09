import { describe, expect, it, vi } from 'vitest';
import { projectTildaIntakeIntoUser } from './tilda-projection.js';

function makeDb(rows: Array<{ id: string; formId: string | null; phone: string | null }>) {
  return {
    tildaWebhookSubmission: {
      findMany: vi.fn().mockResolvedValue(rows),
      updateMany: vi.fn().mockResolvedValue({ count: rows.length }),
    },
    user: {
      update: vi.fn().mockResolvedValue({}),
    },
  };
}

const user = { id: 'u1', email: 'Person@Example.com', phone: null };

describe('projectTildaIntakeIntoUser', () => {
  it('fills the phone from intake and marks rows projected', async () => {
    const db = makeDb([{ id: 's1', formId: 'form123', phone: ' +7 900 000-00-00 ' }]);
    const result = await projectTildaIntakeIntoUser(db, user);

    expect(db.tildaWebhookSubmission.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { email: 'person@example.com', status: 'received' } }),
    );
    expect(db.user.update).toHaveBeenCalledWith({
      where: { id: 'u1' },
      data: { phone: '+7 900 000-00-00' },
    });
    expect(db.tildaWebhookSubmission.updateMany).toHaveBeenCalledWith({
      where: { id: { in: ['s1'] } },
      data: { status: 'projected', processedAt: expect.any(Date) },
    });
    expect(result).toEqual({
      phoneApplied: '+7 900 000-00-00',
      submissionsMatched: 1,
      applied: true,
    });
  });

  it('prefers a live form phone over the members-csv backfill', async () => {
    const db = makeDb([
      { id: 'csv', formId: 'members-csv', phone: '+7 111' },
      { id: 'live', formId: 'form456', phone: '+7 222' },
    ]);
    const result = await projectTildaIntakeIntoUser(db, user);
    expect(result.phoneApplied).toBe('+7 222');
  });

  it('does not overwrite an existing phone but still consumes rows', async () => {
    const db = makeDb([{ id: 's1', formId: 'form123', phone: '+7 333' }]);
    const result = await projectTildaIntakeIntoUser(db, { ...user, phone: '+7 000' });
    expect(db.user.update).not.toHaveBeenCalled();
    expect(db.tildaWebhookSubmission.updateMany).toHaveBeenCalled();
    expect(result.phoneApplied).toBeNull();
    expect(result.submissionsMatched).toBe(1);
  });

  it('writes nothing in dry mode', async () => {
    const db = makeDb([{ id: 's1', formId: 'form123', phone: '+7 444' }]);
    const result = await projectTildaIntakeIntoUser(db, user, { apply: false });
    expect(db.user.update).not.toHaveBeenCalled();
    expect(db.tildaWebhookSubmission.updateMany).not.toHaveBeenCalled();
    expect(result).toEqual({ phoneApplied: '+7 444', submissionsMatched: 1, applied: false });
  });

  it('is a no-op when no intake rows match', async () => {
    const db = makeDb([]);
    const result = await projectTildaIntakeIntoUser(db, user);
    expect(db.user.update).not.toHaveBeenCalled();
    expect(db.tildaWebhookSubmission.updateMany).not.toHaveBeenCalled();
    expect(result.submissionsMatched).toBe(0);
  });
});
