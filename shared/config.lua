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

-- ── Framework VFW (resource « core ») ───────────────────────────
-- Le noyau s'obtient comme dans ton imports.lua :
--     VFW = exports["core"]:getSharedObject()
-- Si ta resource charge '@core/imports.lua', le global VFW est utilisé
-- directement. Sinon l'export est appelé tout seul.
Config.Framework = {
    -- Nom de la resource qui expose getSharedObject()
    -- Vide = détection automatique ('core', 'vfw', 'es_extended', ...)
    export = 'core',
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
