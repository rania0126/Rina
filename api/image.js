// Génération d'images (Pollinations). Clé facultative POLLINATIONS_KEY dans Vercel.
export default async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", process.env.ALLOWED_ORIGIN || "*");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "POST") return res.status(405).end();

  const idToken = (req.headers.authorization || "").replace("Bearer ", "");
  const check = await fetch(
    `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${process.env.FIREBASE_API_KEY}`,
    { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ idToken }) }
  );
  if (!check.ok) return res.status(401).json({ error: "non connecté" });

  const prompt = String(req.body?.prompt || "").slice(0, 500);
  if (!prompt) return res.status(400).json({ error: "prompt vide" });
  const key = process.env.POLLINATIONS_KEY ? `&key=${process.env.POLLINATIONS_KEY}` : "";
  const q = encodeURIComponent(prompt);
  const urls = [
    `https://gen.pollinations.ai/image/${q}?width=1024&height=1024&nologo=true${key}`,
    `https://image.pollinations.ai/prompt/${q}?width=1024&height=1024&nologo=true${key}`,
  ];
  for (const u of urls) {
    try {
      const r = await fetch(u);
      if (!r.ok) { console.log("Image échec", r.status, (await r.text()).slice(0, 200)); continue; }
      const type = r.headers.get("content-type") || "image/jpeg";
      if (!type.startsWith("image/")) continue;
      const buf = Buffer.from(await r.arrayBuffer());
      return res.status(200).json({ image: `data:${type};base64,${buf.toString("base64")}` });
    } catch (e) { console.log("Image erreur", e.message); }
  }
  res.status(502).json({ error: "génération d'image indisponible" });
}
