import { and, desc, eq, inArray } from "drizzle-orm";
import { Router, type IRouter } from "express";
import {
  CreateTenantFleetAssetBody,
  CreateTenantFleetAssetParams,
  CreateTenantFleetAssetResponse,
  GetFleetTenantsResponse,
  GetTenantFleetAssetsParams,
  GetTenantFleetAssetsResponse,
  UpdateTenantFleetAssetBody,
  UpdateTenantFleetAssetParams,
  UpdateTenantFleetAssetResponse,
} from "@workspace/api-zod";
import {
  b2bBusinessProfilesTable,
  b2bCompanyMembersTable,
  b2bFleetAssetsTable,
  db,
} from "@workspace/db";
import { isFleetTenantWriter, requireFleetTenantAccess, resolveFleetTenantRole } from "../lib/fleetTenantAuth";
import { requireUser } from "../lib/staffAuth";

const router: IRouter = Router();
const PAGE_SIZE = 100;
const createFields = [
  "assetCode",
  "assetType",
  "registrationReference",
  "makeModel",
  "registeredCountry",
  "payloadCapacityKg",
  "volumeCapacityM3",
  "notes",
] as const;
const updateFields = [...createFields, "status", "expectedVersion"] as const;

function onlyAllowedKeys(value: unknown, allowed: readonly string[]) {
  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value) &&
    Object.keys(value).every((key) => allowed.includes(key))
  );
}

function asTenantIdParam(raw: string | string[] | undefined) {
  const value = Array.isArray(raw) ? raw[0] : raw;
  const tenantId = Number(value);
  return Number.isSafeInteger(tenantId) && tenantId > 0 ? tenantId : null;
}

function serializeAsset(asset: typeof b2bFleetAssetsTable.$inferSelect) {
  return {
    id: asset.id,
    tenantId: asset.tenantId,
    assetCode: asset.assetCode,
    assetType: asset.assetType,
    registrationReference: asset.registrationReference,
    makeModel: asset.makeModel,
    registeredCountry: asset.registeredCountry,
    payloadCapacityKg: asset.payloadCapacityKg,
    volumeCapacityM3: asset.volumeCapacityM3,
    status: asset.status,
    notes: asset.notes,
    version: asset.version,
    createdAt: asset.createdAt,
    updatedAt: asset.updatedAt,
  };
}

router.get("/b2b/fleet/tenants", async (req, res): Promise<void> => {
  const userId = requireUser(req, res);
  if (!userId) return;

  const memberships = await db
    .select({
      businessProfileId: b2bCompanyMembersTable.businessProfileId,
      clerkUserId: b2bCompanyMembersTable.clerkUserId,
      role: b2bCompanyMembersTable.role,
      status: b2bCompanyMembersTable.status,
      areas: b2bCompanyMembersTable.areas,
    })
    .from(b2bCompanyMembersTable)
    .where(
      and(
        eq(b2bCompanyMembersTable.clerkUserId, userId),
        eq(b2bCompanyMembersTable.status, "active"),
      ),
    )
    .limit(PAGE_SIZE);

  const profileIds = [...new Set(memberships.map((member) => member.businessProfileId))];
  if (profileIds.length === 0) {
    res.set("Cache-Control", "private, no-store");
    res.json(GetFleetTenantsResponse.parse({ items: [], truncated: false }));
    return;
  }

  const profiles = await db
    .select({
      id: b2bBusinessProfilesTable.id,
      publicName: b2bBusinessProfilesTable.publicName,
      country: b2bBusinessProfilesTable.country,
      city: b2bBusinessProfilesTable.city,
      status: b2bBusinessProfilesTable.status,
    })
    .from(b2bBusinessProfilesTable)
    .where(inArray(b2bBusinessProfilesTable.id, profileIds))
    .limit(PAGE_SIZE);

  const items = profiles.flatMap((profile) => {
    const role = resolveFleetTenantRole(
      userId,
      profile.id,
      profile,
      memberships.filter((member) => member.businessProfileId === profile.id),
    );
    return role
      ? [{
          tenantId: profile.id,
          businessName: profile.publicName,
          country: profile.country,
          city: profile.city,
          role,
        }]
      : [];
  }).sort((a, b) => a.businessName.localeCompare(b.businessName));

  res.set("Cache-Control", "private, no-store");
  res.json(
    GetFleetTenantsResponse.parse({
      items,
      truncated: memberships.length === PAGE_SIZE,
    }),
  );
});

router.get(
  "/b2b/business-profiles/:tenantId/fleet-assets",
  async (req, res): Promise<void> => {
    const tenantId = asTenantIdParam(req.params.tenantId);
    const params = GetTenantFleetAssetsParams.safeParse({ tenantId });
    if (!params.success) {
      res.status(400).json({ error: "İşletme kimliği geçersiz." });
      return;
    }

    const access = await requireFleetTenantAccess(req, res, params.data.tenantId);
    if (!access) return;

    const assets = await db
      .select()
      .from(b2bFleetAssetsTable)
      .where(eq(b2bFleetAssetsTable.tenantId, access.tenantId))
      .orderBy(desc(b2bFleetAssetsTable.createdAt))
      .limit(PAGE_SIZE);

    res.set("Cache-Control", "private, no-store");
    res.json(
      GetTenantFleetAssetsResponse.parse({
        items: assets
          .filter((asset) => asset.tenantId === access.tenantId)
          .map(serializeAsset),
        truncated: assets.length === PAGE_SIZE,
      }),
    );
  },
);

