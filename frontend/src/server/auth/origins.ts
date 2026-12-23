/**
 * Origins that may call state-changing routes. A Vercel Preview is reachable by its branch
 * alias and by the deployment address, so both are accepted there. Production only trusts
 * the configured origin.
 */
export function trustedOrigins(env: Record<string, string | undefined> = process.env): string[] {
  const hosts = env.VERCEL_ENV === "preview" ? [env.VERCEL_URL, env.VERCEL_BRANCH_URL] : [];
  return [env.BETTER_AUTH_URL, ...hosts.map(host => host && `https://${host}`)]
    .flatMap(value => value ? [new URL(value).origin] : []);
}
