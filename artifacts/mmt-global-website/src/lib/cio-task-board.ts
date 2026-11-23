// TASK_BOARD.md is the source; this projection never writes or stores tasks.
export function projectCioTaskBoard(source: string, markdown: string) {
  const headings = [...markdown.matchAll(/^##\s+(TASK-\d+)\s+—\s+(.+)$/gm)];
  const tasks = headings.map((heading) => {
    const start = heading.index + heading[0].length;
    const section = markdown.slice(start).split(/^##\s+/m, 1)[0] ?? "";
    const fields = new Map(
      [...section.matchAll(/^-\s+\*\*([^*]+):\*\*\s+(.+)$/gm)]
        .map((row) => [row[1], row[2].trim()] as const),
    );
    const status = fields.get("Durum");
    const code = status?.split(/\s+—\s+/u, 1)[0]?.trim();
    const category = code === "DONE" || code === "COMPLETED" || code === "TAMAMLANDI"
      ? "done" as const
      : code === "OPEN" || code === "IN_PROGRESS" ? "open" as const : "waiting" as const;
    return {
      id: heading[1],
      title: heading[2].trim(),
      category,
      owner: fields.get("Sorumlu"),
      evidence: fields.get("Teslim kanıtı"),
      status,
      verification: fields.get("Doğrulama durumu"),
      risk: fields.get("Risk") ?? (code === "BLOCKED" ? status?.split(/\s+—\s+/u).slice(1).join(" — ") : undefined),
      next: fields.get("Sonraki adım"),
      approval: fields.get("CIO onay kapısı"),
      updated: fields.get("Güncelleme"),
    };
  });
  const historyStart = markdown.search(/^## Ortak proje geçmişi ve Replit devir kaydı\s*$/m);
  return {
    source,
    updatedAt: markdown.match(/^\*\*Güncelleme:\*\*\s+(\d{4}-\d{2}-\d{2})/m)?.[1],
    tasks,
    history: historyStart >= 0 ? markdown.slice(historyStart).trim() : undefined,
  };
}
