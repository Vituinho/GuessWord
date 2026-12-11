"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Badge, Button, Field, Notice } from "@/components/ui/primitives";
import type { ChallengeMode, PublicChallenge, StudyQueue } from "@/domain/learning/policy";
import type { AttemptFeedback } from "@/server/learning/service";
import { WordPronunciation } from "@/features/synthesized-pronunciation";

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
  const [seconds, setSeconds] = useState(0);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const answerField = useRef<HTMLInputElement>(null);
  const resultHeading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (feedback) resultHeading.current?.focus();
    else if (challenge) answerField.current?.focus();
  }, [challenge, feedback]);

  useEffect(() => {
    if (!challenge || feedback) return;
    const timer = window.setInterval(() => setSeconds(Math.max(0, Math.ceil((Date.parse(challenge.expiresAt) - Date.now()) / 1000))), 250);
    return () => window.clearInterval(timer);
  }, [challenge, feedback]);

  useEffect(() => {
    if (!challenge?.prompt || feedback) return;
    const challengeId = challenge.challengeId;
    const controller = new AbortController();
    const expires = Date.parse(challenge.expiresAt);
    let timeout: number;
    async function reveal() {
      if (Date.now() >= expires || controller.signal.aborted) return;
      try {
        const response = await fetch(`${endpoint}/${challengeId}/hint`, { method: "POST", signal: controller.signal });
        if (response.status === 425) { timeout = window.setTimeout(reveal, 250); return; }
        if (!response.ok) return;
        const result = await response.json() as { hint: { position: number; letter: string } | null };
        if (!controller.signal.aborted) setHint(result.hint);
      } catch { /* The first hint remains usable if the second request cannot complete. */ }
    }
    timeout = window.setTimeout(reveal, Math.max(0, expires - Date.now() - challenge.timerSeconds * 500));
    return () => { window.clearTimeout(timeout); controller.abort(); };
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
      <div className="gw-panel-heading"><h2>Digite a palavra</h2><div role="timer" aria-label="Tempo restante"><Badge>{seconds} s</Badge></div></div>
      {challenge.prompt && <>
        <p>{challenge.prompt.definitionPt ?? "Definição em português indisponível."}</p>
        <p lang="en" aria-live="polite">{Array.from({ length: challenge.prompt.wordLength }, (_, i) => (challenge.prompt?.revealedLetters.find(letter => letter.position === i)?.letter ?? (hint?.position === i ? hint.letter : "_"))).join(" ")}</p>
      </>}
      {!seconds && <Notice tone="error">Tempo esgotado. Envie para ver o resultado.</Notice>}
      <form className="gw-form" onSubmit={(event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        const answer = String(new FormData(event.currentTarget).get("answer") ?? "");
        void run(async () => { setFeedback(await post<AttemptFeedback>(`${endpoint}/${challenge.challengeId}/submit`, { answer })); router.refresh(); });
      }}><Field ref={answerField} id="answer" name="answer" label="Sua resposta" lang="en" autoComplete="off" spellCheck={false} maxLength={120} /><Button disabled={pending}>Enviar resposta</Button></form>
    </>}
    {feedback && <>
      <Notice tone={feedback.correct ? "success" : "error"}>{feedback.correct ? "Resposta correta." : feedback.timedOut ? "Tempo esgotado." : "Resposta incorreta."}</Notice>
      <div className="gw-word-content">
        <h2 lang="en" ref={resultHeading} tabIndex={-1}>{feedback.word.word}</h2>
        <div><WordPronunciation word={feedback.word.word} audioUrl={feedback.word.audioUrl} /></div>
        <div>{feedback.word.definitionPt && <p>{feedback.word.definitionPt}</p>}
          <p lang="en">{feedback.word.definition}</p></div>
        <div><p lang="en">{feedback.word.example}</p>
          {feedback.word.exampleTranslation && <p>{feedback.word.exampleTranslation}</p>}</div>
      </div>
      <Button variant="secondary" onClick={() => { setChallenge(null); setFeedback(null); setHint(null); }}>Praticar outra palavra</Button>
    </>}
    {error && <Notice tone="error">{error}</Notice>}
  </section>;
}
