import { exportAccount } from "@/server/account/export";
import { privateJson, withStudyUser } from "@/server/http/study-api";

export const runtime = "nodejs";

export async function GET(request: Request): Promise<Response> {
  return withStudyUser(request.headers, async userId => {
    const response = privateJson(await exportAccount(userId));
    response.headers.set("Content-Disposition", 'attachment; filename="guessword-meus-dados.json"');
    return response;
  });
}
