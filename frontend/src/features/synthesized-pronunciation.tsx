"use client";

import { useState } from "react";
import { Button } from "@/components/ui/primitives";

export function WordPronunciation({ word, audioUrl }: { word: string; audioUrl?: string | null }) {
  if (audioUrl) {
    const audio = URL.parse(audioUrl);
    if (audio?.protocol === "https:" && !audio.username && !audio.password) {
      return <audio controls preload="none" aria-label={`Pronúncia de ${word}`} src={audio.href} />;
    }
  }
  return <SynthesizedPronunciation key={word} word={word} />;
}

function SynthesizedPronunciation({ word }: { word: string }) {
  const [error, setError] = useState(false);
  return <><Button variant="secondary" onClick={() => {
    if (!("speechSynthesis" in window) || typeof SpeechSynthesisUtterance === "undefined") { setError(true); return; }
    setError(false);
    const utterance = new SpeechSynthesisUtterance(word);
    utterance.lang = "en-US";
    utterance.onerror = () => setError(true);
    window.speechSynthesis.speak(utterance);
  }}>Ouvir voz sintetizada</Button>{error && <p role="status">A pronúncia sintetizada não está disponível neste navegador.</p>}</>;
}
