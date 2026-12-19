function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store"
    }
  });
}

async function handleHistory(request, env) {
  if (!env.QUOTE_HISTORY) {
    return json({ error: "QUOTE_HISTORY KV binding is missing from this deployment." }, 503);
  }

  if (request.method === "GET") {
    const listed = await env.QUOTE_HISTORY.list({ prefix: "quote:", limit: 1000 });
    const records = (await Promise.all(listed.keys.map((key) =>
      env.QUOTE_HISTORY.get(key.name, "json")
    ))).filter(Boolean);
    records.sort((a, b) => b.date.localeCompare(a.date));
    return json({ records });
  }

  if (request.method === "POST") {
    let body;
    try {
      body = await request.json();
    } catch {
      return json({ error: "Invalid JSON." }, 400);
    }

    const { date, quote, author = "", type = "daily" } = body || {};
    if (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
        typeof quote !== "string" || !quote.trim() || quote.length > 1000 ||
        typeof author !== "string" || author.length > 200 ||
        !["daily", "manual", "scheduled"].includes(type)) {
      return json({ error: "Invalid quote record." }, 400);
    }

    const key = "quote:" + date;
    const existing = await env.QUOTE_HISTORY.get(key);
    if (!existing) {
      await env.QUOTE_HISTORY.put(key, JSON.stringify({
        date,
        quote: quote.trim(),
        author: author.trim(),
        type
      }));
    }
    return json({ saved: !existing });
  }

  return json({ error: "Method not allowed." }, 405);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/api/quote-history") {
      try {
        return await handleHistory(request, env);
      } catch (error) {
        return json({ error: "Quote history request failed.", detail: error.message }, 500);
      }
    }
    return env.ASSETS.fetch(request);
  }
};
