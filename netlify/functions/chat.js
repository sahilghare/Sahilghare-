export async function handler(event) {
  const headers = {
    "Content-Type": "application/json",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
  };

  if (event.httpMethod === "OPTIONS") {
    return { statusCode: 200, headers, body: "" };
  }

  if (event.httpMethod !== "POST") {
    return { statusCode: 405, headers, body: JSON.stringify({ error: "Method Not Allowed" }) };
  }

  try {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return {
        statusCode: 500,
        headers,
        body: JSON.stringify({ error: "GEMINI_API_KEY is missing on Netlify server." }),
      };
    }

    const { model, contents, systemInstruction, message, mode, search, useSearch } = JSON.parse(event.body || "{}");
    const targetModel = model || "gemini-3.5-flash-lite";
    const userQuery = message || contents?.[contents.length - 1]?.parts?.[0]?.text || "";

    let finalContents = contents || (message ? [{ role: "user", parts: [{ text: message }] }] : []);

    // Live Search via Tavily API (Free tier)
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

    const payload = { contents: finalContents };
    if (systemInstruction) {
      payload.systemInstruction = systemInstruction;
    }

    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${targetModel}:generateContent?key=${apiKey}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      }
    );

    const data = await response.json();
    return {
      statusCode: response.status,
      headers,
      body: JSON.stringify(data),
    };
  } catch (err) {
    return {
      statusCode: 500,
      headers,
      body: JSON.stringify({ error: err.message }),
    };
  }
}
