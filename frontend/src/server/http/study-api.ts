import "server-only";
import { trustedOrigins } from "@/server/auth/origins";
import { getAuthenticatedUser } from "@/server/auth/session";
import { StudyDomainError } from "@/server/learning/errors";

const privateHeaders = { "Cache-Control": "no-store" };

export function privateJson(data: unknown, status = 200): Response {
  return Response.json(data, { status, headers: privateHeaders });
}

export async function withStudyUser(
  headers: Headers,
  action: (userId: string) => Promise<unknown>,
): Promise<Response> {
  try {
    // Browsers name the calling site in every request that changes data.
    const origin = headers.get("origin");
    if (origin && !trustedOrigins().includes(origin)) return privateJson({ error: "forbidden_origin" }, 403);

    const user = await getAuthenticatedUser(headers);
    if (!user) {
      return privateJson({ error: "unauthorized", message: "É necessário entrar na conta." }, 401);
    }

    const result = await action(user.id);
    return result instanceof Response ? result : privateJson(result);
  } catch (error) {
    if (error instanceof StudyDomainError) {
      return privateJson({ error: error.code, message: error.message }, error.status);
    }

    console.error("Study request failed.", error instanceof Error ? error.name : "UnknownError");
    return privateJson({ error: "internal_error", message: "Não foi possível concluir a operação." }, 500);
  }
}

export async function readJsonObject(request: Request): Promise<Record<string, unknown> | null> {
  try {
    const value: unknown = await request.json();
    return value !== null && typeof value === "object" && !Array.isArray(value)
      ? value as Record<string, unknown>
      : null;
  } catch {
    return null;
  }
}

export function hasOnlyKeys(value: Record<string, unknown>, allowed: readonly string[]): boolean {
  return Object.keys(value).every((key) => allowed.includes(key));
}
