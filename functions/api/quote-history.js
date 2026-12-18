function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" }
  });
}

export async function onRequestGet({ env }) {
  if (!env.QUOTE_HISTORY) return json({ error: "Quote history storage is not configured." }, 503);

  const listed = await env.QUOTE_HISTORY.list({ prefix: "quote:", limit: 500 });
  const records = await Promise.all(listed.keys.map(async (key) => {
    const value = await env.QUOTE_HISTORY.get(key.name, "json");
    return value;
  }));

  records.sort((a, b) => b.date.localeCompare(a.date));
  return json({ records });
}

export async function onRequestPost({ request, env }) {
  if (!env.QUOTE_HISTORY) return json({ error: "Quote history storage is not configured." }, 503);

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
