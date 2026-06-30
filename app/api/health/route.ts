export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const OLLAMA_BASE_URL = process.env.OLLAMA_BASE_URL ?? "http://localhost:11434";
const OLLAMA_MODEL = process.env.OLLAMA_MODEL ?? "phi3.5-financial";

export async function GET() {
  try {
    const res = await fetch(`${OLLAMA_BASE_URL}/api/tags`, { cache: "no-store" });
    if (!res.ok) {
      return Response.json(
        { online: false, model: OLLAMA_MODEL, error: `Ollama HTTP ${res.status}` },
        { status: 200 },
      );
    }
    const data = await res.json();
    const names: string[] = (data?.models ?? []).map((m: { name: string }) => m.name);
    // Correspondance tolérante (avec ou sans tag :latest)
    const modelReady = names.some(
      (n) => n === OLLAMA_MODEL || n.split(":")[0] === OLLAMA_MODEL.split(":")[0],
    );
    return Response.json({
      online: true,
      model: OLLAMA_MODEL,
      modelReady,
      available: names,
      baseUrl: OLLAMA_BASE_URL,
    });
  } catch {
    return Response.json(
      { online: false, model: OLLAMA_MODEL, baseUrl: OLLAMA_BASE_URL, error: "unreachable" },
      { status: 200 },
    );
  }
}
