local lastDeath = 0
local spawnedOnce = false

-- Prévient le serveur une fois que le personnage existe (framework chargé)
AddEventHandler('playerSpawned', function()
    if spawnedOnce then return end
    spawnedOnce = true
    TriggerServerEvent('astra_logs:spawned')
end)

AddEventHandler('gameEventTriggered', function(name, args)
    if name ~= 'CEventNetworkEntityDamage' then return end
    if Config.Log.mort == false then return end

    local victim = args[1]
    local victimDied = args[4]
    if not victimDied or victim ~= PlayerPedId() then return end

    local now = GetGameTimer()
    if now - lastDeath < 5000 then return end
    lastDeath = now

    local attacker = args[2]
    local weaponHash = args[7] or 0
    local killer = 'environnement'

    if attacker == PlayerPedId() then
        killer = 'soi-même'
    elseif attacker ~= 0 and DoesEntityExist(attacker) and IsPedAPlayer(attacker) then
        local index = NetworkGetPlayerIndexFromPed(attacker)
        if index and index ~= -1 then
            killer = GetPlayerName(index) or 'joueur inconnu'
        end
    elseif attacker ~= 0 and DoesEntityExist(attacker) then
        killer = 'PNJ / véhicule'
    end

    TriggerServerEvent('astra_logs:death', killer, ('0x%08X'):format(weaponHash))
end)
