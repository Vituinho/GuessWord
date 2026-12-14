import { StudyStarter } from "@/features/study/study-starter";
import { requirePlatformUser } from "@/server/auth/platform-session";

export const metadata = { title: "Aprender · GuessWord" };

export default async function LearnPage({ searchParams }: { searchParams: Promise<{ fila?: string }> }) {
  await requirePlatformUser();
  const practiceReview = (await searchParams).fila === "revisao";
  return <><h1>{practiceReview ? "Sessão de revisão" : "Aprender"}</h1>
    <p>{practiceReview ? "Retome as palavras que já estão na fila de revisão." : "Pratique uma palavra do seu nível atual."}</p>
    <StudyStarter key={practiceReview ? "review" : "learn"} queue={practiceReview ? "due_reviews" : "current_level"} />
  </>;
}
