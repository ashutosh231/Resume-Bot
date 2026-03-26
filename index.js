import TelegramBot from "node-telegram-bot-api";
import axios from "axios";
import dotenv from "dotenv";
import { getDocumentProxy, extractText } from "unpdf";
import http from "http";

// ─── Health-check server (required by Render free Web Service) ────────────────
// Render expects an open port — this tiny server satisfies that requirement
http.createServer((_, res) => res.end("Bot is alive!"))
  .listen(process.env.PORT || 3000);

dotenv.config();

// ─── Global crash guards ──────────────────────────────────────────────────────
// Prevents unhandled promises from killing the process
process.on("unhandledRejection", (reason) => {
  console.error("[UnhandledRejection]", reason?.message || reason);
});
process.on("uncaughtException", (err) => {
  console.error("[UncaughtException]", err.message);
});

// ─── Bot Setup ───────────────────────────────────────────────────────────────
const bot = new TelegramBot(process.env.BOT_TOKEN, { polling: true });

// ─── NVIDIA NIM Config ───────────────────────────────────────────────────────
const NVIDIA_API_URL = "https://integrate.api.nvidia.com/v1/chat/completions";
const NVIDIA_MODEL   = "meta/llama-3.1-70b-instruct";

// ─── In-memory user state ────────────────────────────────────────────────────
const userState = {};

function initUser(chatId) {
  userState[chatId] = { step: "awaiting_resume", resume: null, jd: null, lastAnalysis: null };
}

function hasFullContext(chatId) {
  return userState[chatId]?.resume && userState[chatId]?.jd;
}

// ─── Helper: safe sendMessage (plain text fallback) ───────────────────────────
async function safeSend(chatId, text, opts = {}) {
  try {
    await bot.sendMessage(chatId, text, opts);
  } catch (_) {
    // If Markdown parse fails, resend as plain text
    try { await bot.sendMessage(chatId, text); } catch (__) {}
  }
}

// ─── Inline keyboard shown after analysis + every chat reply ─────────────────
const sessionButtons = {
  reply_markup: {
    inline_keyboard: [[
      { text: "💬 Ask More",    callback_data: "ask_more"    },
      { text: "🔄 Re-Analyze",  callback_data: "re_analyze"  },
      { text: "👋 End Session", callback_data: "end_session" },
    ]],
  },
};

function sendSessionButtons(chatId) {
  bot.sendMessage(chatId, "💬 What would you like to do next?", sessionButtons)
    .catch(() => {});
}

// ─── PDF / TXT Extractor ──────────────────────────────────────────────────────
async function extractTextFromFile(fileId, mimeType, fileName) {
  const fileInfo = await bot.getFile(fileId);
  const fileUrl  = `https://api.telegram.org/file/bot${process.env.BOT_TOKEN}/${fileInfo.file_path}`;
  const response = await axios.get(fileUrl, { responseType: "arraybuffer" });
  const buffer   = Buffer.from(response.data);
  const ext      = fileName?.split(".").pop()?.toLowerCase();

  if (mimeType === "application/pdf" || ext === "pdf") {
    const pdf      = await getDocumentProxy(new Uint8Array(buffer));
    const { text } = await extractText(pdf, { mergePages: true });
    return text?.trim();
  }
  if (mimeType === "text/plain" || ext === "txt" || ext === "md") {
    return buffer.toString("utf-8").trim();
  }
  return null;
}

// ─── /start → restart session ─────────────────────────────────────────────────
bot.onText(/\/start/, (msg) => {
  const chatId = msg.chat.id;
  initUser(chatId);
  safeSend(chatId,
    `👋 *Welcome to AI Career Assistant!*\n\n` +
    `I'm your personal AI recruiter + career coach.\n\n` +
    `Here's what I can do:\n` +
    `📊 Analyze resume vs job description\n` +
    `🎯 Score ATS compatibility\n` +
    `🧑‍⚖️ Give a recruiter decision\n` +
    `💡 Answer follow-up career questions\n` +
    `✨ Rewrite your resume bullets\n\n` +
    `*Step 1 of 2:* Send your *resume* (paste text or upload PDF/TXT).`,
    { parse_mode: "Markdown" }
  );
});

// ─── /analyze → redo analysis ────────────────────────────────────────────────
bot.onText(/\/analyze/, async (msg) => {
  const chatId = msg.chat.id;
  if (!hasFullContext(chatId)) {
    return safeSend(chatId, "⚠️ No resume or job description found. Please send /start to begin.");
  }
  await safeSend(chatId, "🔄 *Re-running full analysis...*", { parse_mode: "Markdown" });
  const result = await analyzeWithNvidia(userState[chatId].resume, userState[chatId].jd);
  userState[chatId].lastAnalysis = result;
  userState[chatId].step = "chat";
  await safeSend(chatId, result, { parse_mode: "Markdown" });
  sendSessionButtons(chatId);
});

