local resourceName = GetCurrentResourceName()

local COLORS = {
    chat = 0x5865F2,
    connexion = 0x57F287,
    deconnexion = 0xED4245,
    moderation = 0xEB459E,
    mort = 0x95A5A6,
    personnage = 0x9B59B6,
    ressource = 0xFEE75C,
    custom = 0x5865F2,
}

local queue = {}
local bans = {}
local players = {}   -- [source] = { nom, license, identifiants, arrivee }
local lastDeath = {} -- [source] = os.time()

local function truncate(value, max)
    value = tostring(value or '')
    if #value <= max then return value end
    return value:sub(1, max - 1) .. '…'
end

local function duration(seconds)
    seconds = math.max(0, math.floor(seconds))
    local hours = math.floor(seconds / 3600)
    local minutes = math.floor((seconds % 3600) / 60)
    if hours > 0 then return ('%dh %02dm'):format(hours, minutes) end
    return ('%dm'):format(minutes)
end

local function identifiersOf(src)
    local found = {}
    for _, identifier in ipairs(GetPlayerIdentifiers(src)) do
        local kind = identifier:match('^(%w+):')
        if kind then found[kind] = identifier end
    end
    return found
end

local function licenseOf(src)
    return identifiersOf(src).license
end

-- ── Framework VFW (resource « core ») ───────────────────────────────
-- Deux façons d'obtenir le noyau :
--   1. shared_script '@core/imports.lua' → le global VFW est déjà prêt
--      (VFW = exports["core"]:getSharedObject())
--   2. sinon, on appelle nous-mêmes exports['core']:getSharedObject()

local frameworkSources = nil
local frameworkRetryAt = 0

local function playerGetter(core)
    if type(core) ~= 'table' then return nil end
    if type(core.GetPlayerFromId) == 'function' then return core.GetPlayerFromId end
    if type(core.GetPlayer) == 'function' then return core.GetPlayer end
    if type(core.Functions) == 'table' and type(core.Functions.GetPlayer) == 'function' then
        return core.Functions.GetPlayer
    end
    return nil
end

