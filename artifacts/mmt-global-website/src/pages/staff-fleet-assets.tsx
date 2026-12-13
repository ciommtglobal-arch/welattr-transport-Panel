import { useEffect, useMemo, useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useAuth, UserButton } from "@clerk/react";
import { useQueryClient } from "@tanstack/react-query";
import { Link } from "wouter";
import { z } from "zod/v4";
import type { Control } from "react-hook-form";
import {
  getGetFleetTenantsQueryKey,
  getGetTenantFleetAssetsQueryKey,
  useCreateTenantFleetAsset,
  useGetFleetTenants,
  useGetTenantFleetAssets,
  useUpdateTenantFleetAsset,
  type FleetAsset,
  type FleetAssetInput,
  type FleetAssetStatus,
} from "@workspace/api-client-react";
import { ArrowLeft, Building2, Loader2, RefreshCw, ShieldCheck, Truck } from "lucide-react";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/lib/i18n";
import { getFleetCopy } from "@/lib/fleet-copy";
import { useForm } from "react-hook-form";

const fleetAssetFormSchema = z.object({
  assetCode: z.string().trim().min(2).max(32),
  assetType: z.string().trim().min(2).max(80),
  registrationReference: z.string().max(120),
  makeModel: z.string().max(120),
  registeredCountry: z.string().max(3),
  payloadCapacityKg: z.string().refine((value) => value === "" || (Number.isFinite(Number(value)) && Number(value) >= 0)),
  volumeCapacityM3: z.string().refine((value) => value === "" || (Number.isFinite(Number(value)) && Number(value) >= 0)),
  notes: z.string().max(2000),
});

type FleetAssetFormValues = z.infer<typeof fleetAssetFormSchema>;

const emptyForm: FleetAssetFormValues = {
  assetCode: "",
  assetType: "",
  registrationReference: "",
  makeModel: "",
  registeredCountry: "",
  payloadCapacityKg: "",
  volumeCapacityM3: "",
  notes: "",
};

function apiStatus(error: unknown) {
  if (typeof error === "object" && error !== null && "status" in error) {
    return Number(error.status);
  }
  return null;
}

function LoadingState({ text }: { text: string }) {
  return (
    <div className="flex min-h-56 items-center justify-center gap-3 text-sm text-foreground/60" role="status" data-testid="status-fleet-loading">
      <Loader2 className="h-4 w-4 animate-spin text-primary" aria-hidden="true" />
      {text}
    </div>
  );
}

