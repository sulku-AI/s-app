# Yayınlamadan önce sorulacaklar

Taslaktır, gönderilmedi. Göndermeden önce oku; köşeli parantezleri doldur.

## Google (Antigravity ve Gemini)
Yer: https://discuss.ai.google.dev/c/antigravity/64 (herkese açık forum; e-posta ya da hesap bilgisi yazma)

**Title:** Open-source desktop client using `agy acp` and a Gemini app local MCP connector: is this allowed?

I'm building an open-source macOS app for managing coding projects. I'd like to confirm that its design follows your terms before I publish it.

1. **Antigravity.** The app starts the user's own, unmodified `agy` binary through `agy acp`. Users sign in through Google's own flow. The app never reads, stores or forwards OAuth tokens. It shows the quota that `agy` reports. Some users may add more than one Google account that they own and pay for, each in its own `--gemini-dir`. Is this allowed, including the multiple accounts?
2. **Gemini app.** The Gemini Mac app can add the app as a Local MCP server. The user writes every message in Gemini; the app never sends prompts to Gemini. Gemini can start a coding task in the app, then call a tool that waits up to 20 seconds at a time for the result. Is this an acceptable use of Local MCP? Is Local MCP on Mac supported in all countries?
3. **Direct integration.** Is there, or will there be, a supported way for a third-party app to use a subscriber's Gemini app limits, as ACP does for Antigravity?
4. **Names and logos.** May the app show the Gemini and Antigravity names and icons to label the user's accounts?

## Anthropic (Claude)
Yer: https://www.anthropic.com/contact-sales

**Subject:** Open-source app that runs the user's own Claude Code binary

I'm building an open-source macOS app that gives Claude Code a graphical interface. It starts the user's own installed, unmodified `claude` binary in stream-json mode. Users sign in through Claude Code itself with their own subscription. The app never collects, stores or forwards credentials, and requests do not pass through any server of mine.

1. Your legal page says users may sign in to the unmodified Claude Code binary with their own subscription, and also that third-party developers may not offer Claude.ai login. Which applies to this app? Do I need approval before I publish it?
2. The app can start sign-in for a second Claude account that the user owns, using a separate `CLAUDE_CONFIG_DIR`. Is that allowed?
3. The app can run several Claude Code sessions in a project and pass their reports to a coordinating session. Is that allowed on a subscription?
4. May I show the Claude name and icon to label the user's account, and say that the app "runs Claude Code"?