local function frameworkCandidates()
    local list = {}

    -- 1) import officiel du framework
    local imported = _G.VFW
    if type(imported) == 'table' then list[#list + 1] = imported end

    -- 2) appel direct de l'export
    local names
    if Config.Framework.export ~= '' then
        names = { Config.Framework.export }
    else
        names = { 'core', 'vfw', 'vfw_core', 'es_extended', 'esx', 'qb-core', 'qbx_core' }
    end

    local getters = {
        function(resource) return exports[resource]:getSharedObject() end,
        function(resource) return exports[resource]:GetSharedObject() end,
        function(resource) return exports[resource]:GetCoreObject() end,
    }

    for _, name in ipairs(names) do
        if GetResourceState(name) == 'started' then
            for _, getter in ipairs(getters) do
                local ok, object = pcall(getter, name)
                if ok and type(object) == 'table' then
                    list[#list + 1] = object
                    if type(object.core) == 'table' then list[#list + 1] = object.core end
                    break
                end
            end
        end
    end

    return list
end

local function frameworkObjects()
    if frameworkSources then return frameworkSources end
    if os.time() < frameworkRetryAt then return nil end
    frameworkRetryAt = os.time() + 5

    local list = frameworkCandidates()
    for _, candidate in ipairs(list) do
        if playerGetter(candidate) then
            frameworkSources = list
            print(('[%s] noyau VFW détecté'):format(resourceName))
            return list
        end
    end

    return nil
end

local function playerInfo(src)
    local sources = frameworkObjects()
    if not sources then return nil end

    for _, core in ipairs(sources) do
        local getter = playerGetter(core)
        if getter then
            local ok, player = pcall(getter, src)
            if not (ok and type(player) == 'table') then
                ok, player = pcall(getter, core, src)
            end

            if ok and type(player) == 'table' then
                local read, info = pcall(function()
                    local data = type(player.PlayerData) == 'table' and player.PlayerData or {}
                    local job = player.job or data.job
                    local identifier = player.identifier or player.charid or data.citizenid or data.identifier
                    local name = nil

                    if type(identifier) ~= 'string' and type(identifier) ~= 'number' then identifier = nil end

                    if type(player.getName) == 'function' then
                        local nameOk, value = pcall(player.getName, player)
                        if nameOk and type(value) == 'string' and value ~= '' then name = value end
                    end

                    local charinfo = data.charinfo
                    if not name and type(charinfo) == 'table' and charinfo.firstname then
                        name = ('%s %s'):format(tostring(charinfo.firstname), tostring(charinfo.lastname or ''))
                    end

                    local jobLabel = nil
                    if type(job) == 'table' then
                        local value = job.label or job.name
                        if type(value) == 'string' and value ~= '' then jobLabel = value end
                    end

                    if type(name) ~= 'string' or name == '' then name = nil end

                    return {
                        identifier = identifier and tostring(identifier) or nil,
                        job = jobLabel,
                        nom = name,
                    }
                end)

                if read and info then return info end
            end
        end
    end

    return nil
end

local function identityFields(fields, identity)
    if Config.Framework.afficherIdentite == false or not identity then return fields end

    if identity.identifier then
        fields[#fields + 1] = { name = 'Personnage', value = identity.identifier, inline = true }
    end
    if identity.job then
        fields[#fields + 1] = { name = 'Métier', value = identity.job, inline = true }
    end

    return fields
end

-- ── Stockage des bannissements ──────────────────────────────────────

local function loadBans()
    local raw = LoadResourceFile(resourceName, Config.Bans.fichier)
    if not raw or raw == '' then return end
    local decoded = json.decode(raw)
    if type(decoded) == 'table' then bans = decoded end
end

local function saveBans()
    SaveResourceFile(resourceName, Config.Bans.fichier, json.encode(bans), -1)
end

-- ── File d'envoi ────────────────────────────────────────────────────

local function sanitizeFields(fields)
    local clean = {}
    if type(fields) ~= 'table' then return clean end

    for index = 1, math.min(#fields, 25) do
        local field = fields[index]
        if type(field) == 'table' and field.name and field.value then
            local value = tostring(field.value)
            if value == '' then value = '—' end
            clean[#clean + 1] = {
                name = truncate(field.name, 256),
                value = truncate(value, 1024),
                inline = field.inline == true,
            }
        end
    end

    return clean
end

local function webhookFor(kind)
    local url = Config.Webhooks[kind]
    if not url or url == '' then url = Config.Webhooks.defaut end
    if not url or url == '' then return nil end
    return url
end

local function buildPayload(entry)
    return json.encode({
        username = Config.BotName,
        allowed_mentions = { parse = {} },
        embeds = { {
            title = truncate(entry.title, 256),
            description = truncate(entry.description, 4096),
            color = COLORS[entry.kind] or COLORS.custom,
            fields = entry.fields,
            footer = { text = truncate(Config.ServerName .. ' • FiveM', 2048) },
            timestamp = os.date('!%Y-%m-%dT%H:%M:%SZ'),
        } },
    })
end

local function enqueue(entry)
    if #queue >= Config.MaxQueue then table.remove(queue, 1) end
    queue[#queue + 1] = entry
end

local function dispatch(entry)
    local url = webhookFor(entry.kind)
    if not url then return end

    PerformHttpRequest(url, function(status)
        if status >= 200 and status < 300 then return end
        if entry.attempts < 3 then
            entry.attempts = entry.attempts + 1
            enqueue(entry)
        else
            print(('[%s] échec de l\'envoi du log (%s) : HTTP %s'):format(resourceName, entry.kind, tostring(status)))
        end
    end, 'POST', buildPayload(entry), { ['Content-Type'] = 'application/json' })
end

CreateThread(function()
    while true do
        local entry = table.remove(queue, 1)
        if entry then
            dispatch(entry)
            Wait(Config.SendDelay)
        else
            Wait(250)
        end
    end
end)

local function push(kind, title, description, fields)
    if kind ~= 'custom' and Config.Log[kind] == false then return end
    enqueue({
        kind = kind,
        title = title,
        description = description or '',
        fields = sanitizeFields(fields),
        attempts = 0,
    })
end

-- ── API pour tes autres scripts ─────────────────────────────────────

exports('Log', function(kind, title, description, fields)
    if type(kind) ~= 'string' or type(title) ~= 'string' then return false end
    push(truncate(kind, 32), truncate(title, 256), tostring(description or ''), fields)
    return true
end)

-- ── Connexions / déconnexions ───────────────────────────────────────

AddEventHandler('playerConnecting', function(_, _, deferrals)
    local src = source
    deferrals.defer()
    Wait(0)

    if Config.Bans.actif then
        local license = licenseOf(src)
        local ban = license and bans[license]
        if ban then
            deferrals.done(('Tu es banni de %s.\nRaison : %s'):format(Config.ServerName, ban.raison or 'aucune'))
            push('moderation', '⛔ Connexion refusée (banni)', GetPlayerName(src) or 'inconnu', {
                { name = 'Identifiant', value = license, inline = true },
                { name = 'Raison du ban', value = ban.raison or 'aucune', inline = true },
            })
            return
        end
    end

    deferrals.done()
end)

AddEventHandler('playerJoining', function()
    local src = source
    local identifiers = identifiersOf(src)
    local name = GetPlayerName(src) or 'inconnu'
    local identity = playerInfo(src)

    players[src] = {
        nom = name,
        license = identifiers.license,
        identifiants = identifiers,
        arrivee = os.time(),
        personnage = identity,
    }

    local shown = {}
    for _, kind in ipairs(Config.IdentifiantsAffiches) do
        if identifiers[kind] then shown[#shown + 1] = identifiers[kind] end
    end

    push('connexion', '📥 Connexion', ('**%s** a rejoint le serveur'):format(name), identityFields({
        { name = 'Identifiants', value = #shown > 0 and table.concat(shown, '\n') or '—', inline = false },
        { name = 'Joueurs connectés', value = tostring(#GetPlayers()), inline = true },
    }, identity))
end)

AddEventHandler('playerDropped', function(reason)
    local src = source
    local player = players[src]
    local name = player and player.nom or GetPlayerName(src) or 'inconnu'
    local played = player and duration(os.time() - player.arrivee) or '—'

    push('deconnexion', '📤 Déconnexion', ('**%s** a quitté le serveur'):format(name), identityFields({
        { name = 'Raison', value = tostring(reason or 'inconnue'), inline = true },
        { name = 'Temps de jeu', value = played, inline = true },
        { name = 'Joueurs connectés', value = tostring(#GetPlayers()), inline = true },
        { name = 'Identifiant', value = player and player.license or '—', inline = false },
    }, player and player.personnage))

    players[src] = nil
    lastDeath[src] = nil
end)

-- ── Chat ────────────────────────────────────────────────────────────

AddEventHandler('chatMessage', function(src, author, _, text)
    if Config.Log.chat == false then return end
    if src <= 0 or type(text) ~= 'string' then return end
    if #text < Config.Chat.minLength then return end
    if Config.Chat.ignorerCommandes and text:sub(1, 1) == '/' then return end

    local player = players[src]
    local name = player and player.nom or GetPlayerName(src) or tostring(author)

    push('chat', '💬 Chat', truncate(text, 1800), {
        { name = 'Joueur', value = name, inline = true },
        { name = 'Identifiant', value = player and player.license or '—', inline = true },
    })
end)

-- ── Personnage chargé (framework) ───────────────────────────────────

RegisterNetEvent('astra_logs:spawned', function()
    local src = source
    if Config.Log.personnage == false then return end

    local player = players[src]
    if not player or player.personnageLog then return end

    local identity = playerInfo(src)
    if not identity then return end

    player.personnage = identity
    player.personnageLog = true

    push('personnage', '🧩 Personnage chargé', ('**%s** est en jeu'):format(identity.nom or player.nom), identityFields({
        { name = 'Identifiant', value = player.license or '—', inline = false },
    }, identity))
end)

-- ── Morts ───────────────────────────────────────────────────────────

RegisterNetEvent('astra_logs:death', function(killer, weapon)
    local src = source
    if Config.Log.mort == false then return end
    if type(killer) ~= 'string' or type(weapon) ~= 'string' then return end

    local now = os.time()
    if lastDeath[src] and now - lastDeath[src] < 3 then return end
    lastDeath[src] = now

    local player = players[src]
    local name = player and player.nom or GetPlayerName(src) or 'inconnu'
    local ped = GetPlayerPed(src)
    local coords = ped ~= 0 and GetEntityCoords(ped) or nil
    local position = coords and ('%.0f, %.0f, %.0f'):format(coords.x, coords.y, coords.z) or '—'

    push('mort', '💀 Mort', ('**%s** est mort'):format(name), {
        { name = 'Tué par', value = truncate(killer, 100), inline = true },
        { name = 'Arme', value = truncate(weapon, 40), inline = true },
        { name = 'Position', value = position, inline = true },
    })
end)

-- ── Commandes de modération (loguées) ───────────────────────────────

local function reply(src, message)
    if src == 0 then
        print(('[%s] %s'):format(resourceName, message))
        return
    end
    TriggerClientEvent('chat:addMessage', src, { args = { '^3Astra Logs', message } })
end

local function targetFromArgs(args)
    local target = tonumber(args[1])
    if not target or target <= 0 or GetPlayerName(target) == nil then return nil end
    return target
end

local function reasonFromArgs(args)
    local reason = table.concat(args, ' ', 2)
    if reason == '' then reason = 'aucune raison' end
    return truncate(reason, 300)
end

RegisterCommand('logkick', function(src, args)
    local target = targetFromArgs(args)
    if not target then return reply(src, 'Joueur introuvable. Utilise l\'ID serveur (ex : /logkick 12 AFK).') end

    local reason = reasonFromArgs(args)
    local targetName = players[target] and players[target].nom or GetPlayerName(target)
    local admin = src == 0 and 'Console' or GetPlayerName(src)

    push('moderation', '👢 Expulsion', ('**%s** a été expulsé'):format(targetName), identityFields({
        { name = 'Par', value = admin, inline = true },
        { name = 'Raison', value = reason, inline = true },
        { name = 'Identifiant', value = players[target] and players[target].license or '—', inline = false },
    }, players[target] and players[target].personnage))

    DropPlayer(target, reason)
    reply(src, ('%s a été expulsé.'):format(targetName))
end, true)

RegisterCommand('logban', function(src, args)
    local target = targetFromArgs(args)
    if not target then return reply(src, 'Joueur introuvable. Utilise l\'ID serveur (ex : /logban 12 Triche).') end
    if not Config.Bans.actif then return reply(src, 'Les bannissements sont désactivés dans la config.') end

    local player = players[target]
    local license = player and player.license or licenseOf(target)
    if not license then return reply(src, 'Impossible de récupérer l\'identifiant "license" du joueur.') end

    local reason = reasonFromArgs(args)
    local targetName = player and player.nom or GetPlayerName(target)
    local admin = src == 0 and 'Console' or GetPlayerName(src)

    bans[license] = {
        nom = targetName,
        raison = reason,
        par = admin,
        date = os.time(),
    }
    saveBans()

    push('moderation', '🔨 Bannissement', ('**%s** a été banni'):format(targetName), identityFields({
        { name = 'Par', value = admin, inline = true },
        { name = 'Raison', value = reason, inline = true },
        { name = 'Identifiant', value = license, inline = false },
    }, player and player.personnage or playerInfo(target)))

    DropPlayer(target, ('Tu es banni de %s : %s'):format(Config.ServerName, reason))
    reply(src, ('%s est banni définitivement.'):format(targetName))
end, true)

RegisterCommand('logunban', function(src, args)
    if not Config.Bans.actif then return reply(src, 'Les bannissements sont désactivés dans la config.') end

    local license = args[1]
    if not license then return reply(src, 'Utilise : /logunban license:xxxx RAISON (ou sans "license:").') end
    if not license:find('^license:') then license = 'license:' .. license end

    local ban = bans[license]
    if not ban then return reply(src, 'Aucun bannissement trouvé pour cet identifiant.') end

    local reason = reasonFromArgs(args)
    local admin = src == 0 and 'Console' or GetPlayerName(src)
    bans[license] = nil
    saveBans()

    push('moderation', '🔓 Débannissement', ('**%s** a été débanni'):format(ban.nom or license), {
        { name = 'Par', value = admin, inline = true },
        { name = 'Raison', value = reason, inline = true },
        { name = 'Identifiant', value = license, inline = false },
    })

    reply(src, ('%s a été débanni.'):format(ban.nom or license))
end, true)

-- ── Démarrage ───────────────────────────────────────────────────────

loadBans()

AddEventHandler('onResourceStart', function(resource)
    if resource ~= resourceName then return end
    loadBans()

    local count = 0
    for _ in pairs(bans) do count = count + 1 end
    print(('[%s] prêt — webhooks Discord, %d bannissement(s) chargé(s)'):format(resourceName, count))

    if not webhookFor('connexion') then
        print(('[%s] attention : aucun webhook configuré dans Config.Webhooks.'):format(resourceName))
    end

    if not frameworkObjects() and Config.Framework.export ~= '' then
        print(('[%s] framework : export « %s » introuvable.'):format(resourceName, Config.Framework.export))
    end
end)

AddEventHandler('onResourceStop', function(resource)
    if resource ~= resourceName then return end
    saveBans()
end)
