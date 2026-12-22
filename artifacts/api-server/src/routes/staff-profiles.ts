import { Router, type IRouter } from "express";
import { constants } from "node:fs";
import { open } from "node:fs/promises";
import { resolve } from "node:path";
import { GetCioTaskBoardResponse } from "@workspace/api-zod";
import {
  db,
  pool,
  staffProfilesTable,
  staffUsersTable,
  type StaffProfile,
} from "@workspace/db";
import { and, asc, eq } from "drizzle-orm";
import { requireOperationsStaff, requireStaff, requireStaffWithDiagnostic, requireUser } from "../lib/staffAuth";
import { findLogisticsGrant } from "../lib/logisticsListingAuth";
import { founderClerkUserId, isExplicitReplitDevelopment } from "../lib/founderIdentity";
import { evaluateFounderUserId } from "../lib/founderAccess";
import { isDevelopmentDatabaseAccessLocked } from "../lib/developmentDataAccessPolicy";
import { corporateFollowUpRepository } from "../lib/corporateFollowUpRepository";
import { isFollowUpDatabase } from "../lib/corporateFollowUpPolicy";

const router: IRouter = Router();

function founderMatch(userId: string) {
  const result = evaluateFounderUserId(userId);
  return result.reason === "missing_env"
    ? "not_configured"
    : result.isFounder ? "match" : "mismatch";
}

router.get("/staff/access", async (req, res): Promise<void> => {
  const userId = requireUser(req, res);
  if (!userId) return;
  const founderAccess = evaluateFounderUserId(userId);
  if (founderAccess.isFounder) {
    res.json({ role: "founder", workspace: "/staff/yonetim-paneli" });
    return;
  }
  if (isDevelopmentDatabaseAccessLocked()) {
    res.status(503).json({
      error: "Development staff and company records are locked until the Development database target is confirmed.",
      diagnosticReason: founderAccess.reason === "missing_env"
        ? "founder_allowlist_unconfigured"
        : "development_database_access_locked",
    });
    return;
  }
  const grant = await findLogisticsGrant(userId);
  if (grant) {
    const [existingStaff] = await db.select().from(staffUsersTable)
      .where(and(eq(staffUsersTable.clerkUserId, userId), eq(staffUsersTable.active, 1))).limit(1);
    if (!existingStaff) {
      res.json({ role: "logistics_listings", workspace: "/staff/lojistik-ilanlari" });
      return;
    }
  }
  const authorization = await requireStaffWithDiagnostic(req, res, "staff_access_denied");
  if (!authorization) return;
  const workspaces = {
    admin: "/staff/calisma-alani",
    operations: "/staff/calisma-alani",
    finance: "/staff/calisma-alani",
    reviewer: "/staff/calisma-alani",
  } as const;
  res.json({
    role: authorization.staff.role,
    workspace: workspaces[authorization.staff.role],
  });
});

router.get("/staff/access/founder-check", (req, res): void => {
  res.set("Cache-Control", "no-store");
  if (!isExplicitReplitDevelopment()) {
    res.status(404).end();
    return;
  }
  const userId = requireUser(req, res);
  if (!userId) return;
  res.json({ status: founderMatch(userId) });
});

router.get("/staff/cio/task-board", async (req, res): Promise<void> => {
  res.set("Cache-Control", "private, no-store");
  if (!isExplicitReplitDevelopment()) {
    res.sendStatus(404);
    return;
  }
  const userId = requireUser(req, res);
  if (!userId) return;
  if (founderMatch(userId) !== "match") {
    res.status(403).json({ error: "Kurucu erişimi gerekiyor." });
    return;
  }
  // The managed API workflow starts in artifacts/api-server. Never accept a client path.
  const source = "TASK_BOARD.md";
  try {
    const file = await open(resolve(process.cwd(), "../..", source), constants.O_RDONLY | constants.O_NOFOLLOW);
    let markdown: string;
    try {
      const maxBytes = 262_144;
      const stat = await file.stat();
      if (!stat.isFile() || stat.size === 0 || stat.size > maxBytes) throw new Error();
      const buffer = Buffer.alloc(stat.size + 1);
      let offset = 0;
      while (offset < buffer.length) {
        const { bytesRead } = await file.read(buffer, offset, buffer.length - offset, offset);
        if (!bytesRead) break;
        offset += bytesRead;
      }
      if (offset !== stat.size) throw new Error();
      markdown = buffer.subarray(0, offset).toString("utf8");
    } finally {
      await file.close();
    }
    let internalReview: {
      source: "founder_follow_up_versions"; queueState: "NOT_CONNECTED";
      status: "UNVERIFIED" | "READ_ONLY"; openRecords?: number; missingOriginal?: number;
    } = { source: "founder_follow_up_versions", queueState: "NOT_CONNECTED", status: "UNVERIFIED" };
    if (isFollowUpDatabase(pool.options.connectionString)) {
      try {
        const overview = await corporateFollowUpRepository.internalReviewOverview(userId);
        if (overview) internalReview = { ...internalReview, ...overview, status: "READ_ONLY" };
      } catch { /* The Markdown source remains available when the database is not. */ }
    }
    res.json(GetCioTaskBoardResponse.parse({ source, markdown, internalReview }));
  } catch {
    if (!res.headersSent) res.status(503).json({ error: "Proje görev kaydı okunamadı." });
  }
});

function serializeProfile(profile: StaffProfile) {
  return {
    id: profile.id,
    internalId: profile.internalId,
    fullName: profile.fullName,
    contactEmail: profile.contactEmail,
    proposedRole: profile.proposedRole,
    profileStatus: profile.profileStatus,
    languages: profile.languages,
    educationSummary: profile.educationSummary,
    businessSummary: profile.businessSummary,
    additionalResponsibility: profile.additionalResponsibility,
    approvalRequired: profile.approvalRequired,
    supportRequested: profile.supportRequested,
    supportNote: profile.supportNote,
    publicVisibility: profile.publicVisibility,
    verificationNote: profile.verificationNote,
    createdAt: profile.createdAt.toISOString(),
    updatedAt: profile.updatedAt.toISOString(),
  };
}

router.get("/staff/profiles", async (req, res): Promise<void> => {
  if (!(await requireStaff(req, res))) return;

  const profiles = await db
    .select()
    .from(staffProfilesTable)
    .orderBy(asc(staffProfilesTable.createdAt));

  res.json(profiles.map(serializeProfile));
});

router.get("/staff/operations-desk", async (req, res): Promise<void> => {
  const authorization = await requireOperationsStaff(req, res);
  if (!authorization) return;

  res.json({
    deskCode: "MMT-OPS-DESK-001",
    deskTitle: "Genel Operasyon ve Koordinasyon Masası",
    assignedTo: "Abdurrahman Bey",
    role: authorization.staff.role,
    accountEmail: authorization.staff.email,
    responsibilities: [
      "Lojistik ve saha operasyonlarını günlük olarak takip etmek",
      "Ekiplerden durum, risk ve sonraki adım bilgilerini toplamak",
      "Açık iş dosyalarını ilgili sorumlulara yönlendirmek",
      "Kritik konuları proje sahibine zamanında bildirmek",
    ],
    boundaries: [
      "Finansal onay ve para transferi yetkisi yoktur",
      "Şirket adına sözleşme veya kesin ticari taahhüt veremez",
      "Teklif onayı yalnızca yönetici onayıyla tamamlanır",
    ],
  });
});

export default router;