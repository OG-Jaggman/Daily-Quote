function hashString(value) {
  let hash = 0;
  for (let i = 0; i < value.length; i++) {
    hash = ((hash << 5) - hash) + value.charCodeAt(i);
    hash |= 0;
  }
  return Math.abs(hash);
}

function localDateString() {
  // The site uses Eastern Time for the daily quote, regardless of visitor location.
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).formatToParts(new Date());
  const values = {};
  parts.forEach(function (part) {
    if (part.type !== "literal") values[part.type] = part.value;
  });
  return values.year + "-" + values.month + "-" + values.day;
}

async function loadQuote() {
  const quoteEl = document.getElementById("quote");
  const dateEl = document.getElementById("quoteDate");
  if (!quoteEl) return;

  try {
    const res = await fetch("/quotes.json", { cache: "no-store" });
    if (!res.ok) throw new Error("Could not load quotes.");

    const data = await res.json();
    const now = new Date();
    const today = localDateString();
    const scheduled = data.scheduledManualQuote;
    const scheduledStart = scheduled?.start ? new Date(scheduled.start) : null;
    const scheduledEnd = scheduled?.end ? new Date(scheduled.end) : null;

    // A scheduled quote is active from its start time (inclusive)
    // until its end time (exclusive).
    const scheduledIsValid =
      scheduled &&
      typeof scheduled.quote === "string" &&
      scheduled.quote.trim() &&
      scheduledStart &&
      scheduledEnd &&
      !Number.isNaN(scheduledStart.getTime()) &&
      !Number.isNaN(scheduledEnd.getTime()) &&
      scheduledEnd > scheduledStart;

    let quote = "";
    let author = "";
    let quoteType = "daily";

    if (scheduledIsValid && now >= scheduledStart && now < scheduledEnd) {
      quote = scheduled.quote.trim();
      author = typeof scheduled.author === "string" ? scheduled.author.trim() : "";
      quoteType = "scheduled";
    } else {
      // Once a scheduled quote has ended, behave as though manualQuote
      // has been reset to null and resume automatic daily quotes.
      const scheduleHasEnded = scheduledIsValid && now >= scheduledEnd;
      const manual = scheduleHasEnded ? null : data.manualQuote;

      if (manual && typeof manual.quote === "string" && manual.quote.trim()) {
        quote = manual.quote.trim();
        author = typeof manual.author === "string" ? manual.author.trim() : "";
        quoteType = "manual";
      } else {
        const quotes = Array.isArray(data.quotes) ? data.quotes : [];
        if (!quotes.length) {
          quoteEl.textContent = "No quote today.";
          if (dateEl) dateEl.textContent = today;
          return;
        }

        const index = hashString(today) % quotes.length;
        const item = quotes[index];
        quote = typeof item === "string" ? item : item.quote;
        author = typeof item === "object" && item.author ? item.author : "";
      }
    }

    quoteEl.textContent = author ? `${quote} — ${author}` : quote;
    fetch("/api/quote-history", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ date: today, quote, author, type: quoteType })
    }).catch(function () {});

    if (dateEl) {
      dateEl.textContent = quoteType === "scheduled"
        ? "Special quote"
        : quoteType === "manual"
          ? "Manual quote"
          : "Daily quote for " + today;
    }
  } catch (err) {
    quoteEl.textContent = "Could not load today’s quote.";
    if (dateEl) dateEl.textContent = "Try refreshing the page.";
  }
}

function loadClock() {
  const timeEl = document.getElementById("timeNow");
  const dateEl = document.getElementById("dateNow");
  if (!timeEl && !dateEl) return;

  function updateClock() {
    const now = new Date();
    if (timeEl) {
      timeEl.textContent = now.toLocaleTimeString([], {
        hour: "numeric",
        minute: "2-digit",
        second: "2-digit"
      });
    }
    if (dateEl) {
      dateEl.textContent = now.toLocaleDateString([], {
        weekday: "long",
        year: "numeric",
        month: "long",
        day: "numeric"
      });
    }
  }

  updateClock();
  setInterval(updateClock, 1000);
}

window.addEventListener("DOMContentLoaded", function () {
  loadQuote();
  loadClock();
});
