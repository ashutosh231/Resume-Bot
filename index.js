import TelegramBot from "node-telegram-bot-api";
import axios from "axios";
import dotenv from "dotenv";
import { getDocumentProxy, extractText } from "unpdf";


dotenv.config();

// ─── Bot Setup ──────────────────────────────────────────────────────────────
const bot = new TelegramBot(process.env.BOT_TOKEN, { polling: true });

// ─── NVIDIA NIM Config ──────────────────────────────────────────────────────
const NVIDIA_API_URL = "https://integrate.api.nvidia.com/v1/chat/completions";
const NVIDIA_MODEL = "meta/llama-3.1-70b-instruct";

// ─── In-memory user state ───────────────────────────────────────────────────
const userState = {};

function resetUser(chatId) {
  userState[chatId] = { step: null, resume: null, jd: null };
}

// ─── File text extractor ────────────────────────────────────────────────────
async function extractTextFromFile(fileId, mimeType, fileName) {
  const fileInfo = await bot.getFile(fileId);
  const fileUrl = `https://api.telegram.org/file/bot${process.env.BOT_TOKEN}/${fileInfo.file_path}`;

  const response = await axios.get(fileUrl, { responseType: "arraybuffer" });
  const buffer = Buffer.from(response.data);

  const ext = fileName?.split(".").pop()?.toLowerCase();

  if (mimeType === "application/pdf" || ext === "pdf") {
    const pdf = await getDocumentProxy(new Uint8Array(buffer));
    const { text } = await extractText(pdf, { mergePages: true });
    return text?.trim();
  }

  if (
    mimeType === "text/plain" ||
    ext === "txt" ||
    ext === "md" ||
    ext === "doc"
  ) {
    return buffer.toString("utf-8").trim();
  }

  return null; // unsupported format
}

// ─── /start command ─────────────────────────────────────────────────────────
bot.onText(/\/start/, (msg) => {
  const chatId = msg.chat.id;
  resetUser(chatId);
  userState[chatId].step = "awaiting_resume";

  bot.sendMessage(
    chatId,
    `👋 *Welcome to AI Resume Analyzer\\!*\n\n` +
      `I'll compare your resume with a job description and give you:\n` +
      `• 📊 Match score \\(out of 10\\)\n` +
      `• ✅ Matching skills\n` +
      `• ❌ Missing skills\n` +
      `• 💡 Suggestions\n` +
      `• 🎯 Best fit role\n\n` +
      `_Powered by NVIDIA Llama 3\\.1 70B_ 🟢\n\n` +
      `*Step 1:* Send your resume \\— paste text *or upload a file* \\(PDF / TXT\\)\\.`,
    { parse_mode: "MarkdownV2" }
  );
});

// ─── Shared input handler (text or file) ────────────────────────────────────
async function handleInput(chatId, text) {
  if (!userState[chatId] || userState[chatId].step === null) {
    resetUser(chatId);
    userState[chatId].step = "awaiting_resume";
    bot.sendMessage(
      chatId,
      "📄 *Send your resume* \\— paste text or upload a PDF / TXT file\\.",
      { parse_mode: "MarkdownV2" }
    );
    return;
  }

  const state = userState[chatId];

  // Step 1: Resume
  if (state.step === "awaiting_resume") {
    state.resume = text;
    state.step = "awaiting_jd";
    bot.sendMessage(
      chatId,
      "✅ *Resume received\\!*\n\n*Step 2:* Now send the *Job Description* \\— paste text or upload a PDF / TXT file\\.",
      { parse_mode: "MarkdownV2" }
    );
    return;
  }

  // Step 2: JD + analyze
  if (state.step === "awaiting_jd") {
    state.jd = text;
    state.step = null;

    await bot.sendMessage(chatId, "⏳ *Analyzing with NVIDIA Llama 3\\.1\\.\\.\\.*", {
      parse_mode: "MarkdownV2",
    });

    const result = await analyzeWithNvidia(state.resume, state.jd);

    try {
      await bot.sendMessage(chatId, result, { parse_mode: "Markdown" });
    } catch (_) {
      await bot.sendMessage(chatId, result);
    }

    resetUser(chatId);
    bot.sendMessage(chatId, "🔄 Send /start to analyze another resume\\.", {
      parse_mode: "MarkdownV2",
    });
  }
}

