import { NextRequest } from "next/server";
import { z } from "zod";
import {
  hasOnlyKeys,
  privateJson,
  readJsonObject,
  withStudyUser,
} from "@/server/http/study-api";
import { createStudyChallenge } from "@/server/learning/service";
import { STUDY_SESSION_SIZES, STUDY_SOURCES, type ChallengeMode, type StudyQueue } from "@/domain/learning/policy";

export const runtime = "nodejs";

const modes = new Set<ChallengeMode>(["typed_with_hints", "typed_without_hints"]);
const queues = new Set<StudyQueue>(["current_level", "due_reviews"]);
const batchSchema = z.object({
  batchId: z.uuid(),
  position: z.number().int().min(1).max(50),
  size: z.literal(STUDY_SESSION_SIZES),
  source: z.enum(STUDY_SOURCES),
});

export async function POST(request: NextRequest): Promise<Response> {
  return withStudyUser(request.headers, async (userId) => {
    const body = await readJsonObject(request);
    if (!body || !hasOnlyKeys(body, ["mode", "queue", "batchId", "position", "size", "source"])) {
      return privateJson({ error: "invalid_request", message: "Dados da sessão de estudo inválidos." }, 400);
    }

    const mode = body.mode;
    const queue = body.queue ?? "current_level";
    if (typeof mode !== "string" || !modes.has(mode as ChallengeMode)) {
      return privateJson({ error: "invalid_mode", message: "Modalidade de estudo inválida." }, 400);
    }
    if (typeof queue !== "string" || !queues.has(queue as StudyQueue)) {
      return privateJson({ error: "invalid_queue", message: "Fila de estudo inválida." }, 400);
    }

    if (["batchId", "position", "size", "source"].some(key => key in body)) {
      const batch = batchSchema.safeParse(body);
      if (!batch.success || batch.data.position > batch.data.size ||
          (queue === "due_reviews" && batch.data.source !== "current_level")) {
        return privateJson({ error: "invalid_batch", message: "Fonte, tamanho ou posição da sessão inválidos." }, 400);
      }
      const { batchId, ...selection } = batch.data;
      return createStudyChallenge(userId, mode as ChallengeMode, queue as StudyQueue, { id: batchId, ...selection });
    }
    return createStudyChallenge(userId, mode as ChallengeMode, queue as StudyQueue);
  });
}
