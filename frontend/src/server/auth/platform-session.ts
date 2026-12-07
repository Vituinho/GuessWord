import "server-only";
import { cache } from "react";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getAuthenticatedUser } from "./session";

export const platformUser = cache(async () => getAuthenticatedUser(await headers()));

export async function requirePlatformUser() {
  const user = await platformUser();
  if (!user) redirect("/login");
  return user;
}
