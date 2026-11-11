import { PermissionFlagsBits } from 'discord.js';

export function truncate(text, max = 1024) {
  if (text === null || text === undefined) return '—';
  const value = String(text);
  if (value.length === 0) return '*vide*';
  if (value.length <= max) return value;
  return `${value.slice(0, Math.max(0, max - 1))}…`;
}

export function formatDate(value) {
  if (!value) return '—';
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  const unix = Math.floor(date.getTime() / 1000);
  return `<t:${unix}:f> (<t:${unix}:R>)`;
}

export function timeOf(value) {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.getTime();
}

export function userTag(user) {
  if (!user) return 'Utilisateur inconnu';
  return user.tag ?? user.username ?? user.id;
}

export function userLink(user) {
  if (!user) return 'Utilisateur inconnu';
  return `<@${user.id}>`;
}

export function memberLink(member) {
  if (!member) return 'Utilisateur inconnu';
  return `<@${member.id}> \`${userTag(member.user ?? member)}\``;
}

export function channelLink(channelOrId) {
  const id = typeof channelOrId === 'string' ? channelOrId : channelOrId?.id;
  return id ? `<#${id}>` : '—';
}

export function roleLink(roleOrId) {
  const id = typeof roleOrId === 'string' ? roleOrId : roleOrId?.id;
  return id ? `<@&${id}>` : '—';
}

export function permissionDiff(oldPermissions, newPermissions) {
  const oldBits = BigInt(oldPermissions.bitfield);
  const newBits = BigInt(newPermissions.bitfield);
  const changed = oldBits ^ newBits;
  const added = [];
  const removed = [];

  for (const [name, bit] of Object.entries(PermissionFlagsBits)) {
    if (typeof bit !== 'bigint') continue;
    if ((changed & bit) === 0n) continue;
    if ((newBits & bit) !== 0n) added.push(name);
    else removed.push(name);
  }

  return { added, removed };
}

export function formatPermissions(names) {
  if (!names || names.length === 0) return '*aucune*';
  return names.join(', ');
}

export function safeJson(value, max = 3200) {
  let text;
  try {
    text = JSON.stringify(value, null, 2);
  } catch {
    text = String(value);
  }
  if (typeof text !== 'string') text = String(text);
  return truncate(text.replaceAll('```', '`\u200b``'), max);
}

export function messageLink(guildId, channelId, messageId) {
  return `https://discord.com/channels/${guildId}/${channelId}/${messageId}`;
}
