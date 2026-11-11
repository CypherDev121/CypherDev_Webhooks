import 'dotenv/config';
import {
  ActivityType,
  Client,
  Events,
  GatewayIntentBits,
  Partials,
  WebhookClient,
} from 'discord.js';
import { config } from './config.js';
import { LogManager, LOG_CHANNELS } from './logger.js';
import { logsCommand, registerEvents } from './events.js';
import { startWebhookServer } from './webhook-server.js';
import { buildWebhookEmbed } from './webhook-payload.js';

if (!config.token) {
  console.error('❌ DISCORD_TOKEN manquant : ajoute le token de ton bot dans le fichier .env (voir README.md).');
  process.exit(1);
}

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMembers,
    GatewayIntentBits.GuildModeration,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
    GatewayIntentBits.GuildVoiceStates,
    GatewayIntentBits.GuildInvites,
    GatewayIntentBits.GuildEmojisAndStickers,
    GatewayIntentBits.GuildWebhooks,
  ],
  partials: [
    Partials.Message,
    Partials.Channel,
    Partials.GuildMember,
    Partials.User,
    Partials.Reaction,
  ],
  allowedMentions: { parse: [], repliedUser: false },
});

const logs = new LogManager(client, config);
registerEvents(client, logs, config);

let forwarder = null;
function getForwarder() {
  if (!forwarder && config.forwardWebhookUrl) {
    forwarder = new WebhookClient({ url: config.forwardWebhookUrl });
  }
  return forwarder;
}

function startWebhookReceiver() {
  if (!config.webhookPort) return;

  startWebhookServer({
    port: config.webhookPort,
    secret: config.webhookSecret,
    onPayload: async (payload, headers) => {
      const embed = buildWebhookEmbed(payload, headers);

      for (const guild of client.guilds.cache.values()) {
        await logs.send(guild, 'webhooks', { embeds: [embed] });
      }

      const forward = getForwarder();
      if (forward) {
        await forward.send({ embeds: [embed] }).catch((error) => console.warn(`[webhooks] transfert : ${error.message}`));
      }
    },
  });
}

async function registerCommands() {
  try {
    if (config.guildId) {
      const guild = await client.guilds.fetch(config.guildId);
      await guild.commands.set([logsCommand]);
      console.log(`✅ Commande /logs enregistrée sur « ${guild.name} »`);
    } else {
      await client.application.commands.set([logsCommand]);
      console.log('✅ Commande /logs enregistrée globalement (propagation jusqu\'à 1 heure)');
    }
  } catch (error) {
    console.warn(`[commands] ${error.message}`);
  }
}

client.once(Events.ClientReady, async (ready) => {
  console.log(`✅ Connecté en tant que ${ready.user.tag} — ${client.guilds.cache.size} serveur(s)`);

  ready.user.setActivity('les logs du serveur', { type: ActivityType.Watching });

  const total = Object.keys(LOG_CHANNELS).length;
  for (const guild of client.guilds.cache.values()) {
    await logs.ensure(guild);
    const ready = Object.keys(LOG_CHANNELS).filter((key) => logs.get(guild.id, key));
    console.log(`📁 « ${guild.name} » : ${ready.length}/${total} salons de logs prêts`);
  }

  await registerCommands();
  startWebhookReceiver();
});

client.on(Events.ChannelDelete, (channel) => {
  if (channel.guild) logs.resetForChannel(channel.guild.id, channel.id);
});

client.on(Events.Error, (error) => console.warn(`[client] ${error.message}`));
client.on(Events.Warn, (message) => console.warn(`[client] ${message}`));

process.on('unhandledRejection', (error) => {
  console.warn(`[promesse non gérée] ${error?.message ?? error}`);
});

client.login(config.token).catch((error) => {
  console.error(`❌ Connexion impossible : ${error.message}`);
  if (/disallowed intents/i.test(error.message)) {
    console.error(
      '👉 Active « SERVER MEMBERS INTENT » et « MESSAGE CONTENT INTENT » dans l\'onglet Bot du portail développeur Discord.',
    );
  }
  if (/invalid token/i.test(error.message)) {
    console.error('👉 Vérifie DISCORD_TOKEN dans le fichier .env (Bot → Reset Token).');
  }
  process.exit(1);
});
