import { NextRequest } from "next/server";
import {
  hasOnlyKeys,
  privateJson,
  readJsonObject,
  withStudyUser,
} from "@/server/http/study-api";
import { createStudyChallenge } from "@/server/learning/service";
import type { ChallengeMode, StudyQueue } from "@/domain/learning/policy";

export const runtime = "nodejs";

const modes = new Set<ChallengeMode>(["typed_with_hints", "typed_without_hints"]);
const queues = new Set<StudyQueue>(["current_level", "due_reviews"]);

export async function POST(request: NextRequest): Promise<Response> {
  return withStudyUser(request.headers, async (userId) => {
    const body = await readJsonObject(request);
    if (!body || !hasOnlyKeys(body, ["mode", "queue"])) {
      return privateJson({ error: "invalid_request", message: "Informe apenas modalidade e fila de estudo." }, 400);
    }

    const mode = body.mode;
    const queue = body.queue ?? "current_level";
    if (typeof mode !== "string" || !modes.has(mode as ChallengeMode)) {
      return privateJson({ error: "invalid_mode", message: "Modalidade de estudo inválida." }, 400);
    }
    if (typeof queue !== "string" || !queues.has(queue as StudyQueue)) {
      return privateJson({ error: "invalid_queue", message: "Fila de estudo inválida." }, 400);
    }

    return createStudyChallenge(userId, mode as ChallengeMode, queue as StudyQueue);
  });
}
