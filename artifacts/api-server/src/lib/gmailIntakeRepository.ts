import { db } from "@workspace/db";
import { sql } from "drizzle-orm";
import { DeskError } from "./communicationDeskPolicy";
import type { IntakeMessage, IntakeRule } from "./gmailIntake";

type Audit = { actor: string; at: string; event: "received" | "case_linked" | "previewed"; previousCase?: string | null; caseId?: string | null; rule?: IntakeRule };
type Entry = { message_id: string; sender: string; subject: string; received_at: Date | string; case_id: string | null;
  status: "pending_manual"; audit: Audit[] };

export const gmailIntakeRepository = {
  async ready() {
    const result = await db.execute<{ ready: boolean }>(sql`select
      to_regclass('public.founder_gmail_intake') is not null and
      to_regclass('public.founder_follow_up_versions') is not null as ready`);
    return result.rows[0]?.ready === true;
  },
  async list(owner: string, mailbox: string) {
    const result = await db.execute<Entry>(sql`select message_id, sender, subject, received_at, case_id, status, audit
      from public.founder_gmail_intake where owner_id = ${owner} and mailbox_key = ${mailbox}
      order by received_at desc, message_id desc limit 100`);
    return result.rows.map(row => ({ id: row.message_id, sender: row.sender, subject: row.subject, status: row.status,
      receivedAt: new Date(row.received_at).toISOString(), caseId: row.case_id, audit: row.audit }));
  },
  async ingest(owner: string, mailbox: string, rule: IntakeRule, messages: IntakeMessage[]) {
    if (!messages.length) return 0;
    const audit: Audit[] = [{ actor: owner, at: new Date().toISOString(), event: "received", rule }];
    const values = messages.map(m => sql`(${owner}, ${mailbox}, ${m.id}, ${m.sender}, ${m.subject}, ${m.receivedAt}::timestamptz, ${JSON.stringify(audit)}::jsonb)`);
    const result = await db.execute(sql`insert into public.founder_gmail_intake
      (owner_id, mailbox_key, message_id, sender, subject, received_at, audit)
      values ${sql.join(values, sql`, `)} on conflict (owner_id, mailbox_key, message_id) do nothing returning message_id`);
    return result.rows.length;
  },
  async queuedAfter(owner: string, mailbox: string, messageId: string, since: number) {
    const result = await db.execute(sql`select 1 from public.founder_gmail_intake where owner_id = ${owner}
      and mailbox_key = ${mailbox} and message_id = ${messageId} and received_at > ${new Date(since).toISOString()}::timestamptz`);
    return result.rows.length === 1;
  },
  async auditPreview(owner: string, mailbox: string, messageId: string) {
    const audit: Audit[] = [{ actor: owner, at: new Date().toISOString(), event: "previewed" }];
    await db.execute(sql`update public.founder_gmail_intake set audit = audit || ${JSON.stringify(audit)}::jsonb
      where owner_id = ${owner} and mailbox_key = ${mailbox} and message_id = ${messageId}`);
  },
  async link(owner: string, mailbox: string, messageId: string, caseId: string | null) {
    await db.transaction(async tx => {
      const item = await tx.execute<{ case_id: string | null }>(sql`select case_id from public.founder_gmail_intake
        where owner_id = ${owner} and mailbox_key = ${mailbox} and message_id = ${messageId} for update`);
      const current = item.rows[0];
      if (!current) throw new DeskError(404, "Gmail kaydı bulunamadı.");
      if (current.case_id === caseId) return;
      if (caseId) {
        const related = await tx.execute(sql`select 1 from public.founder_follow_up_versions
          where owner_clerk_user_id = ${owner} and record_id = ${caseId}::uuid limit 1`);
        if (!related.rows.length) throw new DeskError(404, "Bu dosya kurucu hesabına ait değil veya bulunamadı.");
      }
      const audit: Audit[] = [{ actor: owner, at: new Date().toISOString(), event: "case_linked", previousCase: current.case_id, caseId }];
      await tx.execute(sql`update public.founder_gmail_intake set case_id = ${caseId}::uuid, audit = audit || ${JSON.stringify(audit)}::jsonb
        where owner_id = ${owner} and mailbox_key = ${mailbox} and message_id = ${messageId}`);
    });
  },
};
