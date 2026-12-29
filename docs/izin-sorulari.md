# Google'a ve Anthropic'e sorular

Taslaktır, hiçbiri gönderilmedi.

## 1. Google, kişisel kullanım (şimdi)
Google bu tür sorular için e-posta adresi vermiyor. Yer: https://discuss.ai.google.dev/c/antigravity/64 (herkese açık forum).

**Title:** Is my personal Mac app okay to use with Antigravity and the Gemini app?

Hi everyone,

I've been building a small Mac app for myself. I pay for both Google AI and Claude, and I got tired of juggling separate windows and terminals, so I wanted one place to run my coding projects. It's only on my own computer and nobody else uses it. I like using Gemini and I don't want to break a rule by accident and lose my account, so I'd rather ask first.

Here's what it does, and what I'm unsure about:

1. **Antigravity.** My app starts the official `agy` program through `agy acp`, without changing it. I sign in through Google's own page, and the app never reads or stores my tokens. From the docs I think this is fine, but is it? I may also add a second Google account. Both are mine and I pay for both, and each would have its own `--gemini-dir`. Is that okay too?
2. **Gemini app.** I'd like Gemini to act as my project lead. I add my app to the Gemini Mac app as a Local MCP server and write every message myself. My app never sends prompts to Gemini. Gemini can start a coding task in my app, then call a tool that waits up to 20 seconds at a time for the result. Is that an okay way to use Local MCP? And is Local MCP on Mac available in every country? I'm in Turkey.
3. **Using my Gemini plan directly.** I saw the pilot that lets Google AI Ultra work in a few listed coding apps. Is there a way, now or planned, for a personal app like mine to use my Gemini app limits, the way ACP works for Antigravity?

If any of this isn't allowed, just tell me and I'll change it. Thanks a lot for your time!

## 2. Google, yayınlamadan önce eklenecekler
I'm thinking about sharing the app as open source. Does anything in your answers change if other people use it with their own accounts? And may I show the Gemini and Antigravity names and icons, just to label which account is which?

## 3. Anthropic, yayınlamadan önce
Yer: https://www.anthropic.com/contact-sales

**Subject:** Can I share an open-source app that runs people's own Claude Code?

Hi,

I built a Mac app for myself that puts a friendlier face on Claude Code, and I'm thinking about sharing it as open source. Before I do, I'd like to make sure you're okay with how it works.

The app starts the `claude` program that's already installed on the person's computer, unmodified, in stream-json mode. They sign in through Claude Code itself with their own subscription. The app never collects, stores or passes on their login, and nothing goes through a server of mine.

I have four questions:

1. Your legal page says people may sign in to the unmodified Claude Code binary with their own subscription. It also says third-party developers may not offer Claude.ai login. Which one applies to my app, and do I need your approval before I publish it?
2. The app can start sign-in for a second Claude account that the same person owns, using a separate `CLAUDE_CONFIG_DIR`. Is that allowed?
3. It can run several Claude Code sessions in one project and pass their reports to a session that coordinates them. Is that okay on a subscription?
4. May I show the Claude name and icon to label the person's account, and say that the app "runs Claude Code"?

If something needs to change, I'm happy to change it. Thank you!
