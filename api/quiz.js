// api/quiz.js
// Vercel serverless function. Runs on the server, so the API key never
// reaches the browser. Deployed automatically by Vercel because it lives
// in the /api folder — no extra config needed.
//
// Uses Google's Gemini API (gemini-2.5-flash), which has a genuine free
// tier — no credit card required. Get a key at https://aistudio.google.com/apikey

module.exports = async (req, res) => {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    res.status(500).json({ error: 'GEMINI_API_KEY is not set on the server' });
    return;
  }

  try {
    const { image, mediaType, count } = req.body || {};

    if (!image || !mediaType || !count) {
      res.status(400).json({ error: 'Missing image, mediaType, or count in request body' });
      return;
    }

    const prompt = `You are a study assistant. You are shown a photo of someone's notes, a textbook page, or a whiteboard.
Identify the general topic, then write exactly ${count} quiz questions that test understanding of the material shown (mix of multiple-choice and short-answer, favor multiple-choice).
Respond with ONLY valid JSON, no markdown fences, no preamble, matching this exact shape:
{
  "topic": "short topic name, 2-6 words",
  "questions": [
    {
      "type": "mcq",
      "question": "question text",
      "options": ["option A text", "option B text", "option C text", "option D text"],
      "correctIndex": 0,
      "explanation": "one short sentence explaining the answer"
    },
    {
      "type": "short",
      "question": "question text",
      "answer": "concise correct answer",
      "explanation": "one short sentence explaining the answer"
    }
  ]
}
Keep every question and explanation concise. If the image is unreadable or contains no study material, set "topic" to "Unreadable image" and return an empty questions array.`;

    const geminiRes = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${apiKey}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [
            {
              parts: [
                { inline_data: { mime_type: mediaType, data: image } },
                { text: prompt }
              ]
            }
          ],
          generationConfig: {
            responseMimeType: 'application/json'
          }
        })
      }
    );

    const data = await geminiRes.json();

    if (!geminiRes.ok) {
      res.status(geminiRes.status).json({ error: data });
      return;
    }

    const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!text) {
      res.status(502).json({ error: 'No text returned from Gemini', raw: data });
      return;
    }

    let parsed;
    try {
      parsed = JSON.parse(text);
    } catch (parseErr) {
      res.status(502).json({ error: 'Gemini returned non-JSON text', raw: text });
      return;
    }

    if (!parsed.questions || !Array.isArray(parsed.questions)) {
      res.status(502).json({ error: 'Malformed quiz shape from Gemini', raw: parsed });
      return;
    }

    // Return the parsed quiz object directly — the frontend uses it as-is.
    res.status(200).json(parsed);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server error calling Gemini API' });
  }
};
