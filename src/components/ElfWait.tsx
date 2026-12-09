"use client";

import { useEffect, useState } from "react";
import { nextElfLine, type ElfTask } from "@/lib/elf-messages";

export function ElfWait({
  task,
  status,
  progress,
  summary,
  error,
  onStop,
}: {
  task: ElfTask;
  status: "running" | "done" | "error";
  progress: string;
  summary?: string | null;
  error?: string | null;
  onStop?: () => void;
}) {
  const [line, setLine] = useState(() => nextElfLine(task, null));
  const [visible, setVisible] = useState(true);
  const [celebrate, setCelebrate] = useState(status === "done");
  const [showSummary, setShowSummary] = useState(false);
  const mark = `${status}\n${summary ?? ""}`;
  const [seenMark, setSeenMark] = useState(mark);
  if (mark !== seenMark) {
    setSeenMark(mark);
    if (status !== "done") {
      setCelebrate(false);
      setShowSummary(false);
    } else {
      setCelebrate(true);
    }
  }

  useEffect(() => {
    if (status !== "running") return;
    const timer = window.setInterval(() => {
      setVisible(false);
      window.setTimeout(() => {
        setLine((current) => nextElfLine(task, current));
        setVisible(true);
      }, 200);
    }, 3000);
    return () => window.clearInterval(timer);
  }, [status, task]);

  useEffect(() => {
    if (status !== "done") return;
    const timer = window.setTimeout(() => {
      setCelebrate(false);
      setShowSummary(true);
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [status, summary]);

  return (
    <div className="flex flex-col items-start gap-2">
      <Elf mood={status === "error" ? "sad" : celebrate ? "wave" : "work"} />
      {status === "running" ? (
        <p className={`elf-line text-sm ${visible ? "opacity-100" : "opacity-0"}`}>{line}</p>
      ) : null}
      {status === "error" ? <p className="text-sm text-accent-warm">{plainAiError(error)}</p> : null}
      {showSummary && summary ? <p className="text-sm">{summary}</p> : null}
      {status === "running" ? <p className="text-sm text-ink-muted">{progress}</p> : null}
      {status === "running" && onStop ? (
        <button type="button" className="rounded-lg border border-line px-3 py-1.5 text-sm" onClick={onStop}>
          Stop
        </button>
      ) : null}
    </div>
  );
}

function plainAiError(error: string | null | undefined): string {
  const text = error?.trim() || "That did not finish. Try again.";
  if (/key|unauthorized|authentication|401/i.test(text)) return "The AI key was rejected. Check Settings > AI.";
  return text;
}

function Elf({ mood }: { mood: "work" | "wave" | "sad" }) {
  return (
    <svg viewBox="0 0 64 48" className="h-12 w-16" aria-hidden="true">
      <rect width="64" height="48" rx="8" fill="#E8D7C3" />
      {mood === "work" ? (
        <>
          <g className="elf-frame elf-a"><Body /><Papers /></g>
          <g className="elf-frame elf-b"><Body /><Folder /></g>
          <g className="elf-frame elf-c"><Body /><Glass /></g>
        </>
      ) : (
        <>
          <Body />
          {mood === "wave" ? <path className="elf-wave" d="M18 24 l-6 -8" stroke="#2C5882" strokeWidth="2" strokeLinecap="round" /> : null}
          {mood === "sad" ? <path d="M28 30 q4 -3 8 0" fill="none" stroke="#2C5882" strokeWidth="1.2" /> : null}
        </>
      )}
    </svg>
  );
}

function Body() {
  return (
    <g>
      <path d="M30 8 l6 8 h-12 z" fill="#2C5882" />
      <circle cx="30" cy="20" r="5" fill="#F3E6D6" />
      <path d="M24 24 h12 l2 8 h-16 z" fill="#2C5882" />
      <path d="M25 26 h10 l1 3 h-12 z" fill="#B0552F" />
    </g>
  );
}

function Papers() {
  return (
    <g>
      <rect x="40" y="28" width="10" height="8" fill="#F7F1E8" stroke="#2C5882" strokeWidth="0.6" />
      <rect x="44" y="24" width="10" height="8" fill="#fff" stroke="#2C5882" strokeWidth="0.6" />
    </g>
  );
}

function Folder() {
  return <path d="M42 24 h14 v12 h-16 v-10 h2 z" fill="#B0552F" />;
}

function Glass() {
  return (
    <g>
      <circle cx="46" cy="26" r="5" fill="none" stroke="#2C5882" strokeWidth="1.4" />
      <path d="M50 30 l5 5" stroke="#2C5882" strokeWidth="1.4" />
    </g>
  );
}
