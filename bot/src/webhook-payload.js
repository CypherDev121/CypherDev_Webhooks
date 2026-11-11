import { EmbedBuilder } from 'discord.js';
import { safeJson, truncate } from './utils.js';

const text = (value, max) => (typeof value === 'string' ? truncate(value, max) : null);

/**
 * Accepte deux formats :
 *  - structuré (FiveM, tes scripts) : { type, title, description, color, fields[], footer, timestamp }
 *  - libre : n'importe quel JSON, affiché dans un bloc de code
 */
export function buildWebhookEmbed(payload, headers = {}) {
  const source = text(headers['x-source'] ?? headers.source, 100) ?? 'inconnue';
  const rich = typeof payload?.title === 'string' || typeof payload?.description === 'string';

  if (!rich) {
    return new EmbedBuilder()
      .setColor(0x5865f2)
      .setTitle('🪝 Webhook reçu')
      .addFields(
        { name: 'Source', value: source, inline: true },
        { name: 'Type', value: text(payload?.type ?? payload?.event, 100) ?? '—', inline: true },
      )
      .setDescription(`\`\`\`json\n${safeJson(payload, 3000)}\n\`\`\``)
      .setTimestamp();
  }

  const color = Number.isInteger(payload.color) && payload.color >= 0 && payload.color <= 0xffffff
    ? payload.color
    : 0x5865f2;

  const embed = new EmbedBuilder()
    .setColor(color)
    .setTitle(text(payload.title, 256) ?? '🪝 Log reçu')
    .setTimestamp();

  const description = text(payload.description, 4096);
  if (description) embed.setDescription(description);

  if (Array.isArray(payload.fields)) {
    const fields = payload.fields
      .filter(
        (field) =>
          field &&
          typeof field.name === 'string' &&
          field.value !== undefined &&
          field.value !== null &&
          String(field.value).trim().length > 0,
      )
      .slice(0, 25)
      .map((field) => ({
        name: truncate(field.name, 256),
        value: truncate(String(field.value), 1024),
        inline: field.inline === true,
      }));

    if (fields.length) embed.addFields(fields);
  }

  const footer = [text(payload.footer, 200), `source : ${source}`].filter(Boolean).join(' • ');
  embed.setFooter({ text: truncate(footer, 2048) });

  const timestamp = payload.timestamp ? new Date(payload.timestamp) : null;
  if (timestamp && !Number.isNaN(timestamp.getTime())) embed.setTimestamp(timestamp);

  return embed;
}
