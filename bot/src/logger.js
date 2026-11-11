import { ChannelType, PermissionFlagsBits } from 'discord.js';

export const COLORS = {
  create: 0x57f287,
  update: 0xfee75c,
  delete: 0xed4245,
  info: 0x5865f2,
  moderation: 0xeb459e,
  voice: 0x1abc9c,
  neutral: 0x95a5a6,
};

/** Salons créés dans la catégorie de logs. */
export const LOG_CHANNELS = {
  messages: {
    name: '💬・logs-messages',
    topic: 'Messages modifiés, supprimés et nettoyés',
  },
  membres: {
    name: '👥・logs-membres',
    topic: 'Arrivées, départs, pseudonymes et rôles',
  },
  moderation: {
    name: '🔨・logs-moderation',
    topic: 'Bans, unbans, expulsions et timeouts',
  },
  vocaux: {
    name: '🔊・logs-vocaux',
    topic: 'Connexions, déconnexions et déplacements vocaux',
  },
  serveur: {
    name: '🛠️・logs-serveur',
    topic: 'Salons, rôles, emojis, invitations et paramètres du serveur',
  },
  webhooks: {
    name: '🔗・logs-webhooks',
    topic: 'Webhooks créés, modifiés, supprimés et reçus',
  },
};

const keyOf = (guildId, key) => `${guildId}:${key}`;

export class LogManager {
  constructor(client, config) {
    this.client = client;
    this.config = config;
    this.channels = new Map();
    this.webhooks = new Map();
    this.pending = new Map();
  }

  isLogChannel(channelId) {
    for (const channel of this.channels.values()) {
      if (channel.id === channelId) return true;
    }
    return false;
  }

  get(guildId, key) {
    return this.channels.get(keyOf(guildId, key)) ?? null;
  }

  resetForChannel(guildId, channelId) {
    for (const [key, channel] of [...this.channels.entries()]) {
      if (key.startsWith(`${guildId}:`) && channel.id === channelId) this.channels.delete(key);
    }
    for (const [key, webhook] of [...this.webhooks.entries()]) {
      if (key.startsWith(`${guildId}:`) && webhook.channelId === channelId) this.webhooks.delete(key);
    }
  }

  reset(guildId) {
    for (const key of [...this.channels.keys()]) {
      if (key.startsWith(`${guildId}:`)) this.channels.delete(key);
    }
    for (const key of [...this.webhooks.keys()]) {
      if (key.startsWith(`${guildId}:`)) this.webhooks.delete(key);
    }
  }

  async ensure(guild) {
    if (!guild) return;
    if (this.pending.has(guild.id)) return this.pending.get(guild.id);

    const promise = this.#build(guild)
      .catch((error) => console.warn(`[logs] ${guild.name} : ${error.message}`))
      .finally(() => this.pending.delete(guild.id));

    this.pending.set(guild.id, promise);
    return promise;
  }

  async #build(guild) {
    const me = guild.members.me;
    const canCreate = Boolean(me?.permissions.has(PermissionFlagsBits.ManageChannels));

    let category = guild.channels.cache.find(
      (channel) => channel.type === ChannelType.GuildCategory && channel.name === this.config.categoryName,
    );

    if (!category && canCreate) {
      category = await guild.channels
        .create({
          name: this.config.categoryName,
          type: ChannelType.GuildCategory,
          reason: 'Mise en place du système de logs',
        })
        .catch((error) => {
          console.warn(`[logs] Impossible de créer la catégorie : ${error.message}`);
          return null;
        });
    }

    const overwrites = [{ id: guild.roles.everyone.id, deny: [PermissionFlagsBits.ViewChannel] }];
    for (const roleId of this.config.viewRoleIds) {
      if (!guild.roles.cache.has(roleId)) continue;
      overwrites.push({
        id: roleId,
        allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.ReadMessageHistory],
      });
    }

    for (const [key, definition] of Object.entries(LOG_CHANNELS)) {
      let channel = null;

      const overrideId = this.config.channelOverrides[key];
      if (overrideId) {
        channel = guild.channels.cache.get(overrideId) ?? (await guild.channels.fetch(overrideId).catch(() => null));
      }

      if (!channel) {
        channel = guild.channels.cache.find(
          (candidate) => candidate.type === ChannelType.GuildText && candidate.name === definition.name,
        );
      }

      if (!channel && canCreate) {
        channel = await guild.channels
          .create({
            name: definition.name,
            type: ChannelType.GuildText,
            parent: category?.id,
            topic: definition.topic,
            permissionOverwrites: overwrites,
            reason: 'Mise en place du système de logs',
          })
          .catch((error) => {
            console.warn(`[logs] Impossible de créer ${definition.name} : ${error.message}`);
            return null;
          });
      }

      if (channel && category && channel.parentId !== category.id) {
        await channel.setParent(category.id, { lockPermissions: false }).catch(() => {});
      }

      if (channel) this.channels.set(keyOf(guild.id, key), channel);
    }

    if (!canCreate) {
      console.warn(
        `[logs] ${guild.name} : il manque la permission "Gérer les salons" pour créer automatiquement la catégorie.`,
      );
    }
  }

  async send(guild, key, payload) {
    if (!guild) return null;
    const channel = await this.#resolve(guild, key);
    if (!channel) return null;

    const body = typeof payload === 'string' ? { content: payload } : payload;

    if (this.config.useWebhooks) {
      const webhook = await this.#webhook(guild, key, channel);
      if (webhook) {
        try {
          return await webhook.send({
            ...body,
            username: this.config.webhookName ?? undefined,
            avatarURL: this.config.webhookAvatar ?? undefined,
          });
        } catch (error) {
          console.warn(`[logs] webhook ${key} : ${error.message}`);
        }
      }
    }

    try {
      return await channel.send(body);
    } catch (error) {
      console.warn(`[logs] envoi ${key} : ${error.message}`);
      return null;
    }
  }

  async #resolve(guild, key) {
    const existing = this.get(guild.id, key);
    if (existing) return existing;
    await this.ensure(guild);
    return this.get(guild.id, key);
  }

  async #webhook(guild, key, channel) {
    const cacheKey = keyOf(guild.id, key);
    const cached = this.webhooks.get(cacheKey);
    if (cached) return cached;

    const me = guild.members.me;
    if (!me?.permissions.has(PermissionFlagsBits.ManageWebhooks)) return null;
    if (!channel.permissionsFor(me)?.has(PermissionFlagsBits.ManageWebhooks)) return null;

    const hooks = await channel.fetchWebhooks().catch(() => null);
    let webhook =
      hooks?.find((hook) => hook.name === this.config.webhookName) ??
      hooks?.find((hook) => hook.owner?.id === this.client.user?.id) ??
      null;

    if (!webhook) {
      webhook = await channel
        .createWebhook({
          name: this.config.webhookName,
          avatar: this.config.webhookAvatar ?? undefined,
          reason: 'Publier les logs',
        })
        .catch(() => null);
    }

    if (webhook) this.webhooks.set(cacheKey, webhook);
    return webhook;
  }
}
