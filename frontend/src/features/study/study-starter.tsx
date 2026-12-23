"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/layout/platform-icons";
import { Badge, Button, Field, Notice, SelectField } from "@/components/ui/primitives";
import {
  isAnswerCorrect, learningLabel, STUDY_TIMER_SECONDS, STUDY_SESSION_SIZES, STUDY_SOURCES,
  type ChallengeMode, type PublicChallenge, type StudyQueue, type StudySource,
} from "@/domain/learning/policy";
import type { AttemptFeedback } from "@/server/learning/service";
import { WordPronunciation } from "@/features/synthesized-pronunciation";

const reviewDate = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" });
const options = [
  { mode: "typed_with_hints", label: "Digitação com dicas", description: "Use o significado e as letras reveladas para lembrar a palavra.", icon: "bulb" },
  { mode: "typed_without_hints", label: "Digitação sem dicas", description: "Tente de memória, sem ver o significado ou as letras.", icon: "learn" },
] as const;

const sources = {
  current_level: "Continuar no nível atual",
  known_words: "Palavras conhecidas",
  missed_words: "Palavras que errei",
} satisfies Record<StudySource, string>;
const emptySource = {
  current_level: "Não há palavras disponíveis no seu nível atual.",
  known_words: "Você ainda não tem palavras conhecidas. Acerte a mesma palavra duas vezes seguidas para praticá-la aqui.",
  missed_words: "Você ainda não tem erros nem respostas fora do tempo para praticar.",
} satisfies Record<StudySource, string>;
const feedbackMs = 1000;
// A wrong answer is the moment to read the correction, listen to it or retry from memory.
const correctionMs = 5000;
type Letter = { position: number; letter: string };

function answerSlots(length: number, revealed: Letter[], answer: string) {
  const letters = Array.from(answer.normalize("NFC"));
  let offset = 0;
  return Array.from({ length }, (_, position) => {
    const fixed = revealed.find(letter => letter.position === position);
    return { letter: fixed?.letter ?? letters[offset++], revealed: Boolean(fixed) };
  });
}

const endpoint = "/api/study/challenges";

class QueueComplete extends Error {}

async function post<T>(path: string, body?: object): Promise<T> {
  const response = await fetch(path, {
    method: "POST",
    ...(body ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {}),
  });
  const data = await response.json();
  if (response.status === 409 && ["all_levels_completed", "no_reviews_pending", "no_words_available", "no_known_words", "no_missed_words"].includes(data.error)) {
    throw new QueueComplete(data.message);
  }
  if (!response.ok) throw new Error(typeof data.message === "string" ? data.message : "Não foi possível concluir a ação.");
  if (typeof data.expiresAt === "string") {
    data.expiresAt = toDeviceClock(data.expiresAt, response.headers.get("date"));
  }
  return data as T;
}

/** The deadline is issued by the server; a device with a wrong clock would otherwise lose the whole timer. */
export function toDeviceClock(expiresAt: string, serverDate: string | null, now = Date.now()) {
  const skew = now - Date.parse(serverDate ?? "");
  // The Date header has one-second precision, so small differences are noise.
  return Number.isFinite(skew) && Math.abs(skew) > 2000 ? new Date(Date.parse(expiresAt) + skew).toISOString() : expiresAt;
}

