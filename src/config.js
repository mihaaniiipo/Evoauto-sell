require("dotenv").config();

function required(name) {
  const value = process.env[name];
  if (!value || value.startsWith("PUT_")) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

const config = {
  token: required("DISCORD_TOKEN"),
  clientId: required("CLIENT_ID"),
  guildId: process.env.GUILD_ID && !process.env.GUILD_ID.startsWith("PUT_")
    ? process.env.GUILD_ID : "",
  adminChannelId: required("ADMIN_CHANNEL_ID"),
  adminRoleId: process.env.ADMIN_ROLE_ID && !process.env.ADMIN_ROLE_ID.startsWith("PUT_")
    ? process.env.ADMIN_ROLE_ID : "",
  ratePerB: Number(process.env.RATE_PER_B || 11),
  minSellMillions: Number(process.env.MIN_SELL_MILLIONS || 500),
  maxSellBillions: Number(process.env.MAX_SELL_BILLIONS || 5),
  recipientIgn: process.env.RECIPIENT_IGN || "evowho",
  dbPath: process.env.DB_PATH || "./data/autosell.sqlite"
};

if (!Number.isFinite(config.ratePerB) || config.ratePerB <= 0) {
  throw new Error("RATE_PER_B must be a positive number.");
}
if (!Number.isInteger(config.minSellMillions) || config.minSellMillions < 1) {
  throw new Error("MIN_SELL_MILLIONS must be a positive whole number.");
}
if (!Number.isInteger(config.maxSellBillions) || config.maxSellBillions < 1) {
  throw new Error("MAX_SELL_BILLIONS must be a positive whole number.");
}
if (config.minSellMillions > config.maxSellBillions * 1000) {
  throw new Error("Minimum sell amount cannot exceed maximum sell amount.");
}

module.exports = config;