export default function StaffFleetAssets() {
  const { isLoaded, isSignedIn, userId } = useAuth();
  const { locale, t } = useI18n();
  const copy = getFleetCopy(locale);
  const queryClient = useQueryClient();
  const [selectedTenantId, setSelectedTenantId] = useState<number | null>(null);
  const [notice, setNotice] = useState("");
  const [mutationError, setMutationError] = useState("");
  const tenants = useGetFleetTenants({
    query: {
      queryKey: [...getGetFleetTenantsQueryKey(), userId],
      enabled: isLoaded && Boolean(isSignedIn && userId),
      refetchOnMount: "always",
      retry: false,
    },
  });

  useEffect(() => {
    setSelectedTenantId(null);
    setNotice("");
    setMutationError("");
  }, [userId]);

  useEffect(() => {
    const available = tenants.data?.items ?? [];
    if (!available.some((tenant) => tenant.tenantId === selectedTenantId)) {
      setSelectedTenantId(available.length === 1 ? available[0].tenantId : null);
    }
  }, [selectedTenantId, tenants.data]);

  const assets = useGetTenantFleetAssets(selectedTenantId ?? 0, {
    query: {
      queryKey: [...getGetTenantFleetAssetsQueryKey(selectedTenantId ?? 0), userId],
      enabled: isLoaded && Boolean(isSignedIn && userId && selectedTenantId),
      refetchOnMount: "always",
      staleTime: 15_000,
      retry: false,
    },
  });

  const invalidateAssets = async () => {
    if (!selectedTenantId) return;
    await queryClient.invalidateQueries({
      queryKey: getGetTenantFleetAssetsQueryKey(selectedTenantId),
    });
  };

  const form = useForm<FleetAssetFormValues>({
    resolver: zodResolver(fleetAssetFormSchema),
    defaultValues: emptyForm,
  });

  const createAsset = useCreateTenantFleetAsset({
    mutation: {
      onSuccess: async () => {
        setMutationError("");
        setNotice(copy.saved);
        form.reset(emptyForm);
        await invalidateAssets();
      },
      onError: () => {
        setNotice("");
        setMutationError(copy.saveError);
      },
    },
  });

  const updateAsset = useUpdateTenantFleetAsset({
    mutation: {
      onSuccess: async () => {
        setMutationError("");
        setNotice(copy.saved);
        await invalidateAssets();
      },
      onError: () => {
        setNotice("");
        setMutationError(copy.saveError);
      },
    },
  });

  useEffect(() => {
    document.title = `${copy.title} | MMT Global`;
  }, [copy.title]);

  const tenantOptions = useMemo(() => tenants.data?.items ?? [], [tenants.data]);
  const chosenTenant = tenantOptions.find((tenant) => tenant.tenantId === selectedTenantId);
  const onCreate = (values: FleetAssetFormValues) => {
    if (!selectedTenantId) return;
    setNotice("");
    setMutationError("");
    const data: FleetAssetInput = {
      assetCode: values.assetCode.trim(),
      assetType: values.assetType.trim(),
      registrationReference: values.registrationReference.trim() || null,
      makeModel: values.makeModel.trim() || null,
      registeredCountry: values.registeredCountry.trim().toUpperCase() || null,
      payloadCapacityKg: values.payloadCapacityKg === "" ? null : Number(values.payloadCapacityKg),
      volumeCapacityM3: values.volumeCapacityM3 === "" ? null : Number(values.volumeCapacityM3),
      notes: values.notes.trim() || null,
    };
    createAsset.mutate({ tenantId: selectedTenantId, data });
  };

  const onStatusChange = (asset: FleetAsset, status: FleetAssetStatus) => {
    if (!selectedTenantId) return;
    setNotice("");
    setMutationError("");
    updateAsset.mutate({
      tenantId: selectedTenantId,
      assetId: asset.id,
      data: { expectedVersion: asset.version, status },
    });
  };

  return (
    <main className="min-h-[100dvh] bg-background text-foreground">
      <header className="sticky top-0 z-20 border-b border-border bg-background/90 backdrop-blur">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3 md:px-8">
          <div className="flex items-center gap-3">
            <Truck className="h-5 w-5 text-primary" aria-hidden="true" />
            <span className="text-sm font-bold tracking-[0.16em]">MMT <span className="font-normal text-foreground/50">GLOBAL</span></span>
          </div>
          <nav className="flex items-center gap-4">
            <Link href="/staff/yonetim-paneli" className="inline-flex items-center gap-1 text-xs text-foreground/60 hover:text-primary" data-testid="link-fleet-management">
              <ArrowLeft size={14} aria-hidden="true" />{copy.back}
            </Link>
            <UserButton />
          </nav>
        </div>
      </header>

      <div className="mx-auto max-w-7xl space-y-6 px-4 py-6 md:px-8 md:py-10">
        <section className="border border-border bg-card p-5 md:p-8" aria-labelledby="fleet-title">
          <p className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.18em] text-primary">
            <ShieldCheck size={14} aria-hidden="true" />{copy.tenantLabel}
          </p>
          <h1 id="fleet-title" className="mt-3 text-3xl font-semibold tracking-tight md:text-4xl">{copy.title}</h1>
          <p className="mt-3 max-w-3xl text-sm leading-6 text-foreground/65">{copy.description}</p>
          <p className="mt-2 text-xs text-foreground/50">{copy.roleNote}</p>
        </section>

        {!isLoaded ? <LoadingState text={t("loading")} /> : null}
        {isLoaded && !isSignedIn ? (
          <section className="border border-border bg-card p-6" data-testid="status-fleet-signed-out">
            <h2 className="text-lg font-semibold">{copy.signIn}</h2>
            <Link href="/sign-in" className="mt-4 inline-flex min-h-11 items-center bg-primary px-5 text-sm font-semibold text-primary-foreground" data-testid="link-fleet-sign-in">
              {t("sign_in")}
            </Link>
          </section>
        ) : null}

        {isLoaded && isSignedIn && tenants.isPending ? <LoadingState text={t("loading")} /> : null}
        {isLoaded && isSignedIn && tenants.isError ? (
          <section className="border border-destructive/50 bg-destructive/5 p-5" role="alert" data-testid="status-fleet-tenant-error">
            <p className="text-sm">{apiStatus(tenants.error) === 401 ? copy.signIn : copy.loadError}</p>
            <button type="button" onClick={() => void tenants.refetch()} className="mt-3 inline-flex min-h-10 items-center gap-2 border border-border px-4 text-sm" data-testid="button-fleet-tenants-retry">
              <RefreshCw size={14} aria-hidden="true" />{copy.retry}
            </button>
          </section>
        ) : null}

        {isLoaded && isSignedIn && tenants.isSuccess && tenantOptions.length === 0 ? (
          <section className="border border-border bg-card p-5 md:p-7" data-testid="status-fleet-no-tenant">
            <div className="flex items-start gap-3">
              <Building2 className="mt-1 h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
              <div>
                <h2 className="font-semibold">{copy.noTenant}</h2>
                <p className="mt-2 text-sm leading-6 text-foreground/60">{copy.roleNote}</p>
                <Link href="/b2b-agi/panel" className="mt-4 inline-flex min-h-11 items-center border border-primary/50 px-4 text-sm font-semibold hover:bg-primary/10" data-testid="link-fleet-company-panel">
                  {copy.companyPanel}
                </Link>
              </div>
            </div>
          </section>
        ) : null}

        {isLoaded && isSignedIn && tenantOptions.length > 0 ? (
          <section className="space-y-5" aria-label={copy.title}>
            <label className="block max-w-xl text-sm font-medium">
              <span className="mb-2 block">{copy.tenantLabel}</span>
              <select
                className="min-h-12 w-full border border-border bg-card px-3 text-sm"
                value={selectedTenantId ?? ""}
                onChange={(event) => {
                  const value = Number(event.target.value);
                  setSelectedTenantId(Number.isSafeInteger(value) && value > 0 ? value : null);
                  setNotice("");
                  setMutationError("");
                }}
                data-testid="select-fleet-tenant"
              >
                <option value="">{copy.tenantPlaceholder}</option>
                {tenantOptions.map((tenant) => (
                  <option key={tenant.tenantId} value={tenant.tenantId}>{tenant.businessName}</option>
                ))}
              </select>
            </label>

            {chosenTenant ? (
              <section className="border border-border bg-card p-4 md:p-6" data-testid={`fleet-tenant-${chosenTenant.tenantId}`}>
                <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-end">
                  <div>
                    <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-primary">{chosenTenant.country}{chosenTenant.city ? ` · ${chosenTenant.city}` : ""}</p>
                    <h2 className="mt-1 text-xl font-semibold" dir="auto">{chosenTenant.businessName}</h2>
                  </div>
                  <span className="text-xs text-foreground/50">{chosenTenant.role}</span>
                </div>
                <p className="mt-4 border-l-2 border-primary/60 bg-primary/5 px-3 py-2 text-xs leading-5 text-foreground/70">{copy.privateNote}</p>
              </section>
            ) : null}

            {selectedTenantId && assets.isPending ? <LoadingState text={t("loading")} /> : null}
            {selectedTenantId && assets.isError ? (
              <section className="border border-destructive/50 bg-destructive/5 p-5" role="alert" data-testid="status-fleet-assets-error">
                <p className="text-sm">{copy.loadError}</p>
                <button type="button" onClick={() => void assets.refetch()} className="mt-3 inline-flex min-h-10 items-center gap-2 border border-border px-4 text-sm" data-testid="button-fleet-assets-retry">
                  <RefreshCw size={14} aria-hidden="true" />{copy.retry}
                </button>
              </section>
            ) : null}

            {selectedTenantId && assets.isSuccess ? (
              <>
                <section className="space-y-3" aria-labelledby="fleet-assets-title">
                  <h2 id="fleet-assets-title" className="text-xl font-semibold">{copy.title}</h2>
                  {assets.data.items.length === 0 ? (
                    <p className="border border-dashed border-border p-5 text-sm text-foreground/60" data-testid="status-fleet-empty">{copy.empty}</p>
                  ) : (
                    <div className="grid gap-3 md:grid-cols-2">
                      {assets.data.items.map((asset) => (
                        <FleetAssetCard
                          key={asset.id}
                          asset={asset}
                          copy={copy}
                          pending={updateAsset.isPending}
                          onStatusChange={(status) => onStatusChange(asset, status)}
                        />
                      ))}
                    </div>
                  )}
                </section>
                <section className="border border-border bg-card p-4 md:p-6" aria-labelledby="fleet-create-title">
                  <h2 id="fleet-create-title" className="text-xl font-semibold">{copy.create}</h2>
                  <p className="mt-1 text-xs text-foreground/55">{copy.privateNote}</p>
                  <Form {...form}>
                    <form className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3" onSubmit={form.handleSubmit(onCreate)}>
                      <FleetTextField control={form.control} name="assetCode" label={copy.code} testId="input-fleet-code" required />
                      <FleetTextField control={form.control} name="assetType" label={copy.type} testId="input-fleet-type" required />
                      <FleetTextField control={form.control} name="registrationReference" label={copy.registration} testId="input-fleet-registration" />
                      <FleetTextField control={form.control} name="makeModel" label={copy.model} testId="input-fleet-model" />
                      <FleetTextField control={form.control} name="registeredCountry" label={copy.country} testId="input-fleet-country" />
                      <FleetTextField control={form.control} name="payloadCapacityKg" label={copy.payload} testId="input-fleet-payload" inputMode="decimal" />
                      <FleetTextField control={form.control} name="volumeCapacityM3" label={copy.volume} testId="input-fleet-volume" inputMode="decimal" />
                      <FleetTextField control={form.control} name="notes" label={copy.notes} testId="input-fleet-notes" />
                      <div className="flex flex-col justify-end gap-2 sm:col-span-2 lg:col-span-3">
                        {notice ? <p className="text-sm text-emerald-500" role="status" data-testid="status-fleet-saved">{notice}</p> : null}
                        {mutationError ? <p className="text-sm text-destructive" role="alert" data-testid="status-fleet-save-error">{mutationError}</p> : null}
                        <Button type="submit" disabled={!selectedTenantId || createAsset.isPending} className="min-h-11 w-full sm:w-auto" data-testid="button-fleet-create">
                          {createAsset.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" /> : null}
                          {copy.create}
                        </Button>
                      </div>
                    </form>
                  </Form>
                </section>
              </>
            ) : null}
          </section>
        ) : null}
      </div>
    </main>
  );
}

