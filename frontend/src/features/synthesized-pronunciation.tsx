"use client";

import { useState } from "react";
import { Button } from "@/components/ui/primitives";

export function SynthesizedPronunciation({ word }: { word: string }) {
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
