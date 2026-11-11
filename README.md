# Astra Nova — Logs Discord

Deux briques pour journaliser ton serveur dans Discord :

- **`fivem/astra_logs`** — resource FiveM autonome qui envoie les logs (connexions, chat, morts, kick / ban / unban, personnage via ton core) **directement dans des webhooks Discord**. Aucun bot, aucun port à ouvrir.
- **`bot/`** — bot Discord optionnel qui crée la catégorie « Salon Logs » et journalise les événements du serveur Discord (messages, membres, modération, vocaux, salons, webhooks).

## Démarrage rapide — FiveM

1. Copie `fivem/astra_logs` dans `resources/`.
2. Colle l'URL de ton webhook Discord dans `shared/config.lua` → `Config.Webhooks.defaut`.
3. `ensure astra_logs` dans le `server.cfg`.

Détails : [`fivem/astra_logs/README.md`](fivem/astra_logs/README.md)

## Démarrage rapide — bot (optionnel)

```bash
cd bot
npm install
cp .env.example .env   # colle DISCORD_TOKEN
npm start
```

Détails : [`bot/README.md`](bot/README.md)

## Framework

La resource FiveM ne dépend pas d'`es_extended` : elle détecte ton noyau via `GetSharedObject` / `GetCoreObject` (exports `core`, `vfw`, `es_extended`, `qb-core`, `qbx_core`…) et gère une base custom qui expose `{ core = <noyau> }`.
