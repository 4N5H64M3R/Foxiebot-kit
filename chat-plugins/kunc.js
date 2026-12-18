"use strict";

const { loadRandbats } = require("../data/randbats");

exports.game = "kunc";

let randbatsLoading = null;

async function ensureRandbatsLoaded(force = false) {
    if (Tools.Randbats && !force) return Tools.Randbats;
    if (!randbatsLoading || force) {
        randbatsLoading = loadRandbats(force)
            .then(pools => {
                Tools.Randbats = pools;
                return pools;
            })
            .finally(() => {
                randbatsLoading = null;
            });
    }
    return randbatsLoading;
}

// Warm cache on load without blocking startup
ensureRandbatsLoaded().catch(err => {
    if (typeof log === "function") {
        log("error", "Kunc randbats preload failed: " + err.message);
    }
});

class KuncGame extends Rooms.botGame {
    constructor(room, scorecap) {
        super(room);

        this.targetPokemon = null;
        this.targetMoveset = null;
        this.allowJoins = false;
        this.gameId = "kunc";
        this.gameName = "Kunc";
        this.roundNumber = 0;
        this.scorecap = Math.abs(parseInt(scorecap, 10) || 5);
        this.init();
    }

    init() {
        this.state = "started";
        if (this.scorecap <= 0) this.scorecap = 5;
        const cmdChar = (this.room && this.room.commandCharacter && this.room.commandCharacter[0]) || Config.defaultCharacter[0] || ".";
        this.sendRoom("A new game of Kunc is starting. Use ``" + cmdChar + "g`` to guess the Pokémon that the moveset belongs to. First to " + this.scorecap + " points wins.");
        this.initRound();
    }

    onGuess(user, answer) {
        if (!answer || toId(answer) !== toId(this.targetPokemon)) return;
        if (!(user.userid in this.users)) {
            this.users[user.userid] = new Rooms.botGamePlayer(user);
            this.users[user.userid].points = 0;
            this.userList.push(user.userid);
        }
        this.users[user.userid].points++;
        if (this.users[user.userid].points >= this.scorecap) {
            this.sendRoom(user.name + " has won the game!");
            const winResult = Leaderboard.onWin("kunc", this.room, user.userid, this.scorecap);
            if (winResult && typeof winResult.write === "function") winResult.write();
            this.destroy();
            return;
        }
        this.sendRoom(user.name + " got the correct answer - ``" + this.targetPokemon + "`` - and has " + this.users[user.userid].points + " points.");
        this.initRound();
    }

    initRound() {
        this.roundNumber++;
        this.determineQuestion();
        this.sendRoom("Round " + this.roundNumber + " | ``" + this.targetMoveset + ".``");
    }

