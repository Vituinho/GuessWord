import "server-only";
import { auth } from "@/server/auth";

export async function getAuthenticatedUser(requestHeaders: Headers) {
  const session = await auth.api.getSession({ headers: requestHeaders });
  return session?.user ?? null;
}
