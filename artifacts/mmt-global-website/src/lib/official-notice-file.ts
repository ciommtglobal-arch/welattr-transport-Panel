const maxBytes = 5 * 1024 * 1024;
type Suggestions = { reference?: string; title?: string; institution?: string; deliveredOn?: string; servedOn?: string; deadlineCandidateOn?: string };

export function noticeTextSuggestions(text: string): Suggestions {
  function field(label: string, width: number) {
    const matches = [...text.matchAll(new RegExp(`^[ \\t]*(?:${label})[ \\t]*:[ \\t]*([^\\r\\n]{1,${width}})[ \\t]*$`, "gimu"))];
    return matches.length === 1 ? matches[0]?.[1]?.trim() || undefined : undefined;
  }
  function date(s: string | undefined) {
    const m = s?.match(/^(\d{2})[./](\d{2})[./](\d{4})$/);
    const value = m ? `${m[3]}-${m[2]}-${m[1]}` : s;
    if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return;
    const parsed = new Date(`${value}T00:00:00Z`);
    return Number.isFinite(parsed.valueOf()) && parsed.toISOString().slice(0, 10) === value ? value : undefined;
  }
  return {
    reference: field("Barkod|Tebligat numarası|Tebligat no", 80),
    title: field("Konu", 120),
    institution: field("Gönderen|Gönderici kurum|Noter", 120),
    deliveredOn: date(field("Teslim tarihi", 10)),
    servedOn: date(field("Kanuni tebliğ tarihi", 10)),
    deadlineCandidateOn: date(field("Son işlem tarihi|Son başvuru tarihi|Son itiraz tarihi", 10)),
  };
}

/** The source bytes never leave the browser; only the fingerprint and confirmed fields are saved. */
export async function summarizeNoticeFile(file: File) {
  const extension = file.name.toLowerCase().split(".").pop();
  if (!file.size || file.size > maxBytes || !["pdf", "txt"].includes(extension ?? "")) {
    throw new Error("Cihazdan en fazla 5 MB boyutunda bir PDF veya UTF-8 TXT seçin.");
  }
  const bytes = await file.arrayBuffer();
  let suggestions: Suggestions = {};
  if (extension === "pdf") {
    if (new TextDecoder().decode(bytes.slice(0, 5)) !== "%PDF-") throw new Error("PDF biçimi doğrulanamadı.");
  } else {
    const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    if (text.includes("\0")) throw new Error("Belge düz metin olarak okunamadı.");
    suggestions = noticeTextSuggestions(text);
  }
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  const sha256 = Array.from(new Uint8Array(digest), value => value.toString(16).padStart(2, "0")).join("");
  return { name: file.name.slice(0, 150), sha256, suggestions };
}
