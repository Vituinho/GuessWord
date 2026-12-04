import { revealSecondHint } from "@/server/learning/service";
import { privateJson, withStudyUser } from "@/server/http/study-api";

export const runtime = "nodejs";

type RouteContext = { params: Promise<{ challengeId: string }> };

export async function POST(request: Request, context: RouteContext): Promise<Response> {
  return withStudyUser(request.headers, async (userId) => {
    const { challengeId } = await context.params;
    if (!isUuid(challengeId)) {
      return privateJson({ error: "invalid_challenge_id", message: "Exercício inválido." }, 400);
    }
    return { hint: await revealSecondHint(userId, challengeId) };
  });
}

function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}