type FleetCopy = ReturnType<typeof getFleetCopy>;

function FleetAssetCard({
  asset,
  copy,
  pending,
  onStatusChange,
}: {
  asset: FleetAsset;
  copy: FleetCopy;
  pending: boolean;
  onStatusChange: (status: FleetAssetStatus) => void;
}) {
  const statusLabel = asset.status === "active"
    ? copy.statusActive
    : asset.status === "maintenance"
      ? copy.statusMaintenance
      : copy.statusInactive;
  const statusActions = [
    { status: "active", label: copy.setActive },
    { status: "maintenance", label: copy.setMaintenance },
    { status: "inactive", label: copy.setInactive },
  ] as const;

  return (
    <article className="border border-border bg-card p-4" data-testid={`card-fleet-asset-${asset.id}`}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-primary" dir="auto">{asset.assetCode}</p>
          <h3 className="mt-1 text-lg font-semibold" dir="auto">{asset.assetType}</h3>
          {asset.makeModel ? <p className="mt-1 text-sm text-foreground/60" dir="auto">{asset.makeModel}</p> : null}
        </div>
        <span className="shrink-0 border border-border px-2 py-1 text-xs" data-testid={`status-fleet-asset-${asset.id}`}>{statusLabel}</span>
      </div>
      <dl className="mt-4 grid grid-cols-2 gap-x-3 gap-y-2 text-xs">
        {asset.registrationReference ? <div><dt className="text-foreground/45">{copy.registration}</dt><dd className="mt-0.5 font-medium" dir="auto">{asset.registrationReference}</dd></div> : null}
        {asset.registeredCountry ? <div><dt className="text-foreground/45">{copy.country}</dt><dd className="mt-0.5 font-medium">{asset.registeredCountry}</dd></div> : null}
        {asset.payloadCapacityKg !== null ? <div><dt className="text-foreground/45">{copy.payload}</dt><dd className="mt-0.5 font-medium">{asset.payloadCapacityKg.toLocaleString()}</dd></div> : null}
        {asset.volumeCapacityM3 !== null ? <div><dt className="text-foreground/45">{copy.volume}</dt><dd className="mt-0.5 font-medium">{asset.volumeCapacityM3.toLocaleString()}</dd></div> : null}
      </dl>
      {asset.notes ? <p className="mt-3 border-t border-border pt-3 text-xs text-foreground/65" dir="auto">{asset.notes}</p> : null}
      <div className="mt-4 flex flex-wrap gap-2">
        {statusActions.map((action) => (
          <button
            key={action.status}
            type="button"
            className="min-h-10 border border-border px-3 text-xs font-semibold hover:border-primary disabled:opacity-50"
            disabled={pending}
            onClick={() => onStatusChange(action.status)}
            data-testid={`button-fleet-status-${asset.id}-${action.status}`}
          >
            {pending ? <Loader2 className="mr-2 inline h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : null}
            {action.label}
          </button>
        ))}
      </div>
    </article>
  );
}

function FleetTextField({
  control,
  name,
  label,
  testId,
  required = false,
  inputMode,
}: {
  control: Control<FleetAssetFormValues>;
  name: keyof FleetAssetFormValues;
  label: string;
  testId: string;
  required?: boolean;
  inputMode?: "decimal";
}) {
  return (
    <FormField
      control={control}
      name={name}
      render={({ field }) => (
        <FormItem>
          <FormLabel>{label}{required ? " *" : ""}</FormLabel>
          <FormControl>
            <input
              {...field}
              value={field.value ?? ""}
              required={required}
              inputMode={inputMode}
              type={inputMode === "decimal" ? "number" : "text"}
              min={inputMode === "decimal" ? 0 : undefined}
              step={inputMode === "decimal" ? "any" : undefined}
              className="min-h-11 w-full border border-border bg-background px-3 text-sm outline-none focus:border-primary"
              data-testid={testId}
            />
          </FormControl>
          <FormMessage />
        </FormItem>
      )}
    />
  );
}
