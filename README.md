# 🤖 AI Career Assistant — Telegram Bot

> A production-ready Telegram bot that acts as your **personal AI recruiter + career coach**. Analyzes your resume against a job description using **NVIDIA Llama 3.1 70B** (free AI), then stays in a persistent chat session for follow-up questions.

---

## ✨ Features

- 📊 **Match Score** out of 10
- 🎯 **ATS Compatibility** percentage
- ✅ / ❌ **Matching & Missing Skills**
- 🧑‍⚖️ **Recruiter Decision** — YES / MAYBE / NO with reason
- 💡 **Actionable Suggestions** specific to your resume
- ✨ **Rewritten Resume Bullet** — upgrades your weakest line
- 💬 **Persistent Chat Mode** — ask follow-up questions after analysis
- 📁 Accepts **typed text**, **.PDF**, or **.TXT** for both resume and JD

---

## ⚡ Setup (under 5 minutes)

### 1. Clone & install
```bash
git clone https://github.com/ashutosh231/Resume-Bot.git
cd Resume-Bot
npm install
```

### 2. Configure environment
```bash
cp .env.example .env
```
Open `.env` and fill in:
```env
BOT_TOKEN=your_telegram_bot_token    # From @BotFather on Telegram
NVIDIA_API_KEY=nvapi-xxxxxxxxxxxx    # From build.nvidia.com (free)
```

### 3. Run
```bash
node index.js
```

---

## 🗣️ Bot Flow

```
/start
  → Step 1: Send resume (text or PDF/TXT)
  → Step 2: Send job description (text or PDF/TXT)
  → Full AI analysis shown

After analysis:
  [ 💬 Ask More ]  [ 🔄 Re-Analyze ]  [ 👋 End Session ]

Keep chatting:
  → "How do I fix my missing skills?"
  → "Write a cover letter for this JD"
  → "Rewrite my project description"
  → "Am I fit for a frontend role?"
```

---

## 🎮 Commands

| Command | Action |
|---|---|
| `/start` | Start new session (reset resume + JD) |
| `/analyze` | Re-run full analysis on current data |
| `/help` | Show example questions |
| `/end` | End session and clear data |

---

## 📊 Sample Output

```
📊 Match Score: 7/10
🎯 ATS Compatibility: 68%

✅ Matching Skills:
- Node.js, REST APIs, MongoDB, Git

❌ Missing Skills:
- TypeScript, Docker, AWS, Redis

🧑‍⚖️ Recruiter Decision: MAYBE
> Strong backend skills but missing cloud/DevOps experience required for this role.

💡 Actionable Suggestions:
- Add a TypeScript project to GitHub in the next 2 weeks
- Complete AWS Cloud Practitioner (free tier available)
- Quantify your project impact (users, uptime, requests/sec)

✨ Rewritten Resume Bullet:
_Original:_ "Worked on a booking app"
_Improved:_ "Built full-stack movie booking platform handling 500+ concurrent users with React, Node.js, MongoDB, and Razorpay — reduced page load by 40%"
```

---

## 🛠️ Tech Stack

| Package | Purpose |
|---|---|
| `node-telegram-bot-api` | Telegram polling + messaging |
| `axios` | NVIDIA AI API calls |
| `unpdf` | PDF text extraction |
| `dotenv` | Environment variable loading |
| `meta/llama-3.1-70b-instruct` | Free AI model via NVIDIA NIM |

---

## 🔑 Getting API Keys

**Telegram Bot Token:**
1. Open Telegram → search **@BotFather**
2. Send `/newbot` → follow prompts
3. Copy the token

**NVIDIA API Key (free):**
1. Go to [build.nvidia.com](https://build.nvidia.com/meta/llama-3_1-70b-instruct)
2. Click **"Get API Key"** — sign up free
3. Key starts with `nvapi-...`

---

## ⚠️ Common Issues

| Error | Fix |
|---|---|
| `409 Conflict` | Two bot instances running — run `pkill -9 -f "node index.js"` then restart |
| `401 Unauthorized` | Wrong NVIDIA API key in `.env` |
| PDF failed to extract | Use a text-selectable PDF, or paste text directly |
| Bot not responding | Wrong `BOT_TOKEN` — verify with @BotFather |
