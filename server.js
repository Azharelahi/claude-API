import "dotenv/config";
import express from "express";
import OpenAI from "openai";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const port = process.env.PORT || 3000;

app.use(express.json({ limit: "1mb" }));
app.use(express.static(path.join(__dirname, "public")));

app.post("/api/generate", async (req, res) => {
  const { email, tone, instructions } = req.body || {};
  if (!email || typeof email !== "string" || !email.trim()) {
    return res.status(400).json({ error: "Email text is required." });
  }
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey || apiKey === "your_api_key_here") {
    return res.status(500).json({ error: "Missing OPENAI_API_KEY on the server. Add your real key to the .env file and restart the server." });
  }

  const model = process.env.OPENAI_MODEL || "gpt-4o-mini";
  const system = [
    "You are an assistant that drafts clear, professional email replies.",
    "Write only the reply email (no preamble, no analysis).",
    "Match the sender's language. Be concise but complete.",
    "Preserve any names, dates, or commitments mentioned in the original email.",
    "If key information is missing, include a short, polite placeholder like [details]."
  ].join(" ");

  const userParts = [
    `Tone: ${tone || "professional"}.`,
    instructions && String(instructions).trim()
      ? `Additional instructions: ${String(instructions).trim()}`
      : null,
    "Original email:",
    email.trim()
  ].filter(Boolean);

  // Send SSE headers immediately so the client never hangs waiting for headers.
  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");
  res.setHeader("X-Accel-Buffering", "no");
  res.flushHeaders?.();
  res.write(": connected\n\n");

  const ac = new AbortController();
  let closed = false;
  req.on("close", () => {
    closed = true;
    ac.abort();
  });
//Azhar has build this API
  const send = (payload) => {
    if (!closed && !res.writableEnded) {
      res.write(`data: ${JSON.stringify(payload)}\n\n`);
    }
  };

  const heartbeat = setInterval(() => {
    if (!res.writableEnded) res.write(": ping\n\n");
  }, 15000);

  const hardTimeout = setTimeout(() => {
    if (!closed && !res.writableEnded) {
      console.error("Generate error: hard timeout waiting for OpenAI");
      send({ error: "Timed out waiting for OpenAI. Check your OPENAI_API_KEY, model name, account credits, and internet connection." });
      res.end();
      ac.abort();
    }
  }, 60000);

  try {
    const client = new OpenAI({
      apiKey,
      timeout: 45000,
      maxRetries: 1
    });

    const stream = await client.chat.completions.create(
      {
        model,
        messages: [
          { role: "system", content: system },
          { role: "user", content: userParts.join("\n\n") }
        ],
        stream: true,
        max_tokens: 800
      },
      { signal: ac.signal }
    );

    for await (const chunk of stream) {
      if (closed) break;
      const text = chunk.choices?.[0]?.delta?.content || "";
      if (text) send({ text });
    }

    if (!closed && !res.writableEnded) {
      send({ done: true });
      res.end();
    }
  } catch (err) {
    if (closed || ac.signal.aborted) return;
    const message =
      err?.error?.message ||
      err?.response?.data?.error?.message ||
      err?.message ||
      "Failed to generate reply.";
    console.error("Generate error:", message);
    send({ error: message });
    if (!res.writableEnded) res.end();
  } finally {
    clearTimeout(heartbeat);
    clearTimeout(hardTimeout);
  }
});

app.get("/api/health", (_req, res) => {
  res.json({
    ok: true,
    hasKey: !!process.env.OPENAI_API_KEY && process.env.OPENAI_API_KEY !== "your_api_key_here",
    model: process.env.OPENAI_MODEL || "gpt-4o-mini"
  });
});

app.listen(port, () => {
  console.log(`Email Reply Generator running at http://localhost:${port}`);
  console.log(`Model: ${process.env.OPENAI_MODEL || "gpt-4o-mini"}`);
  console.log(`API key configured: ${!!process.env.OPENAI_API_KEY && process.env.OPENAI_API_KEY !== "your_api_key_here"}`);
});
