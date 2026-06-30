"use client";

import { useCallback, useEffect, useRef, useState } from "react";

type Role = "user" | "assistant";
type Metrics = { ms: number; tokens: number; tps: number };
type Message = { id: string; role: Role; content: string; metrics?: Metrics };

type Health = {
  online: boolean;
  modelReady?: boolean;
  model: string;
  available?: string[];
} | null;

const SUGGESTIONS = [
  "Explique la différence entre EBITDA et résultat net.",
  "Comment calcule-t-on le ROI d'un investissement ?",
  "Quels ratios financiers analyser pour une PME ?",
];

const uid = () => Math.random().toString(36).slice(2);

export default function Page() {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [health, setHealth] = useState<Health>(null);

  const streamRef = useRef<HTMLDivElement>(null);
  const taRef = useRef<HTMLTextAreaElement>(null);
  const abortRef = useRef<AbortController | null>(null);

  // --- statut du serveur d'inférence ---
  const checkHealth = useCallback(async () => {
    try {
      const r = await fetch("/api/health", { cache: "no-store" });
      setHealth(await r.json());
    } catch {
      setHealth({ online: false, model: "?" });
    }
  }, []);

  useEffect(() => {
    checkHealth();
    const t = setInterval(checkHealth, 20000);
    return () => clearInterval(t);
  }, [checkHealth]);

  // --- auto-scroll & auto-resize ---
  useEffect(() => {
    streamRef.current?.scrollTo({ top: streamRef.current.scrollHeight });
  }, [messages]);

  const autosize = () => {
    const el = taRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = Math.min(el.scrollHeight, 180) + "px";
  };

  const stop = () => abortRef.current?.abort();

  const send = useCallback(
    async (text: string) => {
      const prompt = text.trim();
      if (!prompt || busy) return;

      setError(null);
      const userMsg: Message = { id: uid(), role: "user", content: prompt };
      const botId = uid();
      const history = [...messages, userMsg];

      setMessages([...history, { id: botId, role: "assistant", content: "" }]);
      setInput("");
      requestAnimationFrame(autosize);
      setBusy(true);

      const controller = new AbortController();
      abortRef.current = controller;
      const t0 = performance.now();

      try {
        const res = await fetch("/api/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            messages: history.map((m) => ({ role: m.role, content: m.content })),
          }),
          signal: controller.signal,
        });

        if (!res.ok || !res.body) {
          const j = await res.json().catch(() => ({}));
          throw new Error(j.error ?? `Erreur serveur (${res.status}).`);
        }

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";
        let acc = "";
        let metrics: Metrics | undefined;

        // Lecture du flux NDJSON d'Ollama, ligne par ligne.
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split("\n");
          buffer = lines.pop() ?? "";

          for (const line of lines) {
            const trimmed = line.trim();
            if (!trimmed) continue;
            let obj: any;
            try {
              obj = JSON.parse(trimmed);
            } catch {
              continue;
            }
            if (obj.message?.content) {
              acc += obj.message.content;
              setMessages((prev) =>
                prev.map((m) => (m.id === botId ? { ...m, content: acc } : m)),
              );
            }
            if (obj.done) {
              const ms = performance.now() - t0;
              const tokens = obj.eval_count ?? 0;
              const tps =
                obj.eval_count && obj.eval_duration
                  ? obj.eval_count / (obj.eval_duration / 1e9)
                  : 0;
              metrics = { ms, tokens, tps };
            }
          }
        }

        if (metrics) {
          const final = metrics;
          setMessages((prev) =>
            prev.map((m) => (m.id === botId ? { ...m, metrics: final } : m)),
          );
        }
      } catch (e: any) {
        if (e?.name === "AbortError") {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === botId
                ? { ...m, content: m.content + (m.content ? "\n\n⏹ Génération interrompue." : "⏹ Génération interrompue.") }
                : m,
            ),
          );
        } else {
          setError(e?.message ?? "Une erreur inattendue est survenue.");
          setMessages((prev) => prev.filter((m) => m.id !== botId));
        }
      } finally {
        setBusy(false);
        abortRef.current = null;
      }
    },
    [busy, messages],
  );

  const onKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      send(input);
    }
  };

  // --- rendu du statut ---
  const statusDot = !health
    ? "warn"
    : !health.online
      ? "down"
      : health.modelReady
        ? "ok"
        : "warn";
  const statusText = !health
    ? "Connexion…"
    : !health.online
      ? "Serveur hors ligne"
      : health.modelReady
        ? `${health.model} · prêt`
        : `${health.model} introuvable`;

  return (
    <div className="app">
      <header className="header">
        <div className="brand">
          <div className="brand-mark">TC</div>
          <div className="brand-text">
            <h1>Phi-3.5-Financial</h1>
            <p>TECHCORP INDUSTRIES · INFERENCE TERMINAL</p>
          </div>
        </div>
        <div className="status" title={statusText}>
          <span className={`dot ${statusDot}`} />
          <span>{statusText}</span>
        </div>
      </header>

      <div className="stream" ref={streamRef}>
        {messages.length === 0 ? (
          <div className="empty">
            <h2>Interroge le modèle financier</h2>
            <p>
              Pose une question de finance, comptabilité ou stratégie. Les réponses
              s'affichent en temps réel, avec un relevé de performance d'inférence.
            </p>
            <div className="suggestions">
              {SUGGESTIONS.map((s) => (
                <button key={s} className="chip" onClick={() => send(s)}>
                  {s}
                </button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((m) => (
            <div className="msg" key={m.id}>
              <div className={`avatar ${m.role === "user" ? "user" : "bot"}`}>
                {m.role === "user" ? "VOUS" : "AI"}
              </div>
              <div className="bubble">
                <div className="role">{m.role === "user" ? "Analyste" : "Phi-3.5-Financial"}</div>
                <div className="content">
                  {m.content}
                  {busy && m.role === "assistant" && m.content === "" && (
                    <span className="cursor" />
                  )}
                </div>
                {m.metrics && (
                  <div className="metrics">
                    <span>
                      <b>latence</b> {(m.metrics.ms / 1000).toFixed(2)}s
                    </span>
                    {m.metrics.tokens > 0 && (
                      <span>
                        <b>tokens</b> {m.metrics.tokens}
                      </span>
                    )}
                    {m.metrics.tps > 0 && (
                      <span>
                        <b>débit</b> {m.metrics.tps.toFixed(1)} tok/s
                      </span>
                    )}
                  </div>
                )}
              </div>
            </div>
          ))
        )}
      </div>

      <div className="composer">
        {error && <div className="error">{error}</div>}
        <div className="composer-inner">
          <textarea
            ref={taRef}
            value={input}
            placeholder="Écris ta question… (Entrée pour envoyer, Maj+Entrée pour un retour à la ligne)"
            rows={1}
            onChange={(e) => {
              setInput(e.target.value);
              autosize();
            }}
            onKeyDown={onKeyDown}
            disabled={busy}
          />
          {busy ? (
            <button className="btn stop" onClick={stop}>
              Stop
            </button>
          ) : (
            <button className="btn send" onClick={() => send(input)} disabled={!input.trim()}>
              Envoyer
            </button>
          )}
        </div>
        <div className="composer-foot">
          <span>{busy ? "Génération en cours…" : "Prêt"}</span>
          {messages.length > 0 && (
            <button className="linkbtn" onClick={() => setMessages([])} disabled={busy}>
              Effacer la conversation
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
