"use strict";

const https = require("https");
const fs = require("fs");
const path = require("path");
const { URL } = require("url");

const URL_ENDPOINT = "https://data.pkmn.cc/randbats/gen9randombattle.json";
const DATA_DIR = path.join(process.cwd(), "data");
const CACHE_PATH = path.join(DATA_DIR, "gen9randombattle.json");
const MAX_AGE_MS = 24 * 60 * 60 * 1000;

let cache = null;

function fallbackToId(str) {
    if (typeof toId === "function") return toId(str);
    return String(str || "").toLowerCase().replace(/[^a-z0-9]+/g, "");
}

function fetchJson(targetUrl, redirects = 5) {
    return new Promise((resolve, reject) => {
        const req = https.get(targetUrl, res => {
            if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location && redirects > 0) {
                res.resume();
                const nextUrl = new URL(res.headers.location, targetUrl).toString();
                return resolve(fetchJson(nextUrl, redirects - 1));
            }
            if (res.statusCode !== 200) {
                res.resume();
                return reject(new Error(`HTTP ${res.statusCode} for ${targetUrl}`));
            }
            let body = "";
            res.setEncoding("utf8");
            res.on("data", chunk => { body += chunk; });
            res.on("end", () => {
                try {
                    resolve(JSON.parse(body));
                } catch (err) {
                    reject(err);
                }
            });
        });
        req.setTimeout(15000, () => req.destroy(new Error("Request timed out")));
        req.on("error", reject);
    });
}

function extractMoves(entry) {
    const moves = new Set();
    if (!entry || typeof entry !== "object") return [];

    if (Array.isArray(entry.moves)) {
        for (const m of entry.moves) {
            const id = fallbackToId(m);
            if (id) moves.add(id);
        }
    }
    if (entry.roles && typeof entry.roles === "object") {
        for (const role of Object.values(entry.roles)) {
            if (role && Array.isArray(role.moves)) {
                for (const m of role.moves) {
                    const id = fallbackToId(m);
                    if (id) moves.add(id);
                }
            }
        }
    }
    return Array.from(moves);
}

function normalize(raw) {
    const out = {};
    for (const [species, entry] of Object.entries(raw || {})) {
        const id = fallbackToId(species);
        const moves = extractMoves(entry);
        if (id && moves.length >= 4) {
            out[id] = { species, moves };
        }
    }
    return out;
}

async function loadRandbats(force = false) {
    if (cache && !force) return cache;
    fs.mkdirSync(DATA_DIR, { recursive: true });

    if (!force && fs.existsSync(CACHE_PATH)) {
        const age = Date.now() - fs.statSync(CACHE_PATH).mtimeMs;
        try {
            const parsed = JSON.parse(fs.readFileSync(CACHE_PATH, "utf8"));
            cache = parsed;
            if (age < MAX_AGE_MS) return cache;
        } catch (_) {
            // Re-download if cached file is unreadable/corrupt
        }
    }

    try {
        const raw = await fetchJson(URL_ENDPOINT);
        const normalized = normalize(raw);
        const tmpPath = CACHE_PATH + ".tmp";
        fs.writeFileSync(tmpPath, JSON.stringify(normalized));
        fs.renameSync(tmpPath, CACHE_PATH);
        cache = normalized;
        return cache;
    } catch (err) {
        if (cache) return cache;
        throw err;
    }
}

module.exports = { loadRandbats };
      