// ─── /help → show example questions ──────────────────────────────────────────
bot.onText(/\/help/, (msg) => {
  safeSend(msg.chat.id,
    `*🤖 AI Career Assistant — What you can ask:*\n\n` +
    `After your initial analysis, try:\n\n` +
    `💼 _"How can I improve my resume?"_\n` +
    `🧠 _"What skills should I learn next?"_\n` +
    `🏢 _"Am I a good fit for a frontend role?"_\n` +
    `✍️ _"Rewrite my project description"_\n` +
    `📈 _"How do I increase my ATS score?"_\n` +
    `📝 _"Write a cover letter for this JD"_\n\n` +
    `*Commands:*\n` +
    `/start — restart with new resume + JD\n` +
    `/analyze — re-run analysis on current data\n` +
    `/help — show this menu\n` +
    `/end — end this session`,
    { parse_mode: "Markdown" }
  );
});

// ─── /end → close session gracefully ─────────────────────────────────────────
bot.onText(/\/end/, (msg) => {
  const chatId = msg.chat.id;
  userState[chatId] = null;
  safeSend(chatId, "👋 Session ended!\n\nYour data has been cleared. Send /start anytime to begin a new analysis. 🚀");
});

// ─── Shared Input Handler ─────────────────────────────────────────────────────
async function handleInput(chatId, text) {
  if (!userState[chatId] || userState[chatId].step === null) {
    initUser(chatId);
    safeSend(chatId, "📄 *Send your resume* — paste text or upload a PDF/TXT file.", { parse_mode: "Markdown" });
    return;
  }

  const state = userState[chatId];

  // Step 1: Save resume
  if (state.step === "awaiting_resume") {
    state.resume = text;
    state.step   = "awaiting_jd";
    safeSend(chatId,
      "✅ *Resume saved!*\n\n*Step 2 of 2:* Now send the *Job Description* (paste text or upload PDF/TXT).",
      { parse_mode: "Markdown" }
    );
    return;
  }

  // Step 2: Save JD → analyze → enter chat mode
  if (state.step === "awaiting_jd") {
    state.jd   = text;
    state.step = "analyzing";

    await safeSend(chatId, "⏳ *Analyzing... Your AI recruiter is reviewing your profile.*", { parse_mode: "Markdown" });

    const result = await analyzeWithNvidia(state.resume, state.jd);
    state.lastAnalysis = result;
    state.step = "chat";

    await safeSend(chatId, result, { parse_mode: "Markdown" });
    sendSessionButtons(chatId);
    return;
  }

  // Chat mode: answer follow-up questions
  if (state.step === "chat") {
    await safeSend(chatId, "💭 Thinking...");

    const reply = await chatWithNvidia(state.resume, state.jd, state.lastAnalysis, text);
    state.lastAnalysis = reply;

    await safeSend(chatId, reply, { parse_mode: "Markdown" });
    sendSessionButtons(chatId);
  }
}

// ─── Text Message Handler ─────────────────────────────────────────────────────
bot.on("message", async (msg) => {
  const chatId = msg.chat.id;
  if (msg.document) return;
  const text = msg.text?.trim();
  if (!text || text.startsWith("/")) return;
  await handleInput(chatId, text);
});

// ─── File (Document) Handler ──────────────────────────────────────────────────
bot.on("message", async (msg) => {
  if (!msg.document) return;
  const chatId = msg.chat.id;
  const { file_id, mime_type, file_name } = msg.document;
  const ext = file_name?.split(".").pop()?.toLowerCase();

  if (userState[chatId]?.step === "chat") {
    return safeSend(chatId, "💬 You're in chat mode! Type your question or use /analyze to re-run with a new file.");
  }

  if (!["pdf","txt","md"].includes(ext) && mime_type !== "application/pdf" && mime_type !== "text/plain") {
    return safeSend(chatId, "⚠️ Unsupported file. Please send a PDF or TXT file.");
  }

  try {
    await safeSend(chatId, "📂 *Reading your file...*", { parse_mode: "Markdown" });
    const extractedText = await extractTextFromFile(file_id, mime_type, file_name);
    if (!extractedText || extractedText.length < 20) {
      return safeSend(chatId, "⚠️ Couldn't extract text. Please paste the content directly.");
    }
    await handleInput(chatId, extractedText);
  } catch (err) {
    console.error("File extraction error:", err.message);
    safeSend(chatId, "⚠️ Failed to read file. Please paste the text directly.");
  }
});

