// ltf-whisper — transcription vocale pour La Table Familiale (onglet Stock)
// Reçoit un enregistrement audio (POST, corps brut) et renvoie {text}.

const ALLOWED = [
  /^https:\/\/([a-z0-9-]+\.)?la-table-familiale\.pages\.dev$/, // site + aperçus Cloudflare Pages
  /^http:\/\/localhost(:\d+)?$/,                                // tests en local
];
const MAX_BYTES = 8 * 1024 * 1024; // ~8 Mo, bien au-delà de 90 s de voix
// Aide Whisper à bien écrire les mots du quotidien
const PROMPT = "Liste de courses : tomates, lait, pâtes, œufs, papier toilette, huile d'olive, ciboulette, fromage blanc, sel, poivre.";

function toBase64(buf) {
  const bytes = new Uint8Array(buf);
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

export default {
  async fetch(req, env) {
    const origin = req.headers.get("Origin") || "";
    const ok = ALLOWED.some(r => r.test(origin));
    const cors = {
      "Access-Control-Allow-Origin": ok ? origin : "https://la-table-familiale.pages.dev",
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
      "Vary": "Origin",
    };
    const json = (obj, status = 200) =>
      new Response(JSON.stringify(obj), { status, headers: { ...cors, "Content-Type": "application/json" } });

    if (req.method === "OPTIONS") return new Response(null, { headers: cors });
    if (req.method === "GET") return json({ ok: true, service: "ltf-whisper" });
    if (req.method !== "POST") return json({ error: "méthode non autorisée" }, 405);
    if (!ok) return json({ error: "origine non autorisée" }, 403);

    const buf = await req.arrayBuffer();
    if (buf.byteLength < 1000) return json({ text: "" });
    if (buf.byteLength > MAX_BYTES) return json({ error: "enregistrement trop long" }, 413);

    // 1) Whisper large v3 turbo (meilleur en français) — audio en base64
    try {
      const r = await env.AI.run("@cf/openai/whisper-large-v3-turbo", {
        audio: toBase64(buf),
        language: "fr",
        task: "transcribe",
        vad_filter: true,
        initial_prompt: PROMPT,
      });
      if (r && typeof r.text === "string") return json({ text: r.text.trim(), model: "turbo" });
    } catch (e) {
      console.log("turbo KO:", e && e.message);
    }
    // 2) Secours : Whisper classique — audio en tableau d'octets
    try {
      const r = await env.AI.run("@cf/openai/whisper", { audio: [...new Uint8Array(buf)] });
      return json({ text: (r && r.text ? r.text : "").trim(), model: "whisper" });
    } catch (e) {
      return json({ error: "transcription impossible : " + (e && e.message ? e.message : "erreur inconnue") }, 502);
    }
  },
};
