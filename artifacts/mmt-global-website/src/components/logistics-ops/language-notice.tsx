import { useI18n } from "@/lib/i18n";

export function LogisticsLanguageNotice() {
  const { locale, t } = useI18n();
  if (locale === "tr") return null;

  return (
    <p
      className="mb-4 border-s-2 border-primary bg-card px-3 py-2 text-xs leading-5 text-foreground/70"
      role="status"
      dir="auto"
      data-testid="notice-logistics-language"
    >
      {t("logistics_locale_notice")}
    </p>
  );
}
