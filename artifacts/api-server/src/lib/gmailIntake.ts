import { guardedExternalFetch } from "./liveExternalSend";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { z } from "zod/v4";
import { DeskError } from "./communicationDeskPolicy";

export const GMAIL_SCOPE = "https://www.googleapis.com/auth/gmail.readonly";
export const GMAIL_CALLBACK = "/api/staff/gmail-intake/oauth/callback";
const GOOGLE_API = "https://gmail.googleapis.com/gmail/v1/users/me";
const safeId = z.string().regex(/^[\w-]{1,200}$/);
const historyId = z.string().regex(/^\d{1,40}$/);
const emailAddress = z.email().max(254).transform(value => value.toLowerCase());
const oauthToken = z.object({ access_token: z.string().min(1).max(4096), token_type: z.string(),
  scope: z.string(), expires_in: z.number().int().positive().max(7200) });
const profileSchema = z.object({ emailAddress, historyId });
const labelsSchema = z.object({ labels: z.array(z.object({ id: safeId, name: z.string().min(1).max(225), type: z.string() })).optional() });
const addedSchema = z.object({
  historyId, nextPageToken: z.string().min(1).max(512).optional(),
  history: z.array(z.object({ messagesAdded: z.array(z.object({ message: z.object({ id: safeId }) })).optional() })).optional(),
});
const messageSchema = z.object({
  id: safeId, internalDate: z.string().regex(/^\d{1,15}$/), labelIds: z.array(safeId).optional(),
  payload: z.object({ headers: z.array(z.object({ name: z.string(), value: z.string() })).optional() }).optional(),
});
export const intakeRule = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("label"), value: safeId }),
  z.strictObject({ kind: z.literal("sender"), value: emailAddress }),
]);
export type IntakeRule = z.infer<typeof intakeRule>;
export type IntakeMessage = { id: string; sender: string; subject: string; receivedAt: string };
export type GmailSession = {
  token: string; expiresAt: number; mailboxKey: string; email: string;
  labels: { id: string; name: string }[];
  tracking?: { rule: IntakeRule; since: number; cursor: string; page?: string };
  lastSync?: number;
  lastCheck?: { at: string; status: "succeeded" | "failed" };
};
type Config = { id: string; secret: string; redirect: string; origin: string };

export function gmailConfig(env: NodeJS.ProcessEnv): Config | undefined {
  try {
    const redirect = new URL(env.GMAIL_INTAKE_REDIRECT_URI ?? "");
    const id = env.GMAIL_INTAKE_CLIENT_ID?.trim(), secret = env.GMAIL_INTAKE_CLIENT_SECRET?.trim();
    if (!id || !secret || redirect.protocol !== "https:" || !redirect.hostname.endsWith(".replit.dev") ||
      redirect.host !== env.REPLIT_DEV_DOMAIN || redirect.pathname !== GMAIL_CALLBACK ||
      redirect.username || redirect.password || redirect.search || redirect.hash) return;
    return { id, secret, redirect: redirect.href, origin: redirect.origin };
  } catch { return; }
}

const sha = (value: string) => createHash("sha256").update(value);
export function makeGmailConsent(config: Config) {
  const state = randomBytes(32).toString("base64url"), verifier = randomBytes(48).toString("base64url");
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.search = new URLSearchParams({ client_id: config.id, redirect_uri: config.redirect,
    response_type: "code", scope: GMAIL_SCOPE, include_granted_scopes: "false", access_type: "online",
    prompt: "consent select_account", state, code_challenge: sha(verifier).digest("base64url"), code_challenge_method: "S256" }).toString();
  return { state, verifier, url: url.href };
}
export function matchesGmailState(state: unknown, expected: string) {
  return typeof state === "string" && state.length === expected.length &&
    Buffer.byteLength(state) === Buffer.byteLength(expected) && timingSafeEqual(Buffer.from(state), Buffer.from(expected));
}

class GmailError extends DeskError {
  constructor(readonly upstreamStatus: number) {
    super(503, "Google doğrulaması veya okuma işlemi tamamlanamadı. Bağlantıyı kontrol edin.");
  }
}
async function call<T>(url: string, schema: z.ZodType<T>, init: RequestInit = {}, fetcher = fetch): Promise<T> {
  // Never follow a redirect carrying Google credentials to a different origin.
  const response = await guardedExternalFetch(fetcher, url, { ...init, redirect: "error", cache: "no-store", signal: AbortSignal.timeout(8_000) });
  if (!response.ok) throw new GmailError(response.status);
  const data = schema.safeParse(await response.json());
  if (!data.success) throw new DeskError(503, "Google yanıtı doğrulanamadı.");
  return data.data;
}
const googleGet = <T>(path: string, schema: z.ZodType<T>, token: string, fetcher?: typeof fetch) =>
  call(`${GOOGLE_API}${path}`, schema, { headers: { Authorization: `Bearer ${token}` } }, fetcher);

