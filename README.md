# 🤖 AI Resume Analyzer — Telegram Bot

> A production-ready Telegram bot that analyzes your resume against any job description using **NVIDIA Llama 3.1 70B** (free AI) and returns a structured match report instantly.

---

## 📌 Table of Contents
1. [What does this bot do?](#what-does-this-bot-do)
2. [How does it work? (Big Picture)](#how-does-it-work-big-picture)
3. [Tech Stack](#tech-stack)
4. [Project Structure](#project-structure)
5. [Code Walkthrough](#code-walkthrough)
6. [Setup from Scratch](#setup-from-scratch)
7. [Environment Variables](#environment-variables)
8. [Bot Flow (Step by Step)](#bot-flow-step-by-step)
9. [Sample Output](#sample-output)
10. [Error Handling](#error-handling)
11. [Common Issues & Fixes](#common-issues--fixes)

---

## What does this bot do?

You send your **resume** and a **job description (JD)** to a Telegram bot.  
The bot uses an AI model to compare them and replies with:

| Output | Example |
|---|---|
| 📊 Match Score | `7/10` |
| ✅ Matching Skills | Node.js, MongoDB, REST APIs |
| ❌ Missing Skills | TypeScript, Kubernetes, AWS |
| 💡 Suggestions | "Add a TypeScript project to your portfolio" |
| 🎯 Best Fit Role | Backend Developer (Mid-level) |

You can send the resume and JD either as **plain text** or as a **PDF / TXT file**.

---

## How does it work? (Big Picture)

```
You (Telegram)
     │
     │  Send /start
     │  Send Resume (text or PDF)
     │  Send JD (text or PDF)
     ▼
Telegram Bot API
     │
     │  Delivers messages to your Node.js server
     ▼
index.js (your bot server)
     │
     ├── Reads resume text (or extracts text from PDF/TXT file)
     ├── Reads JD text (or extracts text from PDF/TXT file)
     │
     │  Sends prompt to NVIDIA AI
     ▼
NVIDIA NIM API (meta/llama-3.1-70b-instruct)
     │
     │  Returns structured analysis
     ▼
index.js formats and sends result back
     │
     ▼
You see the analysis in Telegram 🎉
```

---

## Tech Stack

| Package | What it does |
|---|---|
| `node-telegram-bot-api` | Connects your code to Telegram — sends/receives messages |
| `axios` | Makes HTTP requests to the NVIDIA AI API |
| `unpdf` | Extracts text from uploaded PDF files |
| `dotenv` | Loads secret keys from `.env` file |
| **NVIDIA NIM API** | Free AI endpoint — `meta/llama-3.1-70b-instruct` model |

**Runtime:** Node.js (v18+) with ES Modules (`"type": "module"` in `package.json`)

---

## Project Structure

```
ai-bot/
├── index.js          ← Main bot file (all logic lives here)
├── .env              ← Your secret keys (NOT pushed to GitHub)
├── .env.example      ← Template showing what keys are needed
├── .gitignore        ← Tells Git what to ignore (node_modules, .env)
├── package.json      ← Project metadata + dependency list
├── package-lock.json ← Exact dependency versions (auto-generated)
└── README.md         ← This file
```

---

## Code Walkthrough

### `index.js` — All logic in one file, explained section by section

#### 1. Imports
```js
import TelegramBot from "node-telegram-bot-api"; // Telegram bot engine
import axios from "axios";                        // HTTP requests
import dotenv from "dotenv";                      // Load .env file
import { getDocumentProxy, extractText } from "unpdf"; // PDF reader
```

#### 2. Bot Setup
```js
dotenv.config(); // Load BOT_TOKEN and NVIDIA_API_KEY from .env

const bot = new TelegramBot(process.env.BOT_TOKEN, { polling: true });
//   ↑ polling: true means the bot keeps checking Telegram for new messages
```

**Polling** means your server repeatedly asks Telegram:  
*"Any new messages for me?"* — every second, automatically.  
(Alternative is webhooks, but polling is simpler for local dev & hackathons.)

#### 3. User State (In-memory)
```js
const userState = {};
// userState[chatId] = { step: "awaiting_resume" | "awaiting_jd" | null, resume: "...", jd: "..." }
```

Each user is tracked by their unique `chatId`.  
The bot remembers **where** the user is in the process.  
No database needed — data lives in RAM (resets when bot restarts).

#### 4. `/start` Command Handler
```js
bot.onText(/\/start/, (msg) => {
  const chatId = msg.chat.id;
  resetUser(chatId);                        // Clear any previous session
  userState[chatId].step = "awaiting_resume"; // Set state to Step 1
  bot.sendMessage(chatId, "Welcome! Send your resume...");
});
```

#### 5. `handleInput()` — The State Machine
This shared function handles both text messages AND file uploads:

```
User sends input
       │
       ▼
Is step = "awaiting_resume"?
       │ Yes → Save resume, set step = "awaiting_jd", ask for JD
       │
       ▼
Is step = "awaiting_jd"?
       │ Yes → Save JD, call NVIDIA API, send result, reset user
```

#### 6. Text Message Handler
```js
bot.on("message", async (msg) => {
  if (msg.document) return; // Let the file handler deal with files
  const text = msg.text?.trim();
  if (!text || text.startsWith("/")) return; // Ignore commands

  await handleInput(chatId, text); // Pass to state machine
});
```

#### 7. File (Document) Handler
```js
bot.on("message", async (msg) => {
  if (!msg.document) return; // Only handle files here

  // 1. Download file from Telegram servers
  // 2. Extract text (PDF → unpdf, TXT → direct read)
  // 3. Pass extracted text to handleInput() — same flow as typing
});
```

**How file download works:**
```
User uploads file
       │
       ▼
bot.getFile(fileId) → gets file_path on Telegram's servers
       │
       ▼
Download: https://api.telegram.org/file/bot<TOKEN>/<file_path>
       │
       ▼
Buffer → PDF? use unpdf → extract text
         TXT? read as UTF-8 string
```

#### 8. `analyzeWithNvidia()` — The AI Call
```js
const response = await axios.post(
  "https://integrate.api.nvidia.com/v1/chat/completions",
  {
    model: "meta/llama-3.1-70b-instruct",
    messages: [{ role: "user", content: prompt }],
    temperature: 0.4,   // Lower = more consistent/focused output
    max_tokens: 600,    // Max length of AI response
  },
  {
    headers: { Authorization: `Bearer ${process.env.NVIDIA_API_KEY}` },
    timeout: 30000,     // 30 second timeout
  }
);
```

**The prompt** instructs the AI to respond in a specific Markdown format so the bot can send it cleanly to Telegram.

---

## Setup from Scratch

### Step 1 — Get a Telegram Bot Token
1. Open Telegram → search **@BotFather**
2. Send `/newbot`
3. Choose a name (e.g. `AI Resume Analyzer`) and username (e.g. `@resume_analyzer_123_bot`)
4. BotFather gives you a token like: `8569781865:AAGbskt...`
5. Save it — this is your `BOT_TOKEN`

### Step 2 — Get a free NVIDIA API Key
1. Go to [build.nvidia.com](https://build.nvidia.com/meta/llama-3_1-70b-instruct)
2. Click **"Get API Key"** (top right) — sign up for free
3. Copy the key — it starts with `nvapi-...`
4. This is your `NVIDIA_API_KEY`

### Step 3 — Install and Run
```bash
# Clone the repo
git clone https://github.com/ashutosh231/Resume-Bot.git
cd Resume-Bot

# Install dependencies
npm install

# Set up environment
cp .env.example .env
# Now open .env and paste your BOT_TOKEN and NVIDIA_API_KEY

# Start the bot
node index.js
```

You should see:
```
🤖 AI Resume Analyzer running with NVIDIA Llama 3.1 70B...
📁 Supports: text input | PDF upload | TXT upload
```

---

## Environment Variables

| Variable | Where to get it | Example |
|---|---|---|
| `BOT_TOKEN` | @BotFather on Telegram | `8569781865:AAGbsk...` |
| `NVIDIA_API_KEY` | build.nvidia.com | `nvapi-u_Ahgs...` |

> ⚠️ **Never commit your `.env` file.** It's in `.gitignore` and must stay private.

---

## Bot Flow (Step by Step)

```
User: /start
Bot:  👋 Welcome! Step 1: Send your resume (text or PDF/TXT file)

User: [pastes resume text OR uploads resume.pdf]
Bot:  ✅ Resume received! Step 2: Now send the Job Description

User: [pastes JD text OR uploads jd.pdf]
Bot:  ⏳ Analyzing with NVIDIA Llama 3.1...

Bot:  **Match Score:** 7/10
      **Matching Skills:** Node.js, REST APIs, MongoDB...
      **Missing Skills:** TypeScript, Docker...
      **Suggestions:** Learn TypeScript...
      **Best Fit Role:** Backend Developer (Mid-level)

Bot:  🔄 Send /start to analyze another resume.
```

---

## Sample Output

```
**Match Score:** 7/10

**Matching Skills:**
- Node.js
- REST APIs
- MongoDB
- Git

**Missing Skills:**
- TypeScript
- PostgreSQL
- Docker / Kubernetes
- AWS Services

**Suggestions:**
- Add a TypeScript project to your portfolio
- Explore AWS Free Tier and deploy a project
- Familiarize yourself with Docker basics

**Best Fit Role:** Backend Developer (Mid-level) at a product startup
```

---

## Error Handling

| Scenario | What the bot says |
|---|---|
| Invalid NVIDIA API key | `⚠️ Invalid NVIDIA API key. Check your .env file.` |
| NVIDIA rate limit hit | `⚠️ NVIDIA rate limit hit. Please wait and try again.` |
| PDF can't be parsed | `⚠️ Couldn't extract text. Please paste text directly.` |
| Unsupported file type | `⚠️ Unsupported file type. Please send a PDF or TXT file.` |
| General API failure | `⚠️ Something went wrong. Please try again with /start.` |

---

## Common Issues & Fixes

| Error | Cause | Fix |
|---|---|---|
| `409 Conflict` | Two instances of the bot running | Run `pkill -9 -f "node index.js"` then restart |
| `401 Unauthorized` | Wrong NVIDIA API key | Check `.env` — key must start with `nvapi-` |
| `Failed to read file` | Corrupted or image-only PDF | Try a text-selectable PDF, or paste the text directly |
| Bot not responding | `BOT_TOKEN` is wrong | Double-check with @BotFather |
| `polling_error` in logs | Temporary Telegram outage | Usually auto-recovers in seconds |
