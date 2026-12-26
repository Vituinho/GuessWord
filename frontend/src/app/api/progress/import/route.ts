import { MAX_IMPORT_BYTES } from "@/domain/learning/legacy";
import { hasOnlyKeys, privateJson, withStudyUser } from "@/server/http/study-api";
import { importLegacyProgress } from "@/server/learning/legacy-import";

export const runtime = "nodejs";

export async function POST(request: Request): Promise<Response> {
  return withStudyUser(request.headers, async userId => {
    if (Number(request.headers.get("content-length") ?? 0) > MAX_IMPORT_BYTES) return tooLarge();
    const text = await request.text();
    if (text.length > MAX_IMPORT_BYTES) return tooLarge();
    let body: unknown;
    try { body = JSON.parse(text); } catch { return invalid(); }
    if (!isObject(body) || !hasOnlyKeys(body, ["wordProgress", "apply"]) ||
        !isObject(body.wordProgress) || typeof body.apply !== "boolean") return invalid();
    return importLegacyProgress(userId, body.wordProgress, body.apply);
  });
}

const isObject = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === "object" && !Array.isArray(value);
const invalid = () => privateJson({ error: "invalid_request", message: "Os dados do progresso não puderam ser lidos." }, 400);
const tooLarge = () => privateJson({ error: "too_large", message: "O arquivo é grande demais para ser um progresso do GuessWord." }, 413);
