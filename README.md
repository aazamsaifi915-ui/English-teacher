# AI Video Generator — HTML + Node.js

A mobile-first web app that accepts a character reference image and a prompt, then generates 5-second AI video scenes through Replicate's official `bytedance/seedance-1-lite` model.

## Features

- Mobile-first UI for iPhone
- Character reference upload
- Realistic live-action prompt workflow
- 5 / 10 / 15 second modes
- 9:16 or 16:9
- 480p or 720p
- Generates 1, 2, or 3 scenes
- Scene preview and save/open links
- API key stays on the Node.js server, not in browser code

## 1. Install

```bash
npm install
```

## 2. Add your Replicate token

Copy `.env.example` to `.env`:

```env
REPLICATE_API_TOKEN=your_replicate_token_here
PORT=3000
MODEL_ID=bytedance/seedance-1-lite
```

Get the token from your Replicate account. Do NOT put it in `public/index.html`.

## 3. Run

```bash
npm start
```

Open:

```text
http://localhost:3000
```

## How it works

The server compresses the uploaded character image into a small JPEG data URL and sends it to the video model. For a 15-second request, the app creates three 5-second generations and returns them as separate scenes.

Important: this project does not train its own video model. It is your own web app/interface using a hosted AI video model through an API. Video generation is billed by the provider.

## Deployment

Deploy the Node.js project to a Node-compatible host such as Render.

Build/Install command:

```bash
npm install
```

Start command:

```bash
npm start
```

Add `REPLICATE_API_TOKEN` as a secret/environment variable in the host dashboard.

## Notes

- AI-generated dialogue/lip-sync is not guaranteed to be exact with every generation.
- The uploaded character reference helps guide appearance but does not guarantee perfect identity preservation.
- For production, add authentication, rate limits, job queues, persistent storage, and a database.