// ─── Text message handler ────────────────────────────────────────────────────
bot.on("message", async (msg) => {
  const chatId = msg.chat.id;

  // Skip if it's a document (handled below) or a command
  if (msg.document) return;
  const text = msg.text?.trim();
  if (!text || text.startsWith("/")) return;

  await handleInput(chatId, text);
});

// ─── Document (file) handler ────────────────────────────────────────────────
bot.on("message", async (msg) => {
  if (!msg.document) return;

  const chatId = msg.chat.id;
  const { file_id, mime_type, file_name } = msg.document;

  // Validate file type early
  const ext = file_name?.split(".").pop()?.toLowerCase();
  const supported = ["pdf", "txt", "md"];
  if (!supported.includes(ext) && mime_type !== "application/pdf" && mime_type !== "text/plain") {
    return bot.sendMessage(
      chatId,
      "⚠️ Unsupported file type\\. Please send a *PDF* or *TXT* file\\.",
      { parse_mode: "MarkdownV2" }
    );
  }

  try {
    await bot.sendMessage(chatId, "📂 *Reading your file\\.\\.\\.*", {
      parse_mode: "MarkdownV2",
    });

    const extractedText = await extractTextFromFile(file_id, mime_type, file_name);

    if (!extractedText || extractedText.length < 20) {
      return bot.sendMessage(
        chatId,
        "⚠️ Couldn't extract text from the file\\. Please paste the text directly instead\\.",
        { parse_mode: "MarkdownV2" }
      );
    }

    await handleInput(chatId, extractedText);
  } catch (err) {
    console.error("File extraction error:", err.message);
    bot.sendMessage(
      chatId,
      "⚠️ Failed to read file\\. Please paste the text directly\\.",
      { parse_mode: "MarkdownV2" }
    );
  }
});

// ─── NVIDIA NIM Analysis ────────────────────────────────────────────────────
async function analyzeWithNvidia(resume, jd) {
  const prompt = `
You are an expert AI recruiter and career coach.

Carefully analyze the resume against the job description below.

RESUME:
"""
${resume}
"""

JOB DESCRIPTION:
"""
${jd}
"""

Respond ONLY in this exact Markdown format (no extra commentary):

**Match Score:** X/10

**Matching Skills:**
- skill1
- skill2

**Missing Skills:**
- skill1
- skill2

**Suggestions:**
- suggestion1
- suggestion2

**Best Fit Role:** Role name here

Keep each section concise and actionable.
`.trim();

  try {
    const response = await axios.post(
      NVIDIA_API_URL,
      {
        model: NVIDIA_MODEL,
        messages: [{ role: "user", content: prompt }],
        temperature: 0.4,
        max_tokens: 600,
      },
      {
        headers: {
          Authorization: `Bearer ${process.env.NVIDIA_API_KEY}`,
          "Content-Type": "application/json",
        },
        timeout: 30000,
      }
    );

    return response.data.choices[0].message.content.trim();
  } catch (err) {
    const status = err.response?.status;
    if (status === 401) return "⚠️ Invalid NVIDIA API key. Check your .env file.";
    if (status === 429) return "⚠️ NVIDIA rate limit hit. Please wait a moment and try again.";
    if (status === 500) return "⚠️ NVIDIA server error. Try again shortly.";
    console.error("NVIDIA API error:", err.response?.data || err.message);
    return "⚠️ Something went wrong while analyzing. Please try again with /start.";
  }
}

// ─── Polling error handler ──────────────────────────────────────────────────
bot.on("polling_error", (err) => {
  console.error("Polling error:", err.message);
});

console.log("🤖 AI Resume Analyzer running with NVIDIA Llama 3.1 70B...");
console.log("📁 Supports: text input | PDF upload | TXT upload");