export function StudyStarter({ queue, availability }: { queue: StudyQueue; availability: Record<StudySource, number> }) {
  const router = useRouter();
  const [size, setSize] = useState<number>(10);
  const [source, setSource] = useState<StudySource>("current_level");
  const [results, setResults] = useState({ completed: 0, correct: 0, timedOut: 0 });
  const [draft, setDraft] = useState("");
  const [challenge, setChallenge] = useState<PublicChallenge | null>(null);
  const [feedback, setFeedback] = useState<AttemptFeedback | null>(null);
  const [hint, setHint] = useState<{ position: number; letter: string } | null>(null);
  const [seconds, setSeconds] = useState(0);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [recall, setRecall] = useState(false);
  const [held, setHeld] = useState(false);
  const [retry, setRetry] = useState("");
  const [done, setDone] = useState("");
  const busy = useRef(false);
  const selection = useRef<{ mode: ChallengeMode; size: number; source: StudySource; id: string } | null>(null);
  const summaryHeading = useRef<HTMLHeadingElement>(null);
  const answerField = useRef<HTMLInputElement>(null);
  const resultHeading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (done) summaryHeading.current?.focus();
    else if (feedback && !recall) resultHeading.current?.focus();
    else if (challenge) answerField.current?.focus();
  }, [challenge, feedback, done, recall]);

  useEffect(() => {
    if (!challenge || feedback) return;
    const timer = window.setInterval(() => setSeconds(Math.max(0, Math.ceil((Date.parse(challenge.expiresAt) - Date.now()) / 1000))), 250);
    return () => window.clearInterval(timer);
  }, [challenge, feedback]);

  useEffect(() => {
    if (!challenge?.prompt || feedback) return;
    const { challengeId, prompt } = challenge;
    const controller = new AbortController();
    const expires = Date.parse(challenge.expiresAt);
    let timeout: number;
    async function reveal() {
      if (Date.now() >= expires || controller.signal.aborted) return;
      try {
        const response = await fetch(`${endpoint}/${challengeId}/hint`, { method: "POST", signal: controller.signal });
        if (controller.signal.aborted) return;
        if (response.status === 425) { timeout = window.setTimeout(reveal, 250); return; }
        if (!response.ok) return;
        const result = await response.json() as { hint: { position: number; letter: string } | null };
        if (controller.signal.aborted || !result.hint) return;
        const newHint = result.hint;
        // Replace the letter in the newly revealed position without moving the other entries.
        const offset = newHint.position - prompt.revealedLetters.filter(letter => letter.position < newHint.position).length;
        setDraft(value => Array.from(value.normalize("NFC")).filter((_, index) => index !== offset).join(""));
        setHint(newHint);
      } catch { /* The first hint remains usable if the second request cannot complete. */ }
    }
    timeout = window.setTimeout(reveal, Math.max(0, expires - Date.now() - challenge.timerSeconds * 500));
    return () => { window.clearTimeout(timeout); controller.abort(); };
  }, [challenge, feedback]);

  const run = useCallback(async (operation: () => Promise<void>) => {
    if (busy.current) return;
    busy.current = true;
    setPending(true);
    setError("");
    try { await operation(); }
    catch (cause) {
      if (cause instanceof QueueComplete) {
        setDone(cause.message);
      } else {
        setError(cause instanceof TypeError || cause instanceof SyntaxError ? "Falha na conexão. Tente novamente." : cause instanceof Error ? cause.message : "Tente novamente.");
      }
    } finally {
      busy.current = false;
      setPending(false);
    }
  }, []);

  const start = useCallback((mode: ChallengeMode) => {
    void run(async () => {
      if (!selection.current || selection.current.mode !== mode || selection.current.size !== size ||
          selection.current.source !== source) {
        selection.current = { mode, source, size, id: crypto.randomUUID() };
      }
      const next = await post<PublicChallenge>(endpoint, {
        mode, queue, source, size, batchId: selection.current.id, position: results.completed + 1,
      });
      setRecall(false);
      setHeld(false);
      setRetry("");
      setDraft("");
      setHint(null);
      setFeedback(null);
      setSeconds(Math.max(0, Math.ceil((Date.parse(next.expiresAt) - Date.now()) / 1000)));
      setChallenge(next);
    });
  }, [queue, results.completed, run, size, source]);

  const sessionSize = challenge?.batch?.size ?? size;

  const lastWord = results.completed >= sessionSize;
  const advance = useCallback(() => {
    if (!challenge) return;
    if (lastWord) setDone(queue === "due_reviews" && sessionSize < size
      ? "Você concluiu as revisões disponíveis ao iniciar a sessão." : "Você terminou a sessão.");
    else start(challenge.mode);
  }, [challenge, lastWord, queue, sessionSize, size, start]);

  useEffect(() => {
    if (!feedback || pending || done || recall || held || error) return;
    const timer = window.setTimeout(advance, feedback.correct ? feedbackMs : correctionMs);
    return () => window.clearTimeout(timer);
  }, [advance, done, error, feedback, held, pending, recall]);

  const prompt = challenge?.prompt;
  const revealed = [...(prompt?.revealedLetters ?? []), ...(hint ? [hint] : [])];
  const slots = prompt
    ? answerSlots(prompt.wordLength, revealed, draft)
    : answerSlots(Math.min(120, Array.from(draft.normalize("NFC")).length + 1), [], draft);
  const available = availability[source];
  const practiceOnly = source === "known_words";

  return <section className="gw-panel gw-study" aria-busy={pending}>
    {!challenge && !done && <>
      <h2>Escolha como praticar</h2>
      <p>Você tem {STUDY_TIMER_SECONDS} segundos por palavra. O tempo começa ao escolher um modo.</p>
      {queue === "current_level" && <SelectField label="Fonte das palavras" value={source} disabled={pending}
        onChange={event => { setSource(event.target.value as StudySource); setError(""); }}>
        {STUDY_SOURCES.map(value => <option key={value} value={value}>
          {`${sources[value]} (${availability[value]})`}
        </option>)}
      </SelectField>}
      <SelectField label="Palavras por sessão" value={size} disabled={pending} onChange={event => setSize(Number(event.target.value))}>
        {STUDY_SESSION_SIZES.map(count => <option key={count} value={count}>{count} palavras</option>)}
      </SelectField>
      <p aria-live="polite">{available === 0
        ? (queue === "due_reviews" ? "Não há revisões pendentes." : emptySource[source])
        : available < size
          ? `${available} ${available === 1 ? "palavra disponível" : "palavras disponíveis"}. A sessão terá ${available}.`
          : `${available} palavras disponíveis.`}</p>
      {practiceOnly && <p>Esta prática registra os resultados e mantém sua sequência de acertos e a agenda de revisão.</p>}
      {options.map(({ mode, label, icon, description }) =>
        <Button className="gw-mode" key={mode} variant="secondary" disabled={pending || available === 0}
          aria-label={label} aria-describedby={mode} onClick={() => start(mode)}>
          <span className="gw-icon-tile"><Icon name={icon} size={24} /></span>
          <span>{label}<small id={mode}>{description}</small></span>
          <Icon name="arrow" />
        </Button>)}
    </>}
    {challenge && !done && <p className="gw-session-progress" aria-live="polite">
      Palavra <strong>{feedback ? results.completed : results.completed + 1} / {sessionSize}</strong>
    </p>}
    {challenge && !done && sessionSize < size && <p>{sessionSize} {sessionSize === 1 ? "palavra disponível" : "palavras disponíveis"} ao iniciar a sessão.</p>}
    {challenge && !feedback && !done && <>
      <div className="gw-panel-heading"><h2>Digite a palavra</h2><div role="timer" aria-label="Tempo restante"><Badge>{seconds} s</Badge></div></div>
      <div className="gw-countdown" data-urgent={seconds <= 5} aria-hidden="true">
        <div style={{ transform: `scaleX(${Math.min(1, seconds / challenge.timerSeconds)})` }} />
      </div>
      {!challenge.prompt && <p>Sem dicas · {challenge.level}. Não há pistas sobre a palavra sorteada. Se não souber, escolha “Não sei” e tente lembrar a palavra depois de ler o exemplo.</p>}
      {challenge.prompt && <>
        <p><Badge>{challenge.level}</Badge> {challenge.prompt.definitionPt
          ?? (challenge.prompt.definitionEn ? <span lang="en">{challenge.prompt.definitionEn}</span> : "Definição indisponível.")}</p>
      </>}
      {!seconds && <Notice tone="error">Tempo esgotado. Envie para ver o resultado.</Notice>}
      <form className="gw-form" onSubmit={(event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        const skip = (event.nativeEvent as SubmitEvent).submitter?.getAttribute("value") === "skip";
        const answer = skip || !draft.trim() ? "" : slots.map(slot => slot.letter ?? "").join("");
        if (seconds && !skip && !draft.trim()) {
          setError("Digite sua resposta ou escolha “Não sei”.");
          answerField.current?.focus();
          return;
        }
        void run(async () => {
          const result = await post<AttemptFeedback>(`${endpoint}/${challenge.challengeId}/submit`, { answer });
          setResults(previous => ({
            completed: previous.completed + 1,
            correct: previous.correct + Number(result.correct),
            timedOut: previous.timedOut + Number(result.timedOut),
          }));
          setFeedback(result);
          router.refresh();
        });
      }}>
        <label className="gw-letter-entry">
          <span className="sr-only">Sua resposta</span>
          <input ref={answerField} id="answer" className="gw-slot-input" value={draft}
            readOnly={pending || !seconds} onChange={event => {
              const value = event.target.value;
              const limit = prompt ? prompt.wordLength - revealed.length : 120;
              // Keep the native composition intact while a mobile keyboard or IME is composing.
              if ("isComposing" in event.nativeEvent && event.nativeEvent.isComposing) setDraft(value);
              else setDraft(Array.from(value.normalize("NFC")).slice(0, limit).join(""));
            }}
            onCompositionEnd={event => {
              const limit = prompt ? prompt.wordLength - revealed.length : 120;
              setDraft(Array.from(event.currentTarget.value.normalize("NFC")).slice(0, limit).join(""));
            }}
            aria-describedby={prompt ? "gw-slot-help" : undefined}
            lang="en" autoCapitalize="none" autoCorrect="off" autoComplete="off" spellCheck={false} />
          <span className="gw-letter-slots" aria-hidden="true">
            {slots.map((slot, position) => <span key={position} className="gw-letter-slot"
              data-state={slot.revealed ? "revealed" : slot.letter ? "typed" : "blank"}>{slot.letter ?? "_"}</span>)}
          </span>
        </label>
        {prompt && <p className="gw-field-help" id="gw-slot-help">
          Digite só as letras que faltam.
          <span className="sr-only" aria-live="polite">
            {" "}{prompt.wordLength} posições. {revealed.map(({ position, letter }) => `Posição ${position + 1}: ${letter}.`).join(" ")}
          </span>
        </p>}
        <div className="gw-actions">
          <Button disabled={pending}>{pending ? "Enviando…" : seconds ? "Enviar resposta" : "Ver resultado"}</Button>
          {!!seconds && <Button variant="secondary" value="skip" disabled={pending} aria-describedby="skip-note">Não sei</Button>}
        </div>
        {!!seconds && <p className="gw-field-help" id="skip-note">{practiceOnly
          ? "“Não sei” registra um erro nesta prática."
          : "“Não sei” registra um erro e agenda a revisão."}</p>}
      </form>
    </>}
    {!done && feedback && recall && <form className="gw-form" onSubmit={event => {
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
    {!done && feedback && !recall && <div className="gw-result" onPointerDown={() => setHeld(!feedback.correct)}
      onKeyDown={() => setHeld(!feedback.correct)}>
      <Notice tone={feedback.correct ? "success" : "error"}>{feedback.correct ? "Resposta correta." : feedback.timedOut ? "Tempo esgotado." : !feedback.answer
        ? (practiceOnly ? "Você escolheu “Não sei”." : "Você escolheu “Não sei”. A palavra voltará para revisão.")
        : "Resposta incorreta."}</Notice>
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
      {error && challenge ? <Button disabled={pending} onClick={() => start(challenge.mode)}>Tentar carregar a próxima palavra</Button>
        : <>
          {!feedback.correct && <Button disabled={pending} onClick={advance}>{lastWord ? "Ver resumo" : "Próxima palavra"} <Icon name="arrow" size={18} /></Button>}
          <p>{held ? "Avanço automático pausado." : lastWord ? "O resumo abrirá em instantes." : "A próxima palavra abrirá em instantes."}</p>
        </>}
    </div>}
    {done && <div className="gw-word-content">
      <h2 ref={summaryHeading} tabIndex={-1}>{results.completed ? "Sessão concluída" : "Nenhuma palavra disponível"}</h2>
      <Notice tone="success">{done}</Notice>
      {results.completed > 0 && <dl className="gw-feedback">
        <div><dt>Palavras respondidas</dt><dd>{results.completed} / {sessionSize}</dd></div>
        <div><dt>Acertos</dt><dd>{results.correct}</dd></div>
        <div><dt>Erros</dt><dd>{results.completed - results.correct}</dd></div>
        <div><dt>Tempo esgotado</dt><dd>{results.timedOut}</dd></div>
        <div><dt>Taxa de acerto</dt><dd>{Math.round(100 * results.correct / results.completed)}%</dd></div>
      </dl>}
      <div className="gw-actions">
        <Button onClick={() => {
          selection.current = null;
          setChallenge(null);
          setFeedback(null);
          setResults({ completed: 0, correct: 0, timedOut: 0 });
          setDone("");
          setError("");
        }}>Nova sessão</Button>
        <Link className="gw-text-link" href="/progresso">Ver meu progresso</Link>
      </div>
    </div>}
    {error && <Notice tone="error">{error}</Notice>}
  </section>;
}
