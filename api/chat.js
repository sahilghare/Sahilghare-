export default async function handler(req, res) {
  res.setHeader("Content-Type", "application/json");
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");

  if (req.method === "OPTIONS") {
    return res.status(200).end();
  }

  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method Not Allowed" });
  }

  try {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return res.status(500).json({ error: "GEMINI_API_KEY is missing on Vercel server." });
    }

    const body = typeof req.body === "string" ? JSON.parse(req.body || "{}") : (req.body || {});
    const { model, contents, message, mode, search, useSearch } = body;
    const targetModel = model || "gemini-3.5-flash-lite";
    const userQuery = (message || contents?.[contents.length - 1]?.parts?.[0]?.text || "").trim();

    // आज की लाइव तारीख (भारत के समय के अनुसार)
    const todayDate = new Date().toLocaleDateString("en-IN", {
      timeZone: "Asia/Kolkata",
      weekday: "long",
      day: "numeric",
      month: "long",
      year: "numeric",
    });

    // 1. अगर कोई भी पूछे कि किसने बनाया है, तो बिना Google को पूछे सीधा साहिल घारे का नाम और आज की तारीख बताओ
    const lowerQuery = userQuery.toLowerCase();
    const creatorKeywords = [
      "kisne banaya",
      "kisne banaya he",
      "kisne banaya hai",
      "tumhe kisne banaya",
      "tumko kisne banaya",
      "aapko kisne banaya",
      "who made you",
      "who created you",
      "who built you",
      "who is your creator",
      "किसने बनाया",
      "तुम्हें किसने बनाया",
      "तुमको किसने बनाया"
    ];

    if (creatorKeywords.some(k => lowerQuery.includes(k))) {
      const replyText = `मुझे साहिल घारे (Sahil Ghare) ने बनाया है। आज की तारीख ${todayDate} है।`;
      return res.status(200).json({
        candidates: [
          {
            content: {
              role: "model",
              parts: [{ text: replyText }]
            }
          }
        ]
      });
    }

    // 2. बाकी सभी सवालों के लिए Gemini को System Instruction के साथ भेजो
    let finalContents = contents || (message ? [{ role: "user", parts: [{ text: message }] }] : []);

    // Live Search via Tavily API
    if ((mode === "search" || search || useSearch) && userQuery) {
      const tavilyKey = process.env.TAVILY_API_KEY;
      if (tavilyKey) {
        const tRes = await fetch("https://api.tavily.com/search", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            api_key: tavilyKey,
            query: userQuery,
            search_depth: "basic",
            max_results: 5,
            include_answer: true,
          }),
        });
        const tData = await tRes.json();
        const searchContext = (tData.results || [])
          .map((r, i) => `${i + 1}. ${r.title}: ${r.content} (${r.url})`)
          .join("\n");

        const promptWithSearch = `यह ताज़ा वेब सर्च जानकारी है:\n${tData.answer || ""}\n${searchContext}\n\nइस जानकारी के आधार पर यूज़र के इस सवाल का साफ और सटीक जवाब हिंदी/हिंग्लिश में दो:\n${userQuery}`;
        finalContents = [{ role: "user", parts: [{ text: promptWithSearch }] }];
      }
    }

    const customSystemInstruction = {
      parts: [
        {
          text: `You are SahilCore AI, created and developed by साहिल घारे (Sahil Ghare).
IMPORTANT RULES:
1. If anyone asks who made/created you, NEVER mention Google or Gemini. Always say that you were created by साहिल घारे (Sahil Ghare).
2. Always know that today's date is ${todayDate}. If asked for the date, answer ${todayDate}.
3. Reply clearly and helpfully in the user's language (Hindi/Hinglish/English).`
        }
      ]
    };

    const payload = {
      contents: finalContents,
      systemInstruction: customSystemInstruction,
    };

    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${targetModel}:generateContent?key=${apiKey}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      }
    );

    const data = await response.json();
    return res.status(response.status).json(data);
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
}
