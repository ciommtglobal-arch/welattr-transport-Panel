import { db } from "@workspace/db";
import { sql } from "drizzle-orm";
import { z } from "zod/v4";
import { DeskError } from "./communicationDeskPolicy";

export const reviewTarget = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("case"), id: z.uuid() }),
  z.strictObject({ kind: z.literal("gmail"), id: z.string().regex(/^[\w-]{1,200}$/), caseId: z.uuid() }),
  z.strictObject({ kind: z.literal("task"), id: z.number().int().positive().max(2147483647) }),
]);
const topics = { completeness: "Eksik adımları ve kontrol noktalarını değerlendir.",
  risk: "Genel süreç risklerini ve bunları azaltacak kontrolleri değerlendir.",
  sequencing: "Sonraki adımların sırasını ve genel bağımlılıkları değerlendir." } as const;
const categories = { gmail: "İzin verilen yeni e-posta için kurum içi değerlendirme",
  case: "Kurumsal veya resmî takip kaydı için süreç değerlendirmesi",
  task: "Kurum içi görev için süreç değerlendirmesi" } as const;
export const manualReviewAction = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("list"), target: reviewTarget }),
  z.strictObject({ action: z.literal("prepare"), target: reviewTarget, reviewId: z.uuid(), topic: z.enum(["completeness", "risk", "sequencing"]) }),
  z.strictObject({ action: z.literal("reply"), target: reviewTarget, reviewId: z.uuid(), response: z.string().trim().min(1).max(6000) }),
  z.strictObject({ action: z.literal("decide"), target: reviewTarget, reviewId: z.uuid(), decision: z.enum(["approved", "rejected", "revision_requested"]) }),
]);
type Target = z.infer<typeof reviewTarget>;
type Action = z.infer<typeof manualReviewAction>;
export function reviewPacket(kind: Target["kind"], topic: keyof typeof topics) {
  return `${categories[kind]}.\n${topics[topic]}\nYalnız genel bir kontrol listesi ver. Kimlik, belge, bağlantı veya hesap bilgisi isteme. Onay verme ve dış işlem önerme.`;
}

export const manualGeminiReviewRepository = {
  async run(owner: string, input: Action) {
    const target = input.target;
    return db.transaction(async tx => {
      let key: string;
      if (target.kind === "task") {
        // Match the task's company against the verified founder's ownership or
        // active membership, without calling a helper that can provision an owner.
        const record = await tx.execute(sql`
          select 1 from public.b2b_company_tasks t join public.b2b_business_profiles p on p.id=t.business_profile_id
          where t.id=${target.id} and (p.owner_clerk_user_id=${owner} or exists (
            select 1 from public.b2b_company_members m where m.business_profile_id=p.id and m.clerk_user_id=${owner} and m.status='active'
          )) and not exists (select 1 from public.b2b_company_members m where m.business_profile_id=p.id and m.clerk_user_id=${owner} and m.status<>'active')
        `);
        if (!record.rows.length) throw new DeskError(404, "Görev bu kurucuya açık değil.");
        key = `task:${target.id}`;
      } else {
        const caseId = (target.kind === "case" ? target.id : target.caseId).toLowerCase();
        const record = await tx.execute(sql`select 1 from public.founder_follow_up_versions
          where owner_clerk_user_id=${owner} and record_id=${caseId} and not ((event->'data') ? 'notice') limit 1`);
        if (!record.rows.length) throw new DeskError(404, "Takip dosyası bulunamadı.");
        key = `case:${caseId}`;
        if (target.kind === "gmail") {
          // No mailbox client or OAuth token: resolve only the stored intake row.
          const mail = await tx.execute<{ mailbox_key: string }>(sql`select mailbox_key from public.founder_gmail_intake
            where owner_id=${owner} and message_id=${target.id} and case_id=${caseId} limit 2`);
          if (mail.rows.length !== 1) throw new DeskError(404, "Bu dosyaya bağlı tekil Gmail kuyruk kaydı doğrulanamadı.");
          key += `:gmail:${mail.rows[0].mailbox_key}:${target.id}`;
        }
      }
      const scope = sql`owner_id=${owner} and ${target.kind === "case"
        ? sql`(target_key=${key} or starts_with(target_key, ${key + ":gmail:"}))`
        : sql`target_key=${key}`}`;
      if (input.action === "prepare") {
        // Keep a bounded per-record history. Lock before checking the cap.
        await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${JSON.stringify([owner,key])}, 0))`);
        const recent = await tx.execute<{ n: number }>(sql`select count(*)::int as n from public.founder_manual_gemini_reviews where ${scope}`);
        if (recent.rows[0].n >= 50) throw new DeskError(409, "Bu kayıt için inceleme sınırı doldu.");
        const saved = await tx.execute(sql`insert into public.founder_manual_gemini_reviews (owner_id, target_key, review_id, packet)
          values (${owner},${key},${input.reviewId},${reviewPacket(target.kind,input.topic)})
          on conflict (owner_id,review_id) do nothing returning review_id`);
        if (!saved.rows.length) {
          const same = await tx.execute(sql`select 1 from public.founder_manual_gemini_reviews where ${scope} and target_key=${key}
            and review_id=${input.reviewId} and packet=${reviewPacket(target.kind,input.topic)}`);
          if (!same.rows.length) throw new DeskError(409, "İnceleme isteği başka bir kayıtla kullanılmış.");
        }
      } else if (input.action === "reply" || input.action === "decide") {
        const changed = await tx.execute(input.action === "reply"
          ? sql`update public.founder_manual_gemini_reviews set response=${input.response}, responded_at=now()
              where ${scope} and review_id=${input.reviewId} and response is null returning review_id`
          : sql`update public.founder_manual_gemini_reviews set decision=${input.decision}, decided_at=now(), decided_by=${owner}
              where ${scope} and review_id=${input.reviewId} and response is not null and decision is null returning review_id`);
        if (!changed.rows.length) throw new DeskError(409, "İnceleme bulunamadı veya bu işlem artık yapılamaz.");
      }
      const result = await tx.execute(sql`select review_id::text as id, packet, created_at as "createdAt", response,
        responded_at as "respondedAt", decision, decided_at as "decidedAt",
        case when position(':gmail:' in target_key)>0 then 'gmail' when starts_with(target_key,'task:') then 'task' else 'case' end as source
        from public.founder_manual_gemini_reviews where ${scope} order by created_at desc, review_id desc limit 100`);
      return { reviews: result.rows };
    });
  },
};
