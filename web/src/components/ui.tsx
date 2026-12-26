/* The small pieces every page uses. */

import type { ComponentChildren } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { Check, Copy } from "lucide-preact";

export function Avatar({ name, size = 28 }: { name: string; size?: number }) {
  return <img class="avatar" src={`https://avatars.rotur.dev/${encodeURIComponent(name.toLowerCase())}`} width={size} height={size} alt="" loading="lazy" />;
}

export function Problem({ message, retry }: { message: string; retry?: () => void }) {
  if (!message) return null;
  return (
    <p class="problem" role="alert">
      {message}
      {retry && <button class="link" onClick={retry}>Try again</button>}
    </p>
  );
}

/* Runs something slow from a button: busy while it runs, its error after. */
export function useAction(): { busy: boolean; problem: string; run: (work: () => Promise<unknown>) => Promise<void>; clear: () => void } {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const running = useRef(false);
  return {
    busy,
    problem,
    clear: () => setProblem(""),
    run: async (work) => {
      if (running.current) return;
      running.current = true;
      setBusy(true);
      setProblem("");
      try {
        await work();
      } catch (error) {
        setProblem((error as Error).message);
      } finally {
        running.current = false;
        setBusy(false);
      }
    },
  };
}

export interface Loaded<T> {
  data: T | null;
  problem: string;
  missing: boolean;
  reload: () => void;
  set: (data: T) => void;
}

/* Loads something for a page, again whenever the key changes. */
export function useLoad<T>(key: string, load: () => Promise<T>): Loaded<T> {
  const [state, setState] = useState<{ key: string; data: T | null; problem: string; missing: boolean }>({ key, data: null, problem: "", missing: false });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let wanted = true;
    load().then(
      (data) => wanted && setState({ key, data, problem: "", missing: false }),
      (error) => wanted && setState({ key, data: null, problem: error.message, missing: error.status === 404 }),
    );
    return () => {
      wanted = false;
    };
  }, [key, attempt]);
  const fresh = state.key === key ? state : { data: null, problem: "", missing: false };
  return {
    data: fresh.data,
    problem: fresh.problem,
    missing: fresh.missing,
    reload: () => setAttempt((count) => count + 1),
    set: (data) => setState({ key, data, problem: "", missing: false }),
  };
}

export function useTitle(title: string) {
  useEffect(() => {
    document.title = title ? `${title} · Scratch Theme` : "Scratch Theme";
  }, [title]);
}

export function CopyButton({ text, label }: { text: string; label: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      class="button"
      onClick={async () => {
        await navigator.clipboard.writeText(text).catch(() => prompt("Copy this", text));
        setCopied(true);
        setTimeout(() => setCopied(false), 1600);
      }}
    >
      {copied ? <Check size={17} aria-hidden /> : <Copy size={17} aria-hidden />}
      {copied ? "Copied" : label}
    </button>
  );
}

export function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: ComponentChildren }) {
  const box = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    box.current?.showModal();
  }, []);
  return (
    <dialog ref={box} class="dialog" onClose={onClose} onClick={(event) => event.target === box.current && box.current?.close()} aria-label={title}>
      <div class="dialog-body">
        <h2>{title}</h2>
        {children}
      </div>
    </dialog>
  );
}

export function when(value: string | number): string {
  return new Date(value).toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" });
}

export function count(value: number, one: string, many = `${one}s`): string {
  return `${value.toLocaleString()} ${value === 1 ? one : many}`;
}
