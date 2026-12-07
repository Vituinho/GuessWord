"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Badge, Button, Field, Notice } from "@/components/ui/primitives";
import type { ChallengeMode, PublicChallenge, StudyQueue } from "@/domain/learning/policy";
import type { AttemptFeedback } from "@/server/learning/service";

const endpoint = "/api/study/challenges";

async function post<T>(path: string, body?: object): Promise<T> {
  const response = await fetch(path, {
    method: "POST",
    ...(body ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {}),
  });
  const data = await response.json();
  if (!response.ok) throw new Error(typeof data.message === "string" ? data.message : "Não foi possível concluir a ação.");
  return data as T;
}

export function StudyStarter({ queue }: { queue: StudyQueue }) {
  const router = useRouter();
  const [challenge, setChallenge] = useState<PublicChallenge | null>(null);
  const [feedback, setFeedback] = useState<AttemptFeedback | null>(null);
  const [hint, setHint] = useState<{ position: number; letter: string } | null>(null);
  const [hintUsed, setHintUsed] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!challenge || feedback) return;
    const timer = window.setInterval(() => setSeconds(Math.max(0, Math.ceil((Date.parse(challenge.expiresAt) - Date.now()) / 1000))), 250);
    return () => window.clearInterval(timer);
  }, [challenge, feedback]);

  async function run(operation: () => Promise<void>) {
    if (pending) return;
    setPending(true); setError("");
    try { await operation(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Tente novamente."); }
    finally { setPending(false); }
  }

  return <section className="gw-panel gw-study" aria-busy={pending}>
    {!challenge && <>
      <h2>Escolha como praticar</h2>
      {([["typed_with_hints", "Digitação com dicas"], ["typed_without_hints", "Digitação sem dicas"]] as const).map(([mode, label]) =>
        <Button key={mode} variant={mode === "typed_with_hints" ? "primary" : "secondary"} disabled={pending} onClick={() => void run(async () => {
          const next = await post<PublicChallenge>(endpoint, { mode: mode satisfies ChallengeMode, queue });
          setSeconds(Math.max(0, Math.ceil((Date.parse(next.expiresAt) - Date.now()) / 1000)));
          setChallenge(next);
        })}>{label}</Button>)}
    </>}
    {challenge && !feedback && <>
      <div className="gw-panel-heading"><h2>Digite a palavra</h2><Badge>{seconds} s</Badge></div>
      {challenge.prompt && <>
        <p>{challenge.prompt.definitionPt ?? "Definição em português indisponível."}</p>
        <p lang="en">{Array.from({ length: challenge.prompt.wordLength }, (_, i) => (challenge.prompt?.revealedLetters.find(letter => letter.position === i)?.letter ?? (hint?.position === i ? hint.letter : "_"))).join(" ")}</p>
        <Button variant="secondary" disabled={pending || hintUsed || seconds === 0 || seconds > challenge.timerSeconds / 2} onClick={() => void run(async () => {
          const result = await post<{ hint: typeof hint }>(`${endpoint}/${challenge.challengeId}/hint`);
          setHint(result.hint); setHintUsed(true);
        })}>Revelar próxima letra</Button>
      </>}
      {!seconds && <Notice tone="error">Tempo esgotado. Envie para ver o resultado.</Notice>}
      <form className="gw-form" onSubmit={(event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        const answer = String(new FormData(event.currentTarget).get("answer") ?? "");
        void run(async () => { setFeedback(await post<AttemptFeedback>(`${endpoint}/${challenge.challengeId}/submit`, { answer })); router.refresh(); });
      }}><Field id="answer" name="answer" label="Sua resposta" lang="en" autoComplete="off" spellCheck={false} maxLength={120} /><Button disabled={pending}>Enviar resposta</Button></form>
    </>}
    {feedback && <>
      <Notice tone={feedback.correct ? "success" : "error"}>{feedback.correct ? "Resposta correta." : feedback.timedOut ? "Tempo esgotado." : "Resposta incorreta."}</Notice>
      <h2 lang="en">{feedback.word.word}</h2>
      <p>{feedback.word.definitionPt ?? feedback.word.definition}</p><p lang="en">{feedback.word.example}</p>
      <Button variant="secondary" onClick={() => { setChallenge(null); setFeedback(null); setHint(null); setHintUsed(false); }}>Praticar outra palavra</Button>
    </>}
    {error && <Notice tone="error">{error}</Notice>}
  </section>;
}