    determineQuestion() {
        const pools = Tools.Randbats || {};
        const dex = Tools.Pokedex || {};
        const formats = Tools.Formats || {};
        const movedex = Tools.Movedex || {};

        const candidates = Object.keys(pools).filter(id => {
            const entry = dex[id];
            const formatEntry = formats[id];
            const tier = (formatEntry && formatEntry.tier) || (entry && entry.tier);
            return entry && entry.species && !["NFE", "LC", "CAP"].includes(tier);
        });

        if (!candidates.length) {
            this.targetPokemon = "Pikachu";
            this.targetMoveset = "Thunderbolt, Volt Switch, Grass Knot, Knock Off";
            return this.targetMoveset;
        }

        const pokemonId = Tools.shuffle(candidates.slice())[0];
        const poolEntry = pools[pokemonId];
        const dexEntry = dex[pokemonId];

        this.targetPokemon = dexEntry.species || poolEntry.species;

        const moves = Tools.shuffle(poolEntry.moves.slice());
        const moveset = [];
        const moveTypes = [];
        const rand = Math.random();
        let attackerType, boostingMove, healingMove, stabMove;

        for (const moveId of moves) {
            const move = movedex[moveId];
            if (!move) continue;

            if (move.boosts && (rand >= 0.65 || rand <= 0.25) && (move.boosts.atk || move.boosts.spa)) {
                attackerType = attackerType || (move.boosts.atk ? "Physical" : "Special");
                boostingMove = boostingMove || move.name;
            }
            if ((moveId === "wish" || moveId === "rest" || move.heal) && rand >= 0.5) {
                healingMove = healingMove || move.name;
            }
            if (Array.isArray(dexEntry.types) && dexEntry.types.includes(move.type) && (!attackerType || attackerType === move.category)) {
                stabMove = stabMove || move.name;
                if (!moveTypes[0]) moveTypes[0] = move.type;
                attackerType = attackerType || (move.category !== "Status" ? move.category : null);
            }
        }

        if (boostingMove) moveset.push(boostingMove);
        if (healingMove) moveset.push(healingMove);
        if (stabMove) moveset.push(stabMove);

        if (moveset.includes("Wish") && moves.includes("protect") && rand >= 0.65 && !moveset.includes("Protect")) {
            moveset.push("Protect");
        }
        if (moveset.includes("Rest") && moves.includes("sleeptalk") && rand >= 0.7 && !moveset.includes("Sleep Talk")) {
            moveset.push("Sleep Talk");
        }

        let hiddenPowerCheck = moveset.some(name => name.startsWith("Hidden Power"));
        const maxSteps = moves.length * 4;

        for (let i = 0; i < maxSteps && moveset.length < 4; i++) {
            const moveId = moves[i % moves.length];
            const move = movedex[moveId];
            const moveName = (move && move.name) || moveId;
            if (!moveName || moveset.includes(moveName)) continue;
            if (moveName === "Dream Eater") continue;
            if (moveName === "Sleep Talk" && !moveset.includes("Rest")) continue;
            if (move && i < moves.length && move.category === "Status") continue;
            if (move && move.boosts && i < moves.length * 3) continue;
            if (move && i < moves.length * 2 && moveTypes.includes(move.type)) continue;
            if (move && i < moves.length && attackerType && move.category !== attackerType) continue;
            if (moveName.startsWith("Hidden Power")) {
                if (hiddenPowerCheck) continue;
                hiddenPowerCheck = true;
            }

            moveset.push(moveName);
            if (move && move.type) moveTypes.push(move.type);
            if (move && move.category && move.category !== "Status") {
                attackerType = attackerType || move.category;
            }
        }

        this.targetMoveset = Tools.shuffle(moveset).join(", ");
        return this.targetMoveset;
    }

    getScoreBoard() {
        return "Points: " + Object.keys(this.users).sort().map(u => {
            return this.users[u].name + " (" + this.users[u].points + ")";
        }).join(", ");
    }
}

exports.commands = {
    kunc: function (target, room, user) {
        if (!room || !this.can("games")) return false;
        if (room.game) return this.send("There is already a game going on in this room! (" + room.game.gameName + ")");
        if (!Tools.Randbats) {
            this.send("Loading Gen 9 Random Battles sets, try again in a moment...");
            ensureRandbatsLoaded().catch(() => {});
            return false;
        }
        room.game = new KuncGame(room, target);
        return true;
    },
    kuncrefresh: function (target, room, user) {
        if (!room || !this.can("games")) return false;
        ensureRandbatsLoaded(true)
            .then(pools => {
                this.send("Refreshed Kunc Randbats cache (" + Object.keys(pools).length + " Pokémon).");
            })
            .catch(err => {
                this.send("Failed to refresh Randbats cache: " + err.message);
            });
    },
    kuncscore: function (target, room, user) {
        if (!room || !this.can("games") || !room.game || room.game.gameId !== "kunc") return false;
        this.send(room.game.getScoreBoard());
    },
    kuncskip: function (target, room, user) {
        if (!room || !this.can("games") || !room.game || room.game.gameId !== "kunc") return false;
        this.send("The correct answer was: " + room.game.targetPokemon);
        room.game.initRound();
    },
    kuncrepost: function (target, room, user) {
        if (!room || !this.can("games") || !room.game || room.game.gameId !== "kunc") return false;
        this.send("Repost - Round " + room.game.roundNumber + " | ``" + room.game.targetMoveset + ".``");
    },
};
