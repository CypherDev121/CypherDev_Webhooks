# 🎮 AstraNova_Webhooks — logs FiveM vers Discord

Resource autonome : ni bot Discord, ni port à ouvrir, ni framework imposé. Elle envoie les logs de ton serveur FiveM dans des **webhooks Discord** classiques.

## Ce qui est logué

| Type | Déclencheur |
|---|---|
| `connexion` | Un joueur rejoint (identifiants license/discord, nombre de joueurs) |
| `personnage` | Personnage chargé : charid / citizenid + métier lus via ton framework |
| `deconnexion` | Un joueur quitte (raison, temps de jeu) |
| `chat` | Messages du chat (commandes et messages trop courts ignorés) |
| `mort` | Mort d'un joueur (tueur, arme, position) |
| `moderation` | `/logkick`, `/logban`, `/logunban` + tentatives de connexion d'un banni |
| `custom` | Ce que tes autres scripts envoient via l'export `Log` |

## 1. Créer les webhooks dans Discord

Pour chaque salon où tu veux recevoir des logs (un par type, ou un seul pour tout) :

1. Clic droit sur le salon → **Modifier le salon** → **Intégrations** → **Webhooks**.
2. **Nouveau webhook** → nom `Astra Logs` → **Copier l'URL du webhook**.

Une URL ressemble à `https://discord.com/api/webhooks/123456789/abcdef...`. Garde-la secrète : quiconque l'a peut poster dans ce salon.

## 2. Configurer la resource

Ouvre [shared/config.lua](shared/config.lua) et colle tes URLs :

```lua
Config.Webhooks = {
    defaut = 'https://discord.com/api/webhooks/...',   -- utilisé si un type n'a pas le sien
    chat = 'https://discord.com/api/webhooks/...',
    moderation = 'https://discord.com/api/webhooks/...',
}
```

Un seul webhook suffit : mets-le dans `defaut` et laisse le reste vide, tout arrivera dans le même salon.

## 3. Installer

1. Copie le dossier du dépôt dans `resources/` — son nom devient celui de la resource (ici `AstraNova_Webhooks`).
2. Dans `server.cfg` :

```cfg
add_ace group.admin command.logkick allow
add_ace group.admin command.logban allow
add_ace group.admin command.logunban allow

# le nom doit être celui du dossier placé dans resources/
ensure AstraNova_Webhooks
```

3. Redémarre : la console affiche `[AstraNova_Webhooks] prêt — webhooks Discord, 0 bannissement(s) chargé(s)`.

Si aucun webhook n'est configuré, elle affiche un avertissement et n'envoie rien (aucun crash).

## Framework VFW (resource « core »)

Le noyau est récupéré exactement comme dans ton `imports.lua` :

```lua
VFW = exports["core"]:getSharedObject()
VFW.currentResourceName = GetCurrentResourceName()
```

Deux cas, gérés automatiquement :

- si ta resource charge `@core/imports.lua` dans son `fxmanifest.lua`, le global **VFW** est déjà là : la resource l'utilise en priorité ;
- sinon elle appelle elle-même `exports['core']:getSharedObject()` (configuré par `Config.Framework.export = 'core'`).

```lua
Config.Framework = {
    export = 'core',
    afficherIdentite = true,
}
```

Quand le noyau est prêt, la console affiche `noyau VFW détecté` et les logs gagnent le **personnage** (`identifier`, `charid` ou `PlayerData.citizenid`) et le **métier** (`job.label`). Si la table renvoyée n'expose pas `GetPlayerFromId` / `GetPlayer`, aucun crash : les logs continuent sans ces champs (le proxy vide de VFW est ignoré).

Le log `personnage` part une seule fois par session, au premier spawn (le temps que le framework charge le personnage). `Config.Log.personnage = false` pour le couper.

## Commandes (loguées + appliquées)

| Commande | Effet |
|---|---|
| `/logkick 12 AFK` | Expulse le joueur 12 et log l'action |
| `/logban 12 Triche` | Bannit définitivement (fichier `bans.json`) et log |
| `/logunban license:xxxx Recours accepté` | Retire le bannissement et log |

Les bannissements sont stockés dans `bans.json` (dans le dossier de la resource) et vérifiés à la connexion via les deferrals. L'identifiant utilisé est `license:` — il survit aux changements de pseudo et de plateforme.

## Envoyer un log depuis tes autres scripts

```lua
-- « AstraNova_Webhooks » correspond au nom du dossier de la resource
exports.AstraNova_Webhooks:Log(
    'moderation',
    '💰 Mouvement d\'argent suspect',
    'Un joueur a reçu 50 000 $ en une minute',
    {
        { name = 'Joueur', value = 'CypherDev', inline = true },
        { name = 'Montant', value = '50 000 $', inline = true },
    }
)
```

Types disponibles : `chat`, `connexion`, `deconnexion`, `moderation`, `mort`, `personnage`, `ressource`, `custom`.
La couleur est choisie automatiquement selon le type.

## Réglages utiles

| Option | Effet |
|---|---|
| `Config.SendDelay` | Délai entre deux envois (1500 ms = 40 logs/min) |
| `Config.MaxQueue` | Logs en attente maximum (les plus vieux sont perdus) |
| `Config.Log.*` | Activer/désactiver chaque catégorie |
| `Config.Chat.ignorerCommandes` | Ne pas logger les `/commandes` |
| `Config.Bans.actif` | `false` pour journaliser sans bannir réellement |
| `Config.IdentifiantsAffiches` | Quels identifiants apparaissent dans les logs Discord |

## Dépannage

- **Rien n'arrive dans Discord** → la console FiveM affiche `aucun webhook configuré` : l'URL est vide dans `Config.Webhooks`.
- **`échec de l'envoi du log ... HTTP 404`** → le webhook a été supprimé (ou l'URL est incomplète) : recrée-le et recolle l'URL.
- **`HTTP 401`** → URL invalide, mal copiée.
- **`HTTP 429`** → trop de logs : augmente `Config.SendDelay` (2500 sur un serveur actif).
- **`HTTP 0`** → le serveur n'a pas pu joindre Discord (très rare, vérifie la connexion de la machine).
- **Pas de logs de mort** → vérifie `Config.Log.mort = true` et que la resource est démarrée côté client.
- **Commande refusée** → l'ACE `command.logkick` / `command.logban` / `command.logunban` n'est pas donnée à ton groupe.