export async function exchangeGmailCode(config: Config, code: string, verifier: string, fetcher?: typeof fetch): Promise<GmailSession> {
  const token = await call("https://oauth2.googleapis.com/token", oauthToken, {
    method: "POST", body: new URLSearchParams({ client_id: config.id, client_secret: config.secret,
      redirect_uri: config.redirect, grant_type: "authorization_code", code, code_verifier: verifier }),
  }, fetcher);
  if (token.scope.trim() !== GMAIL_SCOPE || token.token_type.toLowerCase() !== "bearer") {
    throw new DeskError(403, "Yalnız Gmail salt okunur izni kabul edilir. Google onayını yeniden başlatın.");
  }
  const expiresAt = Date.now() + token.expires_in * 1000;
  const profile = await googleGet("/profile", profileSchema, token.access_token, fetcher);
  const { labels } = await googleGet("/labels", labelsSchema, token.access_token, fetcher);
  return { token: token.access_token, expiresAt, mailboxKey: sha(profile.emailAddress).digest("hex"),
    email: profile.emailAddress, labels: (labels ?? []).filter(label => label.type === "user").map(({id, name}) => ({id, name})) };
}

export async function beginGmailTracking(session: GmailSession, rule: IntakeRule, fetcher?: typeof fetch) {
  if (rule.kind === "label" && !session.labels.some(label => label.id === rule.value)) throw new DeskError(400, "Bu Gmail hesabından bir kullanıcı etiketi seçin.");
  const profile = await googleGet("/profile", profileSchema, session.token, fetcher);
  if (profile.emailAddress !== session.email) throw new DeskError(409, "Gmail hesabı değişti. Yeniden onay verin.");
  // Capture time after fetching cursor: a message arriving during setup is not imported.
  return { rule, since: Date.now(), cursor: profile.historyId };
}

function senderAddress(value: string) {
  // Reject ambiguous From fields instead of guessing. This is not a DKIM check.
  if (/[\r\n]/.test(value)) return;
  const bracketed = /^(?:[^<>,]*)<([^<>,]+)>$/.exec(value.trim());
  const parsed = emailAddress.safeParse((bracketed?.[1] ?? value).trim());
  return parsed.success ? parsed.data : undefined;
}

// Nonrecursive field selectors deliberately exclude every MIME part's data.
// The depth cap affects only the advisory inventory, not the intake gate.
const mimeFields = "partId,filename,mimeType,body(size,attachmentId)";
const mimePart: z.ZodType<MimePart> = z.lazy(() => z.object({
  partId: z.string().optional(), filename: z.string().optional(), mimeType: z.string().optional(),
  body: z.object({ size: z.number().int().nonnegative().optional(), attachmentId: z.string().optional() }).optional(),
  parts: z.array(mimePart).optional(),
}));
type MimePart = { partId?: string; filename?: string; mimeType?: string;
  body?: { size?: number; attachmentId?: string }; parts?: MimePart[] };
const previewSchema = z.object({
  id: safeId, snippet: z.string().optional(), internalDate: z.string().regex(/^\d{1,15}$/),
  labelIds: z.array(safeId).optional(),
  payload: mimePart.and(z.object({ headers: z.array(z.object({ name: z.string(), value: z.string() })).optional() })).optional(),
});
const plainBodySchema = z.object({ id: safeId, payload: z.object({
  mimeType: z.literal("text/plain"), filename: z.literal("").optional(),
  body: z.object({ size: z.number().int().min(0).max(32_768), data: z.string().regex(/^[A-Za-z0-9_-]*={0,2}$/).max(44_000).optional() }),
}) });

function isEligible(message: z.infer<typeof messageSchema>, tracking: NonNullable<GmailSession["tracking"]>) {
  const labels = message.labelIds ?? [];
  if (Number(message.internalDate) <= tracking.since ||
      labels.some(label => ["SENT", "DRAFT", "TRASH", "SPAM", "CHAT"].includes(label))) return;
  const from = (message.payload?.headers ?? []).filter(header => header.name.toLowerCase() === "from");
  const sender = from.length === 1 ? senderAddress(from[0].value) : undefined;
  if (!sender || (tracking.rule.kind === "label" ? !labels.includes(tracking.rule.value) : sender !== tracking.rule.value)) return;
  return sender;
}

