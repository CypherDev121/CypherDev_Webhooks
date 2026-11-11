import {
  AuditLogEvent,
  ChannelType,
  EmbedBuilder,
  Events,
  MessageFlags,
  PermissionFlagsBits,
  SlashCommandBuilder,
} from 'discord.js';
import { COLORS, LOG_CHANNELS } from './logger.js';
import {
  channelLink,
  formatDate,
  formatPermissions,
  messageLink,
  permissionDiff,
  roleLink,
  timeOf,
  truncate,
  userLink,
  userTag,
} from './utils.js';

const MODERATION_WINDOW = 20_000;

export const logsCommand = new SlashCommandBuilder()
  .setName('logs')
  .setDescription('Gestion du système de logs')
  .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
  .addSubcommand((sub) => sub.setName('setup').setDescription('Créer ou réparer la catégorie et les salons de logs'))
  .addSubcommand((sub) => sub.setName('test').setDescription('Envoyer un message de test dans chaque salon de logs'))
  .toJSON();

export function registerEvents(client, logs, config) {
  const messageCache = new Map();

  const isLogChannel = (channelId) => logs.isLogChannel(channelId);
  const isMuted = (channelId) => isLogChannel(channelId) || config.ignoredChannelIds.includes(channelId);
  const isHidden = (user) => Boolean(user?.bot) && !config.logBots;

  const base = (color) => new EmbedBuilder().setColor(color).setTimestamp();
  const authorOf = (user) => ({
    name: userTag(user),
    ...(typeof user?.displayAvatarURL === 'function' ? { iconURL: user.displayAvatarURL() } : {}),
  });

  async function findModerationAction(guild, userId) {
    const me = guild.members.me;
    if (!me?.permissions.has(PermissionFlagsBits.ViewAuditLog)) return null;
    try {
      const audit = await guild.fetchAuditLogs({ limit: 10 });
      const entry = audit.entries.find(
        (candidate) =>
          candidate.targetId === userId &&
          Date.now() - candidate.createdTimestamp < MODERATION_WINDOW &&
          [
            AuditLogEvent.MemberKick,
            AuditLogEvent.MemberBanAdd,
            AuditLogEvent.MemberPrune,
          ].includes(candidate.action),
      );
      return entry ?? null;
    } catch {
      return null;
    }
  }

  // ───────────────────────────── Messages ─────────────────────────────

  client.on(Events.MessageCreate, (message) => {
    if (!message.guild || !message.author) return;
    if (isHidden(message.author)) return;
    if (message.system) return;

    messageCache.set(message.id, {
      authorId: message.author.id,
      authorTag: userTag(message.author),
      authorAvatar: message.author.displayAvatarURL(),
      content: message.content ?? '',
      attachments: [...message.attachments.values()].map((file) => file.name),
    });

    if (messageCache.size > config.messageCacheSize) {
      const oldest = messageCache.keys().next().value;
      if (oldest) messageCache.delete(oldest);
    }
  });

  client.on(Events.MessageUpdate, async (oldMessage, newMessage) => {
    try {
      if (!newMessage.guild) return;
      if (isMuted(newMessage.channelId)) return;

      const cached = messageCache.get(newMessage.id);
      const author = newMessage.author ?? oldMessage.author ?? null;
      if (isHidden(author)) return;

      const before = cached?.content ?? oldMessage.content ?? null;
      const after = newMessage.content ?? null;
      if (before === after) return;
      if (before === null && after === null) return;

      const embed = base(COLORS.update)
        .setTitle('✏️ Message modifié')
        .setAuthor(authorOf(author ?? { id: cached?.authorId, tag: cached?.authorTag }))
        .setDescription(`[Voir le message](${messageLink(newMessage.guild.id, newMessage.channelId, newMessage.id)})`)
        .addFields(
          { name: 'Salon', value: channelLink(newMessage.channelId), inline: true },
          { name: 'Auteur', value: userLink(author ?? { id: cached?.authorId }), inline: true },
          { name: 'Avant', value: truncate(before ?? '*contenu précédent indisponible*', 1024) },
          { name: 'Après', value: truncate(after ?? '*contenu vide*', 1024) },
        )
        .setFooter({ text: `ID du message : ${newMessage.id}` });

      if (after && messageCache.has(newMessage.id)) messageCache.get(newMessage.id).content = after;
      await logs.send(newMessage.guild, 'messages', { embeds: [embed] });
    } catch (error) {
      console.warn(`[logs] messageUpdate : ${error.message}`);
    }
  });

  client.on(Events.MessageDelete, async (message) => {
    try {
      if (!message.guild) return;
      if (isMuted(message.channelId)) return;

      const cached = messageCache.get(message.id);
      messageCache.delete(message.id);
      if (isHidden(message.author)) return;

      const embed = base(COLORS.delete)
        .setTitle('🗑️ Message supprimé')
        .setAuthor(authorOf(message.author ?? { id: cached?.authorId, tag: cached?.authorTag }))
        .setDescription(truncate(cached?.content || message.content || '*contenu non disponible*', 3900))
        .addFields(
          { name: 'Salon', value: channelLink(message.channelId), inline: true },
          { name: 'Auteur', value: userLink(message.author ?? { id: cached?.authorId }), inline: true },
        )
        .setFooter({ text: `ID du message : ${message.id}` });

      if (cached?.attachments?.length) {
        embed.addFields({ name: 'Pièces jointes', value: truncate(cached.attachments.join(', '), 1024) });
      }

      await logs.send(message.guild, 'messages', { embeds: [embed] });
    } catch (error) {
      console.warn(`[logs] messageDelete : ${error.message}`);
    }
  });

  client.on(Events.MessageBulkDelete, async (deleted, channel) => {
    try {
      if (!channel.guild) return;
      if (isMuted(channel.id)) return;

      for (const message of deleted.values()) messageCache.delete(message.id);

      const preview = [...deleted.values()]
        .slice(0, 10)
        .map((message) => `• **${userTag(message.author)}** : ${truncate(message.content || '*sans texte*', 80)}`)
        .join('\n');

      const embed = base(COLORS.delete)
        .setTitle('🧹 Messages supprimés en masse')
        .addFields(
          { name: 'Salon', value: channelLink(channel.id), inline: true },
          { name: 'Nombre', value: `${deleted.size}`, inline: true },
          { name: 'Aperçu', value: truncate(preview || '*aucun aperçu*', 1024) },
        );

      await logs.send(channel.guild, 'messages', { embeds: [embed] });
    } catch (error) {
      console.warn(`[logs] messageBulkDelete : ${error.message}`);
    }
  });

  // ───────────────────────────── Membres ─────────────────────────────

  client.on(Events.GuildMemberAdd, async (member) => {
    try {
      if (isHidden(member.user)) return;

      const embed = base(COLORS.create)
        .setTitle(member.user.bot ? '🤖 Bot ajouté' : '📥 Nouveau membre')
        .setThumbnail(member.user.displayAvatarURL({ size: 256 }))
        .setDescription(`${userLink(member.user)} \`${userTag(member.user)}\``)
        .addFields(
          { name: 'Compte créé', value: formatDate(member.user.createdAt), inline: true },
          { name: 'Membres du serveur', value: `${member.guild.memberCount}`, inline: true },
          { name: 'Identifiant', value: member.id, inline: true },
        );

      await logs.send(member.guild, 'membres', { embeds: [embed] });
    } catch (error) {
      console.warn(`[logs] guildMemberAdd : ${error.message}`);
    }
  });

  client.on(Events.GuildMemberRemove, async (member) => {
    try {
      const action = await findModerationAction(member.guild, member.id);

      if (action?.action === AuditLogEvent.MemberBanAdd) return; // déjà loggué par GuildBanAdd

      if (action?.action === AuditLogEvent.MemberKick) {
        const embed = base(COLORS.moderation)
          .setTitle('👢 Membre expulsé')
          .setThumbnail(member.user?.displayAvatarURL({ size: 256 }) ?? null)
          .setDescription(`${userLink(member.user)} \`${userTag(member.user)}\``)
          .addFields(
            { name: 'Par', value: userLink(action.executor), inline: true },
            { name: 'Raison', value: truncate(action.reason || '*aucune raison fournie*', 1024), inline: true },
          );
        await logs.send(member.guild, 'moderation', { embeds: [embed] });
        return;
      }

      if (isHidden(member.user)) return;

      const roles = member.roles?.cache
        ? member.roles.cache.filter((role) => role.id !== member.guild.id).map((role) => roleLink(role))
        : [];

      const embed = base(COLORS.delete)
        .setTitle('📤 Membre parti')
        .setThumbnail(member.user?.displayAvatarURL({ size: 256 }) ?? null)
        .setDescription(userLink(member.user))
        .addFields(
          { name: 'Membres du serveur', value: `${member.guild.memberCount}`, inline: true },
          { name: 'Rôles', value: truncate(roles.join(', ') || '*aucun*', 1024) },
        );

      await logs.send(member.guild, 'membres', { embeds: [embed] });
    } catch (error) {
      console.warn(`[logs] guildMemberRemove : ${error.message}`);
    }
  });

  client.on(Events.GuildMemberUpdate, async (oldMember, newMember) => {
    try {
      if (isHidden(newMember.user)) return;
      const changes = [];

      if (oldMember.nickname !== newMember.nickname) {
        changes.push({
          name: 'Pseudonyme',
          value: `${oldMember.nickname ?? '*aucun*'} → ${newMember.nickname ?? '*aucun*'}`,
        });
      }

      const oldRoles = oldMember.roles?.cache;
      const newRoles = newMember.roles?.cache;
      if (oldRoles && newRoles) {
        const added = newRoles.filter((role) => !oldRoles.has(role.id));
        const removed = oldRoles.filter((role) => !newRoles.has(role.id));
        if (added.size) changes.push({ name: 'Rôles ajoutés', value: truncate(added.map((r) => roleLink(r)).join(', ')) });
        if (removed.size) changes.push({ name: 'Rôles retirés', value: truncate(removed.map((r) => roleLink(r)).join(', ')) });
      }

      const timeoutBefore = timeOf(oldMember.communicationDisabledUntil);
      const timeoutAfter = timeOf(newMember.communicationDisabledUntil);
      if (timeoutBefore !== timeoutAfter) {
        const embed = base(COLORS.moderation)
          .setTitle(timeoutAfter ? '⏳ Timeout appliqué' : '✅ Timeout retiré')
          .setThumbnail(newMember.user.displayAvatarURL({ size: 256 }))
          .setDescription(`${userLink(newMember.user)} \`${userTag(newMember.user)}\``)
          .addFields({
            name: 'Fin du timeout',
            value: timeoutAfter ? formatDate(newMember.communicationDisabledUntil) : '*aucune restriction*',
            inline: true,
          });
        await logs.send(newMember.guild, 'moderation', { embeds: [embed] });
      }

      if (changes.length === 0) return;

      const embed = base(COLORS.update)
        .setTitle('👤 Membre mis à jour')
        .setAuthor(authorOf(newMember.user))
        .setDescription(userLink(newMember.user))
        .addFields(changes.slice(0, 20));

      await logs.send(newMember.guild, 'membres', { embeds: [embed] });
    } catch (error) {
      console.warn(`[logs] guildMemberUpdate : ${error.message}`);
    }
  });

  // ───────────────────────────── Modération ─────────────────────────────

  client.on(Events.GuildBanAdd, async (ban) => {
    try {
      const entry = await findModerationAction(ban.guild, ban.user.id);
      const embed = base(COLORS.moderation)
        .setTitle('🔨 Membre banni')
        .setThumbnail(ban.user.displayAvatarURL({ size: 256 }))
        .setDescription(`${userLink(ban.user)} \`${userTag(ban.user)}\``)
        .addFields(
          { name: 'Par', value: userLink(entry?.executor), inline: true },
          { name: 'Raison', value: truncate(ban.reason || entry?.reason || '*aucune raison fournie*', 1024), inline: true },
          { name: 'Identifiant', value: ban.user.id, inline: true },
        );

      await logs.send(ban.guild, 'moderation', { embeds: [embed] });
    } catch (error) {
      console.warn(`[logs] guildBanAdd : ${error.message}`);
    }
  });

  client.on(Events.GuildBanRemove, async (ban) => {
    try {
      const entry = await findModerationAction(ban.guild, ban.user.id);
      const embed = base(COLORS.create)
        .setTitle('🔓 Membre débanni')
        .setThumbnail(ban.user.displayAvatarURL({ size: 256 }))
        .setDescription(`${userLink(ban.user)} \`${userTag(ban.user)}\``)
        .addFields(
          { name: 'Par', value: userLink(entry?.executor), inline: true },
          { name: 'Identifiant', value: ban.user.id, inline: true },
        );

      await logs.send(ban.guild, 'moderation', { embeds: [embed] });
    } catch (error) {
      console.warn(`[logs] guildBanRemove : ${error.message}`);
    }
  });

  // ───────────────────────────── Vocaux ─────────────────────────────

  client.on(Events.VoiceStateUpdate, async (oldState, newState) => {
    try {
      const guild = newState.guild ?? oldState.guild;
      const member = newState.member ?? oldState.member;
      if (!guild || !member) return;
      if (isHidden(member.user)) return;

      const embed = base(COLORS.voice).setAuthor(authorOf(member.user));

      if (oldState.channelId === newState.channelId) {
        const changes = [];
        if (oldState.selfMute !== newState.selfMute) changes.push(`Micro ${newState.selfMute ? 'coupé' : 'réactivé'}`);
        if (oldState.selfDeaf !== newState.selfDeaf) changes.push(`Casque ${newState.selfDeaf ? 'coupé' : 'réactivé'}`);
        if (oldState.serverMute !== newState.serverMute) changes.push(`Mute serveur ${newState.serverMute ? 'activé' : 'retiré'}`);
        if (oldState.serverDeaf !== newState.serverDeaf) changes.push(`Sourdine serveur ${newState.serverDeaf ? 'activée' : 'retirée'}`);
        if (oldState.streaming !== newState.streaming) changes.push(`Streaming ${newState.streaming ? 'démarré' : 'arrêté'}`);
        if (oldState.selfVideo !== newState.selfVideo) changes.push(`Caméra ${newState.selfVideo ? 'activée' : 'désactivée'}`);
        if (changes.length === 0) return;

        embed
          .setTitle('🎙️ État vocal modifié')
          .setDescription(`${userLink(member.user)} • ${channelLink(newState.channelId)}`)
          .addFields({ name: 'Changements', value: changes.join('\n') });
      } else if (!oldState.channelId && newState.channelId) {
        embed
          .setTitle('🔊 Connexion vocale')
          .setDescription(`${userLink(member.user)} a rejoint ${channelLink(newState.channelId)}`);
      } else if (oldState.channelId && !newState.channelId) {
        embed
          .setTitle('🔇 Déconnexion vocale')
          .setDescription(`${userLink(member.user)} a quitté ${channelLink(oldState.channelId)}`);
      } else {
        embed
          .setTitle('🔁 Changement de salon vocal')
          .setDescription(`${userLink(member.user)}\n${channelLink(oldState.channelId)} → ${channelLink(newState.channelId)}`);
      }

      await logs.send(guild, 'vocaux', { embeds: [embed] });
    } catch (error) {
      console.warn(`[logs] voiceStateUpdate : ${error.message}`);
    }
  });

  // ───────────────────────────── Serveur ─────────────────────────────

  const channelTypeLabel = (type) => {
    switch (type) {
      case ChannelType.GuildText: return 'salon textuel';
      case ChannelType.GuildVoice: return 'salon vocal';
      case ChannelType.GuildCategory: return 'catégorie';
      case ChannelType.GuildAnnouncement: return 'salon d\'annonces';
      case ChannelType.GuildStageVoice: return 'salon de conférence';
      case ChannelType.GuildForum: return 'forum';
      case ChannelType.PublicThread: return 'fil public';
      case ChannelType.PrivateThread: return 'fil privé';
      default: return 'salon';
    }
  };

  client.on(Events.ChannelCreate, async (channel) => {
    try {
      if (!channel.guild) return;
      const embed = base(COLORS.create)
        .setTitle('📁 Salon créé')
        .setDescription(`${channel} \`${channel.name}\``)
        .addFields(
          { name: 'Type', value: channelTypeLabel(channel.type), inline: true },
          { name: 'Catégorie', value: channel.parent ? channel.parent.name : '*aucune*', inline: true },
        );
      await logs.send(channel.guild, 'serveur', { embeds: [embed] });
    } catch (error) {
      console.warn(`[logs] channelCreate : ${error.message}`);
    }
  });

  client.on(Events.ChannelDelete, async (channel) => {
    try {
      if (!channel.guild) return;
      const embed = base(COLORS.delete)
        .setTitle('🗂️ Salon supprimé')
        .setDescription(`\`${channel.name}\``)
        .addFields({ name: 'Type', value: channelTypeLabel(channel.type), inline: true });
      await logs.send(channel.guild, 'serveur', { embeds: [embed] });
    } catch (error) {
      console.warn(`[logs] channelDelete : ${error.message}`);
    }
  });

  client.on(Events.ChannelUpdate, async (oldChannel, newChannel) => {
    try {
      if (!newChannel.guild) return;
      const changes = [];

      if (oldChannel.name !== newChannel.name) {
        changes.push({ name: 'Nom', value: `\`${oldChannel.name}\` → \`${newChannel.name}\`` });
      }
      if ((oldChannel.topic ?? null) !== (newChannel.topic ?? null)) {
        changes.push({ name: 'Sujet', value: `${truncate(oldChannel.topic ?? '*vide*', 500)} → ${truncate(newChannel.topic ?? '*vide*', 500)}` });
      }
      if (oldChannel.nsfw !== newChannel.nsfw) {
        changes.push({ name: 'NSFW', value: `${oldChannel.nsfw ? 'oui' : 'non'} → ${newChannel.nsfw ? 'oui' : 'non'}` });
      }
      if (oldChannel.rateLimitPerUser !== newChannel.rateLimitPerUser) {
        changes.push({ name: 'Mode lent', value: `${oldChannel.rateLimitPerUser ?? 0}s → ${newChannel.rateLimitPerUser ?? 0}s` });
      }
      if (oldChannel.parentId !== newChannel.parentId) {
        changes.push({ name: 'Catégorie', value: `${oldChannel.parent?.name ?? '*aucune*'} → ${newChannel.parent?.name ?? '*aucune*'}` });
      }
      if (changes.length === 0) return;

      const embed = base(COLORS.update)
        .setTitle('⚙️ Salon modifié')
        .setDescription(`${newChannel} \`${newChannel.name}\``)
        .addFields(changes.slice(0, 20));

      await logs.send(newChannel.guild, 'serveur', { embeds: [embed] });
    } catch (error) {
      console.warn(`[logs] channelUpdate : ${error.message}`);
    }
  });

  client.on(Events.GuildRoleCreate, async (role) => {
    try {
      const embed = base(COLORS.create)
        .setTitle('🎭 Rôle créé')
        .setDescription(`${roleLink(role)} \`${role.name}\``)
        .addFields({ name: 'Couleur', value: role.hexColor, inline: true });
      await logs.send(role.guild, 'serveur', { embeds: [embed] });
    } catch (error) {
      console.warn(`[logs] roleCreate : ${error.message}`);
    }
  });

  client.on(Events.GuildRoleDelete, async (role) => {
    try {
      const embed = base(COLORS.delete)
        .setTitle('🎭 Rôle supprimé')
        .setDescription(`\`${role.name}\``)
        .addFields({ name: 'Couleur', value: role.hexColor, inline: true });
      await logs.send(role.guild, 'serveur', { embeds: [embed] });
    } catch (error) {
      console.warn(`[logs] roleDelete : ${error.message}`);
    }
  });

  client.on(Events.GuildRoleUpdate, async (oldRole, newRole) => {
    try {
      const changes = [];
      if (oldRole.name !== newRole.name) changes.push({ name: 'Nom', value: `\`${oldRole.name}\` → \`${newRole.name}\`` });
      if (oldRole.hexColor !== newRole.hexColor) changes.push({ name: 'Couleur', value: `${oldRole.hexColor} → ${newRole.hexColor}` });
      if (oldRole.hoist !== newRole.hoist) changes.push({ name: 'Affiché séparément', value: `${oldRole.hoist} → ${newRole.hoist}` });
      if (oldRole.mentionable !== newRole.mentionable) changes.push({ name: 'Mentionnable', value: `${oldRole.mentionable} → ${newRole.mentionable}` });

      const { added, removed } = permissionDiff(oldRole.permissions, newRole.permissions);
      if (added.length) changes.push({ name: 'Permissions ajoutées', value: truncate(formatPermissions(added)) });
      if (removed.length) changes.push({ name: 'Permissions retirées', value: truncate(formatPermissions(removed)) });
      if (changes.length === 0) return;

      const embed = base(COLORS.update)
        .setTitle('🎭 Rôle modifié')
        .setDescription(`${roleLink(newRole)} \`${newRole.name}\``)
        .addFields(changes.slice(0, 20));

      await logs.send(newRole.guild, 'serveur', { embeds: [embed] });
    } catch (error) {
      console.warn(`[logs] roleUpdate : ${error.message}`);
    }
  });

  client.on(Events.GuildEmojiCreate, async (emoji) => {
    try {
      if (!emoji.guild) return;
      const embed = base(COLORS.create)
        .setTitle('😄 Emoji ajouté')
        .setDescription(`${emoji} \`:${emoji.name}:\``)
        .setThumbnail(emoji.imageURL());
      await logs.send(emoji.guild, 'serveur', { embeds: [embed] });
    } catch (error) {
      console.warn(`[logs] emojiCreate : ${error.message}`);
    }
  });

  client.on(Events.GuildEmojiDelete, async (emoji) => {
    try {
      if (!emoji.guild) return;
      const embed = base(COLORS.delete)
        .setTitle('😄 Emoji supprimé')
        .setDescription(`\`:${emoji.name}:\``);
      await logs.send(emoji.guild, 'serveur', { embeds: [embed] });
    } catch (error) {
      console.warn(`[logs] emojiDelete : ${error.message}`);
    }
  });

  client.on(Events.InviteCreate, async (invite) => {
    try {
      if (!invite.guild) return;
      const embed = base(COLORS.create)
        .setTitle('🔗 Invitation créée')
        .addFields(
          { name: 'Code', value: `\`${invite.code}\``, inline: true },
          { name: 'Salon', value: channelLink(invite.channelId), inline: true },
          { name: 'Créée par', value: userLink(invite.inviter), inline: true },
          { name: 'Expire', value: invite.expiresAt ? formatDate(invite.expiresAt) : '*jamais*', inline: true },
          { name: 'Utilisations max', value: invite.maxUses ? `${invite.maxUses}` : '*illimitées*', inline: true },
        );
      await logs.send(invite.guild, 'serveur', { embeds: [embed] });
    } catch (error) {
      console.warn(`[logs] inviteCreate : ${error.message}`);
    }
  });

  client.on(Events.InviteDelete, async (invite) => {
    try {
      if (!invite.guild) return;
      const embed = base(COLORS.delete)
        .setTitle('🔗 Invitation supprimée')
        .setDescription(`\`${invite.code}\``);
      await logs.send(invite.guild, 'serveur', { embeds: [embed] });
    } catch (error) {
      console.warn(`[logs] inviteDelete : ${error.message}`);
    }
  });

  client.on(Events.GuildUpdate, async (oldGuild, newGuild) => {
    try {
      const changes = [];
      if (oldGuild.name !== newGuild.name) changes.push({ name: 'Nom', value: `\`${oldGuild.name}\` → \`${newGuild.name}\`` });
      if (oldGuild.vanityURLCode !== newGuild.vanityURLCode) {
        changes.push({ name: 'URL personnalisée', value: `${oldGuild.vanityURLCode ?? '*aucune*'} → ${newGuild.vanityURLCode ?? '*aucune*'}` });
      }
      if (oldGuild.icon !== newGuild.icon) changes.push({ name: 'Icône', value: 'modifiée' });
      if (oldGuild.banner !== newGuild.banner) changes.push({ name: 'Bannière', value: 'modifiée' });
      if (changes.length === 0) return;

      const embed = base(COLORS.update)
        .setTitle('🏠 Serveur mis à jour')
        .addFields(changes);

      await logs.send(newGuild, 'serveur', { embeds: [embed] });
    } catch (error) {
      console.warn(`[logs] guildUpdate : ${error.message}`);
    }
  });

  // ───────────────────────────── Webhooks ─────────────────────────────

  client.on(Events.WebhooksUpdate, async (channel) => {
    try {
      if (!channel.guild) return;

      const hooks = await channel.fetchWebhooks().catch(() => null);
      const list = hooks?.size
        ? [...hooks.values()].slice(0, 15).map((hook) => `• \`${hook.name}\` — ${hook.id}`).join('\n')
        : '*liste indisponible (permission "Gérer les webhooks" ?)*';

      const embed = base(COLORS.info)
        .setTitle('🪝 Webhooks modifiés')
        .setDescription(`Un webhook a été ajouté, modifié ou supprimé dans ${channelLink(channel.id)}`)
        .addFields({ name: 'Webhooks du salon', value: truncate(list, 1024) });

      await logs.send(channel.guild, 'webhooks', { embeds: [embed] });
    } catch (error) {
      console.warn(`[logs] webhooksUpdate : ${error.message}`);
    }
  });

  // ───────────────────────────── Commande /logs ─────────────────────────────

  client.on(Events.InteractionCreate, async (interaction) => {
    if (!interaction.isChatInputCommand() || interaction.commandName !== 'logs') return;

    if (!interaction.guild) {
      await interaction.reply({ content: 'Cette commande sert uniquement dans un serveur.', flags: MessageFlags.Ephemeral });
      return;
    }

    const subcommand = interaction.options.getSubcommand();

    if (subcommand === 'setup') {
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });
      logs.reset(interaction.guild.id);
      await logs.ensure(interaction.guild);

      const ready = Object.keys(LOG_CHANNELS)
        .map((key) => logs.get(interaction.guild.id, key))
        .filter(Boolean);

      await interaction.editReply(
        `✅ **${ready.length}** salon(s) de logs prêt(s) :\n${ready.map((channel) => `<#${channel.id}>`).join('\n')}`,
      );
      return;
    }

    if (subcommand === 'test') {
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });
      for (const [key, definition] of Object.entries(LOG_CHANNELS)) {
        const embed = base(COLORS.info)
          .setTitle('🧪 Test de logs')
          .setDescription(`Ce salon recevra les logs : **${key}**\n\`${definition.topic}\``);
        await logs.send(interaction.guild, key, { embeds: [embed] });
      }
      await interaction.editReply('✅ Messages de test envoyés dans chaque salon de logs.');
    }
  });
}
