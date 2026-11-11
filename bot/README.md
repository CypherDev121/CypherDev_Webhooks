# 📜 Bot de logs — « Salon Logs »

Ce bot crée tout seul une catégorie **Salon Logs** sur ton serveur (Astra Nova) avec des salons séparés, puis y publie les logs en temps réel.

## Ce qui est logué

| Salon créé | Contenu |
|---|---|
| `💬・logs-messages` | Messages modifiés, supprimés, suppressions en masse |
| `👥・logs-membres` | Arrivées, départs, pseudonymes, rôles ajoutés/retirés |
| `🔨・logs-moderation` | Bans, débans, expulsions (kick), timeouts |
| `🔊・logs-vocaux` | Connexions, déconnexions, changements de salon, mute/sourdine, caméra, stream |
| `🛠️・logs-serveur` | Salons créés/modifiés/supprimés, rôles, emojis, invitations, infos du serveur |
| `🔗・logs-webhooks` | Webhooks créés/modifiés/supprimés + webhooks externes reçus |

## Mise en place (10 minutes)

### 1. Créer le bot

1. Va sur https://discord.com/developers/applications → **New Application** → nom : `Astra Logs`.
2. Onglet **Bot** → **Reset Token** → copie le token (garde-le secret, ne le partage avec personne).
3. Toujours dans **Bot**, active ces deux interrupteurs :
   - ✅ **SERVER MEMBERS INTENT**
   - ✅ **MESSAGE CONTENT INTENT**
4. Onglet **OAuth2 → URL Generator** :
   - Scopes : `bot` + `applications.commands`
   - Permissions : `View Channels`, `Send Messages`, `Embed Links`, `Attach Files`, `Read Message History`, `Manage Channels`, `Manage Webhooks`, `View Audit Log`
   - Ouvre l'URL générée et ajoute le bot au serveur.

URL toute prête (remplace `TON_CLIENT_ID` par l'ID de l'application) :

```
https://discord.com/api/oauth2/authorize?client_id=TON_CLIENT_ID&permissions=536988816&scope=bot%20applications.commands
```

### 2. Installer et lancer

Il faut **Node.js 18 ou plus** (https://nodejs.org, version LTS).

```bash
cd bot
npm install
cp .env.example .env
# ouvre .env et colle ton DISCORD_TOKEN (+ GUILD_ID, c'est mieux)
npm start
```

Au premier démarrage, le bot crée la catégorie et les 6 salons, puis affiche dans la console :

```
✅ Connecté en tant que Astra Logs#0000 — 1 serveur(s)
📁 « Astra Nova » : 6/6 salons de logs prêts
```

### 3. Donner l'accès au staff

Par défaut, seuls les **administrateurs** voient les salons de logs. Pour que ton staff haut gradé les voie, mets l'ID du rôle staff dans `.env` :

```
LOG_VIEW_ROLE_IDS=123456789012345678
```

Puis redémarre (`npm start`). Le bot n'écrase pas les permissions que tu as réglées à la main.

## Commandes

- `/logs setup` — recrée / répare la catégorie et les salons manquants
- `/logs test` — envoie un message de test dans chaque salon (pour vérifier)

Préfixées par : permission **Gérer le serveur**.

## Personnalisation (`.env`)

| Variable | Effet |
|---|---|
| `LOG_CATEGORY_NAME` | Nom de la catégorie (`Salon Logs`) |
| `LOG_VIEW_ROLE_IDS` | Rôles autorisés à voir les logs (virgules) |
| `IGNORED_CHANNEL_IDS` | Salons à ne pas logger |
| `WEBHOOK_MODE` | `true` = les logs sont publiés via un webhook (nom/avatar « Astra Logs ») |
| `LOG_WEBHOOK_NAME` / `LOG_WEBHOOK_AVATAR` | Nom et avatar utilisés pour les logs |
| `LOG_CHANNEL_OVERRIDES` | Réutiliser des salons existants : `messages=ID,webhooks=ID,…` |
| `LOG_BOTS` | `false` pour ignorer les actions des autres bots |
| `MESSAGE_CACHE_SIZE` | Messages gardés en mémoire pour afficher le contenu supprimé |

## Recevoir des webhooks externes (optionnel)

Utile si un autre service (FiveM, Make, Zapier, ton panel…) doit pousser des logs dans Discord.

```
WEBHOOK_PORT=3000
WEBHOOK_SECRET=un-mot-secret
```

Envoi :

```bash
curl -X POST http://TON_IP:3000/un-mot-secret \
  -H "Content-Type: application/json" \
  -H "X-Source: fivem" \
  -d '{"type":"ban","joueur":"CypherDev","raison":"triche"}'
```

Le contenu arrive formaté dans `🔗・logs-webhooks`. `FORWARD_WEBHOOK_URL` permet en plus de recopier vers un webhook Discord existant.

## Intégration FiveM

Le dossier `../fivem/astra_logs` contient une resource FiveM autonome : elle envoie ses logs **directement dans des webhooks Discord**, sans bot et sans port à ouvrir.

Si tu veux aussi les voir ici, crée un webhook Discord dans le salon `🔗・logs-webhooks` et mets son URL dans `Config.Webhooks.defaut` de la resource.

Installation détaillée : voir `fivem/astra_logs/README.md`.

## Dépannage

- **« Disallowed intents »** → active les deux interrupteurs de l'étape 1.3.
- **Aucun salon créé** → le bot n'a pas la permission *Gérer les salons* sur la catégorie ; donne-lui Administrateur puis `/logs setup`.
- **Auteur du ban = « Utilisateur inconnu »** → il manque la permission *Voir les logs d'audit*.
- **Contenu des messages vides** → il manque l'intent **MESSAGE CONTENT** (étape 1.3) ; seuls les messages envoyés après le démarrage du bot sont mémorisés.
