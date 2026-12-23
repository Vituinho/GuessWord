import { StudyStarter } from "@/features/study/study-starter";
import { requirePlatformUser } from "@/server/auth/platform-session";
import { getStudyAvailability } from "@/server/learning/service";

export const metadata = { title: "Aprender · GuessWord" };

export default async function LearnPage({ searchParams }: { searchParams: Promise<{ fila?: string }> }) {
  const user = await requirePlatformUser();
  const practiceReview = (await searchParams).fila === "revisao";
  const queue = practiceReview ? "due_reviews" : "current_level";
  const availability = await getStudyAvailability(user.id, queue);
  return <><h1>{practiceReview ? "Sessão de revisão" : "Aprender"}</h1>
    <p>{practiceReview ? "Retome as palavras que já estão na fila de revisão." : "Escolha as palavras que quer praticar nesta sessão."}</p>
    <StudyStarter key={queue} queue={queue} availability={availability} />
  </>;
}
