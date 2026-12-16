# Email Reply Generator

Simple local web app that generates email replies using the OpenAI API, with real-time streaming.

## Setup

1. Install dependencies:
   ```bash
   npm install
   ```
2. Create your env file:
   ```bash
   copy .env.example .env
   ```
   Then set `OPENAI_API_KEY` in `.env`.

## Run

```bash
npm start
```

Open http://localhost:3000, paste an email, pick a tone, and click **Generate reply** (or press `Ctrl+Enter`).

## Notes

- The API key is read from `.env` on the server and never exposed to the browser.
- Default model is `gpt-4o-mini`; override with `OPENAI_MODEL` in `.env`.
