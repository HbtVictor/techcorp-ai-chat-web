import { NextRequest } from "next/server";

// Node runtime obligatoire : on doit pouvoir joindre localhost / le réseau interne.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const OLLAMA_BASE_URL = process.env.OLLAMA_BASE_URL ?? "http://localhost:11434";
const OLLAMA_MODEL = process.env.OLLAMA_MODEL ?? "phi3.5-financial";
const TEMPERATURE = Number(process.env.OLLAMA_TEMPERATURE ?? "0.4");
const NUM_CTX = Number(process.env.OLLAMA_NUM_CTX ?? "4096");

// Persona du modèle financier. Le serveur INFRA peut déjà en embarquer un
// via le Modelfile ; ce message reste un garde-fou côté application.
const SYSTEM_PROMPT =
  "Tu es Phi-3.5-Financial, l'assistant IA financier et business de TechCorp Industries. " +
  "Tu réponds de façon claire, structurée et professionnelle aux questions de finance, " +
  "comptabilité, marchés, gestion et stratégie d'entreprise. Tu indiques tes hypothèses " +
  "et tu précises lorsqu'une information dépasse ton domaine.";

type ChatMessage = { role: "user" | "assistant" | "system"; content: string };

export async function POST(req: NextRequest) {
  let messages: ChatMessage[] = [];
  try {
    const body = await req.json();
    messages = Array.isArray(body?.messages) ? body.messages : [];
  } catch {
    return Response.json({ error: "Corps de requête JSON invalide." }, { status: 400 });
  }

  if (messages.length === 0) {
    return Response.json({ error: "Aucun message fourni." }, { status: 400 });
  }

  const payload = {
    model: OLLAMA_MODEL,
    stream: true,
    messages: [{ role: "system", content: SYSTEM_PROMPT }, ...messages],
    options: { temperature: TEMPERATURE, num_ctx: NUM_CTX },
  };

  let upstream: Response;
  try {
    upstream = await fetch(`${OLLAMA_BASE_URL}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      // Propagation de l'annulation client (bouton "Stop") jusqu'à Ollama
      signal: req.signal,
    });
  } catch {
    return Response.json(
      {
        error:
          `Serveur d'inférence injoignable sur ${OLLAMA_BASE_URL}. ` +
          "Vérifie qu'Ollama tourne et que OLLAMA_BASE_URL est correct.",
      },
      { status: 502 },
    );
  }

  if (!upstream.ok || !upstream.body) {
    const detail = await upstream.text().catch(() => "");
    return Response.json(
      {
        error:
          `Le serveur d'inférence a renvoyé une erreur (${upstream.status}). ` +
          (detail.includes("not found")
            ? `Le modèle « ${OLLAMA_MODEL} » est introuvable. Vérifie le nom avec « ollama list ».`
            : detail.slice(0, 300)),
      },
      { status: 502 },
    );
  }

  // On relaie tel quel le flux NDJSON d'Ollama vers le client.
  return new Response(upstream.body, {
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}
