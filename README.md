# 🤖 AI Resume Analyzer — Telegram Bot

Analyzes your resume against a job description using OpenAI and returns a match score, matched/missing skills, suggestions, and the best-fit role.

---

## ⚡ Setup (under 5 minutes)

### 1. Install dependencies
```bash
npm install
```

### 2. Configure environment variables
Copy `.env.example` to `.env` and fill in your keys:
```bash
cp .env.example .env
```

```env
BOT_TOKEN=your_telegram_bot_token_here      # From @BotFather on Telegram
OPENAI_API_KEY=your_openai_api_key_here     # From platform.openai.com
```

### 3. Run the bot
```bash
node index.js
```

---

## 🗣️ Bot Flow

1. Open Telegram → search your bot → send `/start`
2. **Step 1** — Paste your resume text
3. **Step 2** — Paste the job description
4. Get instant AI analysis ✅

---

## 📊 Sample Output

```
**Match Score:** 7/10

**Matching Skills:**
- Node.js
- REST APIs
- MongoDB

**Missing Skills:**
- Kubernetes
- TypeScript

**Suggestions:**
- Add a TypeScript project to your portfolio
- Get familiar with container orchestration

**Best Fit Role:** Backend Developer (Mid-level)
```

---

## 🛠️ Tech Stack

| Tool | Purpose |
|------|---------|
| `node-telegram-bot-api` | Telegram bot polling |
| `axios` | OpenAI API calls |
| `dotenv` | Env variable management |
| `gpt-4o-mini` | AI analysis model |
