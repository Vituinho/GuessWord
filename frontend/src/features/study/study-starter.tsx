"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/layout/platform-icons";
import { Badge, Button, Field, Notice } from "@/components/ui/primitives";
import { isAnswerCorrect, learningLabel, STUDY_TIMER_SECONDS, type ChallengeMode, type PublicChallenge, type StudyQueue } from "@/domain/learning/policy";
import type { AttemptFeedback } from "@/server/learning/service";
import { WordPronunciation } from "@/features/synthesized-pronunciation";

const reviewDate = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" });
const options = [
  { mode: "typed_with_hints", label: "Digitação com dicas", description: "Use o significado e as letras reveladas para lembrar a palavra.", icon: "bulb" },
  { mode: "typed_without_hints", label: "Digitação sem dicas", description: "Tente de memória, sem ver o significado ou as letras.", icon: "learn" },
] as const;

const endpoint = "/api/study/challenges";

class QueueComplete extends Error {}

async function post<T>(path: string, body?: object): Promise<T> {
  const response = await fetch(path, {
    method: "POST",
    ...(body ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {}),
  });
  const data = await response.json();
  if (response.status === 409 && ["all_levels_completed", "no_reviews_pending"].includes(data.error)) {
    throw new QueueComplete(data.message);
  }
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
  const [recall, setRecall] = useState(false);
  const [retry, setRetry] = useState("");
  const [done, setDone] = useState("");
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
    catch (cause) {
      if (cause instanceof QueueComplete) { setDone(cause.message); return; }
      setError(cause instanceof TypeError || cause instanceof SyntaxError ? "Falha na conexão. Tente novamente." : cause instanceof Error ? cause.message : "Tente novamente."); }
    finally { setPending(false); }
  }

  function start(mode: ChallengeMode) {
    void run(async () => {
      const next = await post<PublicChallenge>(endpoint, { mode, queue });
      setRecall(false); setRetry("");
      setHint(null);
      setFeedback(null);
      setSeconds(Math.max(0, Math.ceil((Date.parse(next.expiresAt) - Date.now()) / 1000)));
      setChallenge(next);
    });
  }

  return <section className="gw-panel gw-study" aria-busy={pending}>
    {!challenge && !done && <>
      <h2>Escolha como praticar</h2>
      <p>Você tem {STUDY_TIMER_SECONDS} segundos por palavra. O tempo começa ao escolher um modo.</p>
      {options.map(({ mode, label, icon, description }) =>
        <Button className="gw-mode" key={mode} variant="secondary" disabled={pending}
          aria-label={label} aria-describedby={mode} onClick={() => start(mode)}>
          <span className="gw-icon-tile"><Icon name={icon} size={24} /></span>
          <span>{label}<small id={mode}>{description}</small></span>
          <Icon name="arrow" />
        </Button>)}
    </>}
    {challenge && !feedback && <>
      <div className="gw-panel-heading"><h2>Digite a palavra</h2><div role="timer" aria-label="Tempo restante"><Badge>{seconds} s</Badge></div></div>
      <div className="gw-countdown" data-urgent={seconds <= 5} aria-hidden="true">
        <div style={{ transform: `scaleX(${Math.min(1, seconds / challenge.timerSeconds)})` }} />
      </div>
      {!challenge.prompt && <p>Sem dicas · {challenge.level}. Não há pistas sobre a palavra sorteada. Se não souber, escolha “Não sei” e tente lembrar a palavra depois de ler o exemplo.</p>}
      {challenge.prompt && <>
        <p>{challenge.prompt.definitionPt ?? "Definição em português indisponível."}</p>
        <p className="gw-letters" lang="en" aria-live="polite">{Array.from({ length: challenge.prompt.wordLength }, (_, i) => (challenge.prompt?.revealedLetters.find(letter => letter.position === i)?.letter ?? (hint?.position === i ? hint.letter : "_"))).join(" ")}</p>
      </>}
      {!seconds && <Notice tone="error">Tempo esgotado. Envie para ver o resultado.</Notice>}
      <form className="gw-form" onSubmit={(event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        const skip = (event.nativeEvent as SubmitEvent).submitter?.getAttribute("value") === "skip";
        const answer = skip ? "" : String(new FormData(event.currentTarget).get("answer") ?? "");
        if (seconds && !skip && !answer.trim()) {
          setError("Digite sua resposta ou escolha “Não sei”.");
          answerField.current?.focus();
          return;
        }
        void run(async () => { setFeedback(await post<AttemptFeedback>(`${endpoint}/${challenge.challengeId}/submit`, { answer })); router.refresh(); });
      }}><Field ref={answerField} id="answer" readOnly={pending || !seconds} name="answer" label="Sua resposta" lang="en" placeholder="Escreva em inglês" autoCapitalize="none" autoCorrect="off" autoComplete="off" spellCheck={false} maxLength={120} />
        <div className="gw-actions">
          <Button disabled={pending}>{pending ? "Enviando…" : seconds ? "Enviar resposta" : "Ver resultado"}</Button>
          {!!seconds && <Button variant="secondary" value="skip" disabled={pending} aria-describedby="skip-note">Não sei</Button>}
        </div>
        {!!seconds && <p className="gw-field-help" id="skip-note">“Não sei” registra um erro e agenda a revisão.</p>}
      </form>
    </>}
    {feedback && recall && <form className="gw-form" onSubmit={event => {
      event.preventDefault();
      setRetry(String(new FormData(event.currentTarget).get("recall")).trim());
    }}>
      <h2>Prática de memória</h2>
      <p>Escreva a palavra que acabou de ver. Esta prática não altera sua sequência ou a próxima revisão.</p>
      <Field id="recall" name="recall" label="Palavra em inglês" autoComplete="off" autoCapitalize="none" spellCheck={false} required maxLength={120} />
      {retry && <Notice tone={isAnswerCorrect(retry, feedback.word.word) ? "success" : "error"}>
        {isAnswerCorrect(retry, feedback.word.word) ? "Você lembrou!" : "A grafia correta é " + feedback.word.word + "."}
      </Notice>}
      <Button>Conferir</Button>
      <Button type="button" variant="secondary" onClick={() => setRecall(false)}>Voltar ao resultado</Button>
    </form>}
    {feedback && !recall && <>
      <Notice tone={feedback.correct ? "success" : "error"}>{feedback.correct ? "Resposta correta." : feedback.timedOut ? "Tempo esgotado." : !feedback.answer ? "Você escolheu “Não sei”. A palavra voltará para revisão." : "Resposta incorreta."}</Notice>
      {!feedback.correct && <p>Sua resposta · <strong lang="en">{feedback.answer || "—"}</strong></p>}
      <div className="gw-word-content">
        <div className="gw-panel-heading">
          <h2 lang="en" ref={resultHeading} tabIndex={-1}>{feedback.word.word}</h2>
          <Badge>{learningLabel(feedback.progress)}</Badge>
        </div>
        <div><WordPronunciation word={feedback.word.word} audioUrl={feedback.word.audioUrl} /></div>
        <div>{feedback.word.definitionPt && <p>{feedback.word.definitionPt}</p>}
          <p lang="en">{feedback.word.definition}</p></div>
        <div className="gw-example"><p lang="en">{feedback.word.example}</p>
          {feedback.word.exampleTranslation && <p>{feedback.word.exampleTranslation}</p>}</div>
      </div>
      {!feedback.correct && <Button variant="secondary" onClick={() => { setRetry(""); setRecall(true); }}>Ocultar e praticar de memória</Button>}
      <div className="gw-feedback">
        <p>Acertos consecutivos <strong>{feedback.progress.consecutiveCorrect}</strong></p>
        {feedback.progress.nextReviewAt && <p>Próxima revisão <time dateTime={feedback.progress.nextReviewAt}>{reviewDate.format(new Date(feedback.progress.nextReviewAt))} (Brasília)</time></p>}
      </div>
      <div className="gw-actions">
        {challenge && !done && <Button disabled={pending} onClick={() => start(challenge.mode)}>Praticar outra palavra <Icon name="arrow" size={18} /></Button>}
        {!done && <Button variant="secondary" disabled={pending} onClick={() => { setChallenge(null); setFeedback(null); setHint(null); setError(""); }}>Trocar modo</Button>}
      </div>
    </>}
    {done && <div className="gw-word-content">
      <Notice tone="success">{done}</Notice>
      <Link className="gw-text-link" href="/progresso">Ver meu progresso</Link>
    </div>}
    {error && <Notice tone="error">{error}</Notice>}
  </section>;
}
