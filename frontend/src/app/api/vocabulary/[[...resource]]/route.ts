import { hasOnlyKeys, privateJson, readJsonObject, withStudyUser } from "@/server/http/study-api";
import { MAX_PAGE_SIZE, WORD_VIEWS, type WordView } from "@/domain/vocabulary/library";
import { getHistory, getProgress, getWord, listWords, setFavorite } from "@/server/vocabulary/library";
import { createList, editList, getList, getLists, removeList, setListItem } from "@/server/vocabulary/lists";

export const runtime = "nodejs";
type Context = { params: Promise<{ resource?: string[] }> };
const invalid = () => privateJson({ error: "invalid_request" }, 400);
const missing = () => privateJson({ error: "not_found" }, 404);
const uuid = (value: string) => /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value);
const positiveId = (value: string) => /^\d+$/.test(value) && Number(value) > 0 && Number(value) <= 2147483647;

export async function GET(request: Request, context: Context) {
  return withStudyUser(request.headers, async userId => {
    const { resource = [] } = await context.params;
    const [section, id, ...rest] = resource;
    if (rest.length) return missing();
    const qs = new URL(request.url).searchParams;
    const isCatalog = !section;
    const keys = isCatalog ? ["limit", "offset", "view", "search", "partOfSpeech"]
      : section === "history" ? ["limit", "offset", "order"]
        : section === "lists" ? ["limit", "offset"] : [];
    if ([...qs.keys()].some(key => !keys.includes(key) || qs.getAll(key).length !== 1)) return invalid();
    const limit = Number(qs.get("limit") ?? 20);
    const offset = Number(qs.get("offset") ?? 0);
    if (!Number.isInteger(limit) || limit < 1 || limit > MAX_PAGE_SIZE ||
        !Number.isInteger(offset) || offset < 0 || offset > 2147483647 - MAX_PAGE_SIZE) return invalid();
    const page = { limit, offset };

    if (isCatalog) {
      const view = qs.get("view") ?? "current";
      const search = qs.get("search")?.trim();
      const partOfSpeech = qs.get("partOfSpeech")?.trim();
      if (!WORD_VIEWS.includes(view as WordView) || (search?.length ?? 0) > 100 || (partOfSpeech?.length ?? 0) > 80) return invalid();
      return listWords(userId, { ...page, view: view as WordView, search, partOfSpeech });
    }
    if (section === "words" && id) {
      if (!positiveId(id)) return invalid();
      return await getWord(userId, Number(id)) ?? missing();
    }
    if (section === "progress" && !id) return getProgress(userId);
    if (section === "history" && !id) {
      const order = qs.get("order") ?? "desc";
      return order === "asc" || order === "desc" ? getHistory(userId, page, order) : invalid();
    }
    if (section === "lists") {
      if (!id) return getLists(userId, page);
      if (!uuid(id)) return invalid();
      return await getList(userId, id, page) ?? missing();
    }
    return missing();
  });
}

async function mutate(request: Request, context: Context) {
  return withStudyUser(request.headers, async userId => {
    const origin = request.headers.get("origin");
    const appUrl = process.env.BETTER_AUTH_URL;
    if (origin && (!appUrl || origin !== new URL(appUrl).origin)) {
      return privateJson({ error: "forbidden_origin" }, 403);
    }
    const { resource = [] } = await context.params;
    const [section, id, item, ...rest] = resource;
    if (rest.length) return missing();
    const { method } = request;
    const present = method === "PUT";
    if (section === "favorites" && id && !item && (present || method === "DELETE")) {
      if (!positiveId(id)) return invalid();
      return await setFavorite(userId, Number(id), present) ?? missing();
    }
    if (section !== "lists" || (id && !uuid(id))) return missing();
    if (id && item && (present || method === "DELETE")) {
      if (!positiveId(item)) return invalid();
      return await setListItem(userId, id, Number(item), present) ?? missing();
    }
    if (id && !item && method === "DELETE") return await removeList(userId, id) ?? missing();
    if (item || (id ? method !== "PATCH" : method !== "POST")) return missing();
    if (request.headers.get("content-type")?.split(";")[0].trim() !== "application/json") return invalid();
    const body = await readJsonObject(request);
    if (!body || !hasOnlyKeys(body, id ? ["name", "description"] : ["name", "description", "wordId"]) || typeof body.name !== "string" ||
        (body.description != null && typeof body.description !== "string")) return invalid();
    const name = body.name.trim();
    const description = body.description?.trim() || null;
    if (!name || name.length > 80 || (description?.length ?? 0) > 500) return invalid();
    const fields = { name, description };
    if (id) return await editList(userId, id, fields) ?? missing();
    if (body.wordId !== undefined && (typeof body.wordId !== "number" || !positiveId(String(body.wordId)))) return invalid();
    const list = await createList(userId, fields, body.wordId);
    return list ? privateJson(list, 201) : missing();
  });
}

export const POST = mutate;
export const PATCH = mutate;
export const PUT = mutate;
export const DELETE = mutate;