// ─── Inline Button Handler ────────────────────────────────────────────────────
bot.on("callback_query", async (query) => {
  const chatId = query.message.chat.id;
  const action = query.data;

  // Acknowledge tap — wrapped: query IDs expire after ~60s
  try { await bot.answerCallbackQuery(query.id); } catch (_) {}

  try {
    if (action === "ask_more") {
      safeSend(chatId,
        "💬 *Go ahead — ask me anything!*\n\n_e.g. \"Rewrite my summary\", \"How do I improve my ATS score?\"_",
        { parse_mode: "Markdown" }
      );
    }

    else if (action === "re_analyze") {
      if (!hasFullContext(chatId)) {
        return safeSend(chatId, "⚠️ No resume/JD found. Send /start to begin.");
      }
      await safeSend(chatId, "🔄 *Re-running full analysis...*", { parse_mode: "Markdown" });
      const result = await analyzeWithNvidia(userState[chatId].resume, userState[chatId].jd);
      userState[chatId].lastAnalysis = result;
      userState[chatId].step = "chat";
      await safeSend(chatId, result, { parse_mode: "Markdown" });
      sendSessionButtons(chatId);
    }

    else if (action === "end_session") {
      userState[chatId] = null;
      safeSend(chatId, "👋 Session ended!\n\nYour data has been cleared. Send /start anytime to begin a new analysis. 🚀");
    }
  } catch (err) {
    console.error("callback_query handler error:", err.message);
  }
});

// ─── Full Analysis Prompt ─────────────────────────────────────────────────────
async function analyzeWithNvidia(resume, jd) {
  const systemPrompt = `You are a senior technical recruiter and career coach with 15+ years at top tech companies.
You evaluate resumes with precision, depth, and honesty. You know ATS systems inside out.
You give specific, actionable feedback based on the actual content — never generic.
Your output must follow the EXACT format given. No extra commentary outside the format.`;

  const userPrompt = `
Analyze this resume against the job description.

RESUME:
"""
${resume}
"""

JOB DESCRIPTION:
"""
${jd}
"""

Respond using EXACTLY this Markdown format:

📊 *Match Score:* X/10
🎯 *ATS Compatibility:* XX%

✅ *Matching Skills:*
- skill1
- skill2

❌ *Missing Skills:*
- skill1
- skill2

🧑‍⚖️ *Recruiter Decision:* YES / MAYBE / NO
> 1-2 sentence reason specific to this resume and JD.

💡 *Actionable Suggestions:*
- Specific suggestion 1
- Specific suggestion 2
- Specific suggestion 3

✨ *Rewritten Resume Bullet:*
_Original:_ "weakest bullet from resume"
_Improved:_ "achievement-focused rewrite with numbers and impact"
`.trim();

  return await callNvidia(systemPrompt, userPrompt, 900);
}

// ─── Chat / Follow-up Prompt ──────────────────────────────────────────────────
async function chatWithNvidia(resume, jd, lastAnalysis, userQuestion) {
  const systemPrompt = `You are an expert AI career assistant and technical recruiter.
You have full context of the user's resume and the job description they are targeting.
Answer questions specifically using their resume and JD — never give generic advice.
Be direct, practical, and concise.

FORMATTING RULES (strict):
- Use Telegram Markdown: *bold*, _italic_, bullet points with -
- NEVER use === or --- as section dividers
- Use emojis at the start of section headers (e.g. 💡 *Suggestions:*)
- Keep paragraphs short (2-3 lines max)
- If rewriting content, format as:
  _Original:_ "..."
  _Improved:_ "..."`;

  const userPrompt = `
Here is the user's context:

RESUME:
"""
${resume}
"""

JOB DESCRIPTION:
"""
${jd}
"""

PREVIOUS ANALYSIS:
"""
${lastAnalysis || "Not available yet."}
"""

USER'S QUESTION:
"${userQuestion}"

Answer specifically and helpfully based on their actual resume and JD. Use Markdown formatting.
`.trim();

  return await callNvidia(systemPrompt, userPrompt, 700);
}

// ─── Core NVIDIA API Call ─────────────────────────────────────────────────────
async function callNvidia(systemPrompt, userPrompt, maxTokens = 700) {
  try {
    const response = await axios.post(
      NVIDIA_API_URL,
      {
        model:    NVIDIA_MODEL,
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user",   content: userPrompt   },
        ],
        temperature: 0.35,
        max_tokens:  maxTokens,
      },
      {
        headers: {
          Authorization: `Bearer ${process.env.NVIDIA_API_KEY}`,
          "Content-Type": "application/json",
        },
        timeout: 45000,
      }
    );
    return response.data.choices[0].message.content.trim();
  } catch (err) {
    const status = err.response?.status;
    if (status === 401) return "⚠️ Invalid NVIDIA API key. Check your .env file.";
    if (status === 429) return "⚠️ Rate limit hit. Please wait a moment and try again.";
    if (status === 500) return "⚠️ NVIDIA server error. Try again shortly.";
    console.error("NVIDIA API error:", err.response?.data || err.message);
    return "⚠️ Something went wrong. Please try again.";
  }
}

// ─── Polling Error Handler ────────────────────────────────────────────────────
bot.on("polling_error", (err) => {
  console.error("Polling error:", err.message);
});

console.log("🤖 AI Career Assistant — NVIDIA Llama 3.1 70B");
console.log("💬 Persistent chat mode enabled");
console.log("📁 Supports: text | PDF | TXT");