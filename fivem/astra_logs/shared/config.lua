Config = {}

Config.ServerName = 'Astra Nova'
-- Nom affiché dans Discord, à côté de l'avatar du webhook
Config.BotName = 'Astra Logs'

-- ── Webhooks Discord ────────────────────────────────────────────────
-- Un webhook par type de log. Laisse vide pour utiliser « defaut ».
-- Dans Discord : Modifier le salon → Intégrations → Webhooks → Nouveau webhook
-- → Copier l'URL du webhook, puis colle-la ici entre les guillemets.
Config.Webhooks = {
    defaut = '',
    chat = '',
    connexion = '',
    deconnexion = '',
    moderation = '',
    mort = '',
    personnage = '',
    ressource = '',
}

-- Délai entre deux envois (ms) : protège des limites de Discord.
-- 1500 = 40 logs/minute maximum. Monte à 2500 sur un serveur très actif.
Config.SendDelay = 1500
-- Nombre de logs en attente maximum (les plus anciens sont perdus au-delà)
Config.MaxQueue = 200

-- Activer / désactiver chaque type de log
Config.Log = {
    chat = true,
    connexion = true,
    deconnexion = true,
    moderation = true,
    mort = true,
    personnage = true,
    ressource = false,
}

-- ── Framework (base ESX custom / VFW) ──────────────────────
-- La resource ne dépend PAS de es_extended : elle récupère ton noyau
-- avec GetSharedObject / getSharedObject / GetCoreObject.
Config.Framework = {
    -- Nom de l'export du noyau. Vide = détection automatique :
    -- 'core', 'vfw', 'vfw_core', 'es_extended', 'esx', 'qb-core', 'qbx_core'
    -- Si ton core est dans une clé « core » (exports['core']:GetSharedObject()
    -- qui renvoie { core = <noyau> }), c'est géré tout seul.
    export = '',
    -- Afficher le personnage (charid / citizenid) et le métier dans les logs
    afficherIdentite = true,
}

Config.Chat = {
    -- Longueur minimale d'un message pour être loggé
    minLength = 2,
    -- Ignorer les commandes (/kick, /me, ...)
    ignorerCommandes = true,
}

Config.Bans = {
    -- Bloque réellement les joueurs bannis (fichier bans.json)
    actif = true,
    fichier = 'bans.json',
}

-- Identifiants affichés dans les logs (n'en mets pas plus que nécessaire)
Config.IdentifiantsAffiches = { 'license', 'discord' }
