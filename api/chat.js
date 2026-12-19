// Fonction serveur (Vercel). Les clés IA vivent ICI, dans les variables d'environnement Vercel, jamais dans le HTML.
const SYSTEM = "Tu es RINA, une assistante claire, chaleureuse et précise. Réponds dans la langue de l'utilisateur (français par défaut). Tu peux lire les images et documents que l'utilisateur joint. Quand on te demande du code, mets-le dans des blocs ``` avec le nom du langage. Quand on te demande un document (lettre, rapport, CV, cours…), rédige-le en Markdown propre (titres #, listes -) : le site le convertit en PDF ou Word téléchargeable. Quand on te demande de créer une image, un dessin ou une illustration, écris une courte phrase puis ajoute exactement une balise [[image: description détaillée en anglais]].";

const providers = [
  { url: "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions", key: process.env.GEMINI_KEY, model: process.env.GEMINI_MODEL || "gemini-3.5-flash-lite", vision: true },
  { url: "https://api.groq.com/openai/v1/chat/completions", key: process.env.GROQ_KEY, model: process.env.GROQ_MODEL || "llama-3.3-70b-versatile" },
  { url: "https://api.mistral.ai/v1/chat/completions", key: process.env.MISTRAL_KEY, model: process.env.MISTRAL_MODEL || "mistral-small-latest", vision: true },
].filter(p => p.key);

export default async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", process.env.ALLOWED_ORIGIN || "*");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "POST") return res.status(405).end();

  // 1) Seuls les utilisateurs connectés à RINA peuvent consommer tes quotas
  const idToken = (req.headers.authorization || "").replace("Bearer ", "");
  const check = await fetch(
    `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${process.env.FIREBASE_API_KEY}`,
    { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ idToken }) }
  );
  if (!check.ok) return res.status(401).json({ error: "non connecté" });

  // 2) Historique complet renvoyé à chaque appel : changer d'IA est invisible
  const clean = c => Array.isArray(c)
    ? c.slice(0, 4).map(p => p.type === "image_url" && String(p.image_url?.url).startsWith("data:image/")
        ? { type: "image_url", image_url: { url: p.image_url.url } }
        : { type: "text", text: String(p.text || "").slice(0, 40000) })
    : String(c).slice(0, 40000);
  const history = (req.body?.messages || []).slice(-30).map(m => ({ role: m.role === "assistant" ? "assistant" : "user", content: clean(m.content) }));
  const hasImage = history.some(m => Array.isArray(m.content));
  const messages = [{ role: "system", content: SYSTEM }, ...history];

  // 3) Limite dépassée (429) ou panne : on passe au fournisseur suivant
  for (const p of providers.filter(p => !hasImage || p.vision)) {
    try {
      const r = await fetch(p.url, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${p.key}` },
        body: JSON.stringify({ model: p.model, messages }),
      });
      if (!r.ok) { console.log("Échec", p.model, r.status, (await r.text()).slice(0, 300)); continue; }
      const d = await r.json();
      const reply = d.choices?.[0]?.message?.content;
      if (reply) return res.status(200).json({ reply });
    } catch (e) { /* suivant */ }
  }
  res.status(503).json({ error: "tous les fournisseurs sont saturés" });
}
