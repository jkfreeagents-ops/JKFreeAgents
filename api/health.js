// Vercel serverless function, reachable at /api/health.
// Placeholder to confirm the /api directory is wired up correctly;
// feature endpoints (bid submission, auction resolution, email
// notifications) will live alongside this file.
export default function handler(req, res) {
  res.status(200).json({ ok: true })
}
