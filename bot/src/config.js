function list(value) {
  return String(value ?? '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
}

function pairs(value) {
  const result = {};
  for (const entry of list(value)) {
    const [key, id] = entry.split('=').map((part) => part?.trim());
    if (key && id) result[key] = id;
  }
  return result;
}

function number(value, fallback) {
  const parsed = Number.parseInt(String(value ?? ''), 10);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function bool(value, fallback = true) {
  if (value === undefined || value === null || value === '') return fallback;
  return !['false', '0', 'non', 'no', 'off'].includes(String(value).toLowerCase());
}

export const config = {
  token: process.env.DISCORD_TOKEN?.trim() || null,
  guildId: process.env.GUILD_ID?.trim() || null,
  categoryName: process.env.LOG_CATEGORY_NAME?.trim() || 'Salon Logs',
  viewRoleIds: list(process.env.LOG_VIEW_ROLE_IDS),
  ignoredChannelIds: list(process.env.IGNORED_CHANNEL_IDS),
  channelOverrides: pairs(process.env.LOG_CHANNEL_OVERRIDES),

  useWebhooks: bool(process.env.WEBHOOK_MODE, true),
  webhookName: process.env.LOG_WEBHOOK_NAME?.trim() || 'Astra Logs',
  webhookAvatar: process.env.LOG_WEBHOOK_AVATAR?.trim() || null,

  logBots: bool(process.env.LOG_BOTS, true),
  messageCacheSize: number(process.env.MESSAGE_CACHE_SIZE, 3000),

  webhookPort: process.env.WEBHOOK_PORT ? number(process.env.WEBHOOK_PORT, null) : null,
  webhookSecret: process.env.WEBHOOK_SECRET?.trim() || null,
  forwardWebhookUrl: process.env.FORWARD_WEBHOOK_URL?.trim() || null,
};
