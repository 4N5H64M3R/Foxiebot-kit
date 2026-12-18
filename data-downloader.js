/**
 * Downloads raw data from Pokemon Showdown's server into ./data
 */
"use strict";

const https = require("https");
const fs = require("fs");
const path = require("path");

const baseUrl = "https://play.pokemonshowdown.com/data/";
const files = ["pokedex", "formats-data", "items", "moves", "abilities"];
const dataDir = path.join(process.cwd(), "data");

function download(key) {
    return new Promise((resolve, reject) => {
        const link = baseUrl + key + ".js";
        const req = https.get(link, res => {
            if (res.statusCode !== 200) {
                res.resume();
                return reject(new Error(`HTTP ${res.statusCode} for ${link}`));
            }
            let data = "";
            res.setEncoding("utf8");
            res.on("data", part => { data += part; });
            res.on("end", () => {
                const outPath = path.join(dataDir, key + ".js");
                const tmpPath = outPath + ".tmp";
                fs.writeFile(tmpPath, data, err => {
                    if (err) return reject(err);
                    fs.rename(tmpPath, outPath, renameErr => {
                        if (renameErr) return reject(renameErr);
                        resolve();
                    });
                });
            });
        });
        req.setTimeout(15000, () => req.destroy(new Error(`Timeout downloading ${link}`)));
        req.on("error", reject);
    });
}

function checkFiles() {
    return new Promise(resolve => {
        fs.readdir(dataDir, (err, dir) => {
            if (err) return resolve(true);
            if (files.some(f => !dir.includes(f + ".js"))) return resolve(true);
            resolve(false);
        });
    });
}

function downloadAll(forceDownload) {
    return new Promise((resolve, reject) => {
        fs.mkdirSync(dataDir, { recursive: true });
        checkFiles()
            .then(reqDownload => {
                if (!reqDownload && !forceDownload) return resolve();
                console.log("Starting download of files.");
                return Promise.all(files.map(key => download(key))).then(() => {
                    console.log("Completed download.");
                    resolve();
                });
            })
            .catch(reject);
    });
}

module.exports = downloadAll;