export async function previewGmailMessage(session: GmailSession, id: string, fetcher?: typeof fetch) {
  const tracking = session.tracking;
  if (!tracking || !safeId.safeParse(id).success) throw new DeskError(409, "Etkin izleme kuralı gerekli.");
  const path = `/messages/${encodeURIComponent(id)}`;
  const query = new URLSearchParams({ format: "full",
    fields: `id,snippet,internalDate,labelIds,payload(${mimeFields},headers,parts(${mimeFields},parts(${mimeFields},parts(${mimeFields}))))` });
  const message = await googleGet(`${path}?${query}`, previewSchema, session.token, fetcher);
  if (message.id !== id || !isEligible(message, tracking)) throw new DeskError(404, "Bu ileti etkin izleme kuralına uymuyor.");
  const attachments: { partId: string; filename: string; mimeType: string; size?: number }[] = [];
  function collect(part: MimePart | undefined) {
    if (!part) return;
    if (part.filename || part.body?.attachmentId) attachments.push({
      partId: part.partId ?? "", filename: part.filename?.slice(0, 255) ?? "",
      mimeType: part.mimeType?.slice(0, 120) ?? "", size: part.body?.size,
    });
    part.parts?.forEach(collect);
  }
  collect(message.payload);
  let text = (message.snippet ?? "").slice(0, 1500), kind: "plain" | "snippet" = "snippet";
  const root = message.payload;
  // Only an identified, non-attachment, small root text/plain part may yield bytes.
  // Multipart, HTML and suspicious/unknown structures stay snippet-only.
  const headers = root?.headers ?? [];
  const mediaTypes = headers.filter(header => header.name.toLowerCase() === "content-type");
  if (root?.mimeType === "text/plain" && !root.filename && !root.parts?.length && !root.body?.attachmentId &&
      root.body?.size !== undefined && root.body.size <= 32_768 &&
      mediaTypes.every(header => /^text\/plain(?:\s*;\s*charset\s*=\s*"?utf-8"?\s*)?$/i.test(header.value.trim())) &&
      !headers.some(header => /^(content-disposition|content-id)$/i.test(header.name))) {
    const bodyQuery = new URLSearchParams({ format: "full", fields: "id,payload(mimeType,filename,body(size,data))" });
    const body = await googleGet(`${path}?${bodyQuery}`, plainBodySchema, session.token, fetcher);
    if (body.id !== id) throw new DeskError(503, "İleti kimliği doğrulanamadı.");
    const decoded = Buffer.from(body.payload.body.data ?? "", "base64url");
    if (decoded.byteLength > 32_768) throw new DeskError(503, "Güvenli önizleme sınırı aşıldı.");
    text = decoded.toString("utf8"); kind = "plain";
  }
  return { text, kind, attachments };
}

export async function collectGmailPage(session: GmailSession, fetcher?: typeof fetch) {
  const track = session.tracking;
  if (!track) throw new DeskError(409, "Önce bir etiket veya izinli gönderen seçin.");
  const params = new URLSearchParams({ startHistoryId: track.cursor, historyTypes: "messageAdded", maxResults: "10",
    fields: "history(messagesAdded(message(id)),id),historyId,nextPageToken" });
  if (track.page) params.set("pageToken", track.page);
  let page;
  try { page = await googleGet(`/history?${params}`, addedSchema, session.token, fetcher); }
  catch (error) {
    if (error instanceof GmailError && error.upstreamStatus === 404) {
      session.tracking = undefined;
      throw new DeskError(409, "Gmail izleme noktası artık geçerli değil. Geçmiş posta okunmadı; yeniden başlatın.");
    }
    throw error;
  }
  const ids = [...new Set((page.history ?? []).flatMap(row => (row.messagesAdded ?? []).map(event => event.message.id)))];
  if (ids.length > 40) throw new DeskError(503, "Bu Gmail sayfası güvenli işleme sınırını aşıyor; kayıt noktası ilerletilmedi.");
  const query = new URLSearchParams({ format: "metadata", fields: "id,internalDate,labelIds,payload(headers)" });
  query.append("metadataHeaders", "From"); query.append("metadataHeaders", "Subject");
  const rows: IntakeMessage[] = [];
  for (const id of ids) {
    let message;
    try { message = await googleGet(`/messages/${encodeURIComponent(id)}?${query}`, messageSchema, session.token, fetcher); }
    catch (error) { if (error instanceof GmailError && error.upstreamStatus === 404) continue; throw error; }
    if (message.id !== id) continue;
    const sender = isEligible(message, track);
    if (!sender) continue;
    const subject = (message.payload?.headers ?? []).find(h => h.name.toLowerCase() === "subject")?.value ?? "";
    rows.push({ id, sender, subject: subject.replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, " ").slice(0, 500), receivedAt: new Date(Number(message.internalDate)).toISOString() });
  }
  return { rows, tracking: page.nextPageToken ? { ...track, page: page.nextPageToken } :
    { rule: track.rule, since: track.since, cursor: page.historyId }, more: Boolean(page.nextPageToken) };
}
