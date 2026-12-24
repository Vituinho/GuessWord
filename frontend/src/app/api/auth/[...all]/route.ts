import { toNextJsHandler } from "better-auth/next-js";
import { auth } from "@/server/auth";

export const runtime = "nodejs";
// Leaves room for the recovery delivery that runs after the response.
export const maxDuration = 60;
export const { GET, POST } = toNextJsHandler(auth);
