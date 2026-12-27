// Vercel function: keeps the API key on the server.
module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });
  const { GROQ_API_KEY, GROQ_MODEL } = process.env;
  if (!GROQ_API_KEY) return res.status(500).json({ error: 'Set GROQ_API_KEY in Vercel, then redeploy.' });
  const { messages, tools } = req.body || {};
  if (!Array.isArray(messages)) return res.status(400).json({ error: 'No messages' });
  if (messages.length > 40 || JSON.stringify(req.body).length > 40000) return res.status(413).json({ error: 'That request is too long. Reload and try something shorter.' });
  try {
    const r = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + GROQ_API_KEY },
      body: JSON.stringify({ model: GROQ_MODEL || 'openai/gpt-oss-120b', messages, tools, max_completion_tokens: 2048 })
    });
    const data = await r.json();
    if (!r.ok) return res.status(r.status).json({ error: data.error?.message || 'AI request failed' });
    res.status(200).json(data.choices[0].message);
  } catch (e) {
    res.status(502).json({ error: 'Could not reach the AI service' });
  }
};
