import express from "express";
import multer from "multer";
import dotenv from "dotenv";
import Replicate from "replicate";
import sharp from "sharp";
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const app = express();
const PORT = process.env.PORT || 3000;
const MODEL_ID = process.env.MODEL_ID || "bytedance/seedance-1-lite";

if (!process.env.REPLICATE_API_TOKEN) {
  console.warn("REPLICATE_API_TOKEN is not set. Add it to .env before generating videos.");
}

const replicate = new Replicate({ auth: process.env.REPLICATE_API_TOKEN });

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (file.mimetype.startsWith("image/")) cb(null, true);
    else cb(new Error("Only image files are allowed."));
  }
});

app.use(express.json({ limit: "2mb" }));
app.use(express.static(path.join(__dirname, "public")));

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

async function imageToDataUrl(buffer) {
  // Replicate accepts data URLs for small files. Compress aggressively so
  // the character reference stays below 256 KB.
  let quality = 78;
  let width = 1280;
  let output = await sharp(buffer)
    .rotate()
    .resize({ width, withoutEnlargement: true })
    .jpeg({ quality, mozjpeg: true })
    .toBuffer();

  while (output.length > 240 * 1024 && quality > 35) {
    quality -= 8;
    output = await sharp(buffer)
      .rotate()
      .resize({ width, withoutEnlargement: true })
      .jpeg({ quality, mozjpeg: true })
      .toBuffer();
  }

  if (output.length > 240 * 1024) {
    output = await sharp(buffer)
      .rotate()
      .resize({ width: 800, withoutEnlargement: true })
      .jpeg({ quality: 55, mozjpeg: true })
      .toBuffer();
  }

  return `data:image/jpeg;base64,${output.toString("base64")}`;
}

function makeScenes(prompt, seconds) {
  const total = Math.max(5, Math.min(15, Number(seconds) || 15));
  // We generate 3 x 5 sec clips for the default 15-second mode.
  // The frontend sends a prompt already structured for continuity.
  if (total <= 5) return [prompt];
  if (total <= 10) return [
    `${prompt}\nSCENE 1 of 2. First half. Establish the setting and character clearly. End naturally for a cut.`,
    `${prompt}\nSCENE 2 of 2. Continue from the same character and setting. Finish the story/punchline naturally.`
  ];
  return [
    `${prompt}\nSCENE 1 of 3 (0-5s). Establish the setting and character. Use a clear wide or medium camera shot. No ending yet.`,
    `${prompt}\nSCENE 2 of 3 (5-10s). Continue with the exact same character appearance and wardrobe. Use a medium/close shot and advance the action.`,
    `${prompt}\nSCENE 3 of 3 (10-15s). Continue seamlessly. Use a close-up/punchline shot and finish the action naturally.`
  ];
}

function normalizeOutput(output) {
  if (!output) return null;
  if (typeof output === "string") return output;
  if (Array.isArray(output)) {
    const item = output[0];
    if (typeof item === "string") return item;
    if (item?.url) return item.url();
  }
  if (output.url) return typeof output.url === "function" ? output.url() : output.url;
  return null;
}

app.post("/api/generate", upload.single("character"), async (req, res) => {
  const started = Date.now();
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "aivideo-"));

  try {
    if (!process.env.REPLICATE_API_TOKEN) {
      return res.status(500).json({ error: "REPLICATE_API_TOKEN is missing on the server." });
    }

    const userPrompt = String(req.body.prompt || "").trim();
    const seconds = Math.max(5, Math.min(15, Number(req.body.seconds || 15)));
    const aspectRatio = req.body.aspectRatio === "16:9" ? "16:9" : "9:16";
    const resolution = req.body.resolution === "480p" ? "480p" : "720p";

    if (!userPrompt) return res.status(400).json({ error: "Please enter a video prompt." });
    if (!req.file) return res.status(400).json({ error: "Please upload a character reference image." });

    const imageDataUrl = await imageToDataUrl(req.file.buffer);
    const scenes = makeScenes(userPrompt, seconds);
    const outputs = [];

    for (let i = 0; i < scenes.length; i++) {
      const input = {
        prompt: scenes[i],
        image: imageDataUrl,
        duration: 5,
        resolution,
        aspect_ratio: aspectRatio,
        fps: 24,
        camera_fixed: false
      };

      const prediction = await replicate.predictions.create({
        model: MODEL_ID,
        input
      });

      let result = prediction;
      while (!["succeeded", "failed", "canceled"].includes(result.status)) {
        await sleep(2500);
        result = await replicate.predictions.get(result.id);
      }

      if (result.status !== "succeeded") {
        throw new Error(result.error || `Scene ${i + 1} failed.`);
      }

      const url = normalizeOutput(result.output);
      if (!url) throw new Error(`Scene ${i + 1} returned no video URL.`);

      outputs.push(url);
    }

    // Return all scene URLs. The browser can play them as a playlist.
    // This avoids server-side ffmpeg and works well on Render's web service.
    res.json({
      ok: true,
      model: MODEL_ID,
      duration: seconds,
      scenes: outputs,
      elapsedSeconds: Math.round((Date.now() - started) / 1000)
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: err?.message || "Video generation failed." });
  } finally {
    setTimeout(() => fs.rm(tempDir, { recursive: true, force: true }).catch(() => {}), 1000);
  }
});

app.get("/api/health", (_req, res) => {
  res.json({
    ok: true,
    provider: "Replicate",
    model: MODEL_ID,
    tokenConfigured: Boolean(process.env.REPLICATE_API_TOKEN)
  });
});

app.use((err, _req, res, _next) => {
  console.error(err);
  res.status(400).json({ error: err.message || "Request failed." });
});

app.listen(PORT, () => {
  console.log(`AI Video Generator running at http://localhost:${PORT}`);
});