router.post(
  "/b2b/business-profiles/:tenantId/fleet-assets",
  async (req, res): Promise<void> => {
    const tenantId = asTenantIdParam(req.params.tenantId);
    const params = CreateTenantFleetAssetParams.safeParse({ tenantId });
    if (!params.success) {
      res.status(400).json({ error: "İşletme kimliği geçersiz." });
      return;
    }
    if (!onlyAllowedKeys(req.body, createFields)) {
      res.status(400).json({ error: "Filo kaydında desteklenmeyen alan var." });
      return;
    }

    const parsed = CreateTenantFleetAssetBody.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Filo bilgilerini kontrol edip yeniden deneyin." });
      return;
    }
    if (!parsed.data.assetCode.trim() || !parsed.data.assetType.trim()) {
      res.status(400).json({ error: "Araç kodu ve türü boş bırakılamaz." });
      return;
    }

    const access = await requireFleetTenantAccess(req, res, params.data.tenantId);
    if (!access) return;
    if (!isFleetTenantWriter(access.role)) {
      res.status(403).json({ error: "Filo kaydı oluşturma yetkiniz yok." });
      return;
    }

    try {
      const [asset] = await db
        .insert(b2bFleetAssetsTable)
        .values({
          tenantId: access.tenantId,
          assetCode: parsed.data.assetCode.trim().toUpperCase(),
          assetType: parsed.data.assetType.trim(),
          registrationReference: parsed.data.registrationReference?.trim() || null,
          makeModel: parsed.data.makeModel?.trim() || null,
          registeredCountry: parsed.data.registeredCountry?.trim().toUpperCase() || null,
          payloadCapacityKg: parsed.data.payloadCapacityKg ?? null,
          volumeCapacityM3: parsed.data.volumeCapacityM3 ?? null,
          notes: parsed.data.notes?.trim() || null,
          status: "active",
          version: 1,
          createdByClerkUserId: access.userId,
          updatedByClerkUserId: access.userId,
        })
        .returning();

      res.status(201).json(CreateTenantFleetAssetResponse.parse(serializeAsset(asset)));
    } catch (error) {
      const code = typeof error === "object" && error !== null && "code" in error
        ? String(error.code)
        : "";
      if (code === "23505") {
        res.status(409).json({ error: "Bu işletmede bu araç kodu zaten kayıtlı." });
        return;
      }
      req.log?.error(
        { errorType: error instanceof Error ? error.name : "unknown" },
        "Private fleet asset creation failed",
      );
      res.status(503).json({ error: "Filo kaydı şu anda oluşturulamadı." });
    }
  },
);

router.patch(
  "/b2b/business-profiles/:tenantId/fleet-assets/:assetId",
  async (req, res): Promise<void> => {
    const tenantId = asTenantIdParam(req.params.tenantId);
    const params = UpdateTenantFleetAssetParams.safeParse({
      tenantId,
      assetId: req.params.assetId,
    });
    if (!params.success) {
      res.status(400).json({ error: "İşletme veya araç kimliği geçersiz." });
      return;
    }
    if (!onlyAllowedKeys(req.body, updateFields)) {
      res.status(400).json({ error: "Filo güncellemesinde desteklenmeyen alan var." });
      return;
    }

    const parsed = UpdateTenantFleetAssetBody.safeParse(req.body);
    if (!parsed.success || Object.keys(parsed.data).every((key) => key === "expectedVersion")) {
      res.status(400).json({ error: "Filo güncellemesini kontrol edip yeniden deneyin." });
      return;
    }
    if (
      (parsed.data.assetCode !== undefined && !parsed.data.assetCode.trim()) ||
      (parsed.data.assetType !== undefined && !parsed.data.assetType.trim())
    ) {
      res.status(400).json({ error: "Araç kodu ve türü boş bırakılamaz." });
      return;
    }

    const access = await requireFleetTenantAccess(req, res, params.data.tenantId);
    if (!access) return;
    if (!isFleetTenantWriter(access.role)) {
      res.status(403).json({ error: "Filo kaydı güncelleme yetkiniz yok." });
      return;
    }

    const { expectedVersion, ...changes } = parsed.data;
    const [asset] = await db
      .update(b2bFleetAssetsTable)
      .set({
        ...(changes.assetCode !== undefined && {
          assetCode: changes.assetCode.trim().toUpperCase(),
        }),
        ...(changes.assetType !== undefined && { assetType: changes.assetType.trim() }),
        ...(changes.registrationReference !== undefined && {
          registrationReference: changes.registrationReference?.trim() || null,
        }),
        ...(changes.makeModel !== undefined && {
          makeModel: changes.makeModel?.trim() || null,
        }),
        ...(changes.registeredCountry !== undefined && {
          registeredCountry: changes.registeredCountry?.trim().toUpperCase() || null,
        }),
        ...(changes.payloadCapacityKg !== undefined && {
          payloadCapacityKg: changes.payloadCapacityKg,
        }),
        ...(changes.volumeCapacityM3 !== undefined && {
          volumeCapacityM3: changes.volumeCapacityM3,
        }),
        ...(changes.status !== undefined && { status: changes.status }),
        ...(changes.notes !== undefined && { notes: changes.notes?.trim() || null }),
        version: expectedVersion + 1,
        updatedByClerkUserId: access.userId,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(b2bFleetAssetsTable.id, params.data.assetId),
          eq(b2bFleetAssetsTable.tenantId, access.tenantId),
          eq(b2bFleetAssetsTable.version, expectedVersion),
        ),
      )
      .returning();

    if (!asset || asset.tenantId !== access.tenantId) {
      res.status(404).json({ error: "Filo kaydı bulunamadı veya sürümü değişti." });
      return;
    }

    res.set("Cache-Control", "private, no-store");
    res.json(UpdateTenantFleetAssetResponse.parse(serializeAsset(asset)));
  },
);

export default router;
