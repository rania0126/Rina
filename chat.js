// Fonction serveur (Vercel). Les clés IA vivent ICI, dans les variables d'environnement Vercel, jamais dans le HTML.
const SYSTEM = "Tu es RINA, une assistante claire, chaleureuse et précise. Réponds dans la langue de l'utilisateur (français par défaut).";

const providers = [
  { url: "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions", key: process.env.GEMINI_KEY, model: process.env.GEMINI_MODEL || "gemini-3.5-flash-lite" },
  { url: "https://api.groq.com/openai/v1/chat/completions", key: process.env.GROQ_KEY, model: process.env.GROQ_MODEL || "llama-3.3-70b-versatile" },
  { url: "https://api.mistral.ai/v1/chat/completions", key: process.env.MISTRAL_KEY, model: process.env.MISTRAL_MODEL || "mistral-small-latest" },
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
  const messages = [
    { role: "system", content: SYSTEM },
    ...(req.body?.messages || []).slice(-30).map(m => ({
      role: m.role === "assistant" ? "assistant" : "user",
      content: String(m.content).slice(0, 6000),
    })),
  ];

  // 3) Limite dépassée (429) ou panne : on passe au fournisseur suivant
  for (const p of providers) {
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
