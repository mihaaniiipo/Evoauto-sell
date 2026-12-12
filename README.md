# AutoSell DONUT — Complete Discord Bot (JavaScript)

This project contains the complete source folder for a Discord seller panel. The panel has **Sell**, **My orders**, and **Settings** buttons. There is no Website button.

## Features
- Seller profile: Minecraft IGN, Java/Bedrock edition, and public LTC receiving address.
- Sell modal with configurable minimum and maximum amount.
- Default minimum: 500M.
- Default maximum: 5B.
- Default rate: $11 per 1B.
- Private (ephemeral) reply with a command such as `/pay evowho 500M`.
- Admin review channel with Approve and Reject buttons.
- SQLite storage for profiles and orders.
- My orders page and seller DM status notifications.
- `/markpaid` records a manually completed payout and transaction ID.

## Payment safety and limitations
This bot **does not transfer Litecoin** and does not store wallet private keys or recovery phrases. Admin approval changes an order to `APPROVED_MANUAL_PAYOUT`; an authorized operator must independently verify the in-game transaction and handle any payout through a separately reviewed payment process. After payout, an authorized admin can use `/markpaid` to record the transaction ID.

A generated Minecraft command is not proof that the in-game payment occurred. The displayed USD amount is an estimate, not a live LTC quote. Test with fake data in a private Discord server first. Real-money and crypto workflows should be reviewed and supervised by an adult/qualified operator.

## Requirements
- Node.js 20 or newer
- Discord application and bot
- Discord server where the bot can send messages, embeds, and use application commands

## Run locally on Windows
1. Download and extract this ZIP.
2. Install Node.js 20+ from https://nodejs.org/
3. Copy `.env.example` and rename the copy to `.env`.
4. Fill in the Discord IDs and bot token in `.env`.
5. Open PowerShell in this folder.
6. Run:
   ```powershell
   npm install
   npm start
   ```
7. In your Discord server, run `/autosell` as a Discord administrator.

## Discord setup
In Discord Developer Portal:
1. Create an application and add a Bot.
2. Copy the bot token into `DISCORD_TOKEN`.
3. Copy Application ID into `CLIENT_ID`.
4. Invite the bot using OAuth2 URL Generator with `bot` and `applications.commands` scopes.
5. Give it View Channels, Send Messages, Embed Links and Use Application Commands permissions.
6. Enable Developer Mode in Discord, then right-click your test server, admin channel, and admin role to copy their IDs.
7. Add those IDs to `.env`.

Set `GUILD_ID` to your test server ID for faster command registration. If left blank, commands are registered globally and may take longer to appear.

## Environment variables
See `.env.example`. Important values:
- `ADMIN_CHANNEL_ID`: private channel where staff review requests.
- `ADMIN_ROLE_ID`: optional staff role allowed to approve/reject and mark paid. If omitted, Discord Administrator permission is required.
- `RECIPIENT_IGN`: fixed Minecraft receiving IGN, default `evowho`.
- `DB_PATH`: SQLite database path.

## Render deployment
Use a **Background Worker**, not a Static Site:
- Build command: `npm install`
- Start command: `npm start`

Add the `.env.example` values as Render environment variables. If using SQLite on Render, attach a persistent disk and set `DB_PATH` to a path on that disk, such as `/var/data/autosell.sqlite`. Without persistent storage, database data can be lost on redeploy/restart.

## Commands
- `/autosell` — post the panel (Discord Administrator only).
- `/markpaid order_id transaction_id` — record a manually completed payout (authorized admin only).

## Project structure
```text
AutoSell-DONUT/
├── src/
│   ├── index.js
│   ├── config.js
│   └── database.js
├── data/
├── .env.example
├── .gitignore
├── package.json
└── README.md
```
