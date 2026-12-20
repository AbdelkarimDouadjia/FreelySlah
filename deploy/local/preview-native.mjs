// Private, single-machine review. No repository .env files, external database,
// live providers, privileged bootstrap account or reset mode.
import { execFileSync, spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, realpathSync } from "node:fs";
import { createRequire } from "node:module";
import { createServer } from "node:net";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = realpathSync(resolve(dirname(fileURLToPath(import.meta.url)), "../.."));
const front = join(root, "frontend");
const state = join(process.env.LOCALAPPDATA || join(homedir(), ".local/share"), "FreelyPhase4", "campaign-stage-data");
const host = "127.0.0.2"; // Separate the browser session from the regular demo on 127.0.0.1.
const webPort = 8090, apiPort = 8890;
const origin = "http://" + host + ":" + webPort;
const target = "http://" + host + ":" + apiPort;
const version = execFileSync("git", ["rev-parse", "--short", "HEAD"], { cwd: root, encoding: "utf8" }).trim();
const mongo = "mongodb://127.0.0.1:27019/phase4_campaignStage?replicaSet=rs4&directConnection=true";
const clean = Object.fromEntries(Object.entries(process.env).filter(([key]) =>
  /^(?:PATH|SYSTEMROOT|WINDIR|COMSPEC|PATHEXT|TEMP|TMP|HOME|USERPROFILE|LOCALAPPDATA|APPDATA|LANG)$/i.test(key)));
const env = {
  ...clean,
  NODE_ENV: "development", PORT: String(apiPort), FREELY_REVIEW_LOOPBACK: "1",
  APP_VERSION: version, MONGO: mongo, FRONTEND_URL: origin, API_PUBLIC_URL: origin,
  JWT_KEY: randomBytes(48).toString("base64url"), DEMO_MODE: "true",
  ENABLE_MOCK_PAYMENTS: "true", LIVE_PAYMENTS_APPROVED: "false",
  CHARGILY_MODE: "test", AI_PROVIDER: "rules", MAIL_CAPTURE: "false",
};
const options = { cwd: state, env, windowsHide: true };
const { MongoClient } = createRequire(join(root, "api/package.json"))("mongodb");
const checkPort = port => new Promise((ok, fail) => {
  const probe = createServer();
  probe.once("error", fail);
  probe.listen({ host, port }, () => probe.close(ok));
});

async function prepareDatabase() {
  const client = new MongoClient(mongo, { serverSelectionTimeoutMS: 5000 });
  try {
    await client.connect();
    const db = client.db();
    const hello = await db.admin().command({ hello: 1 });
    if (hello.setName !== "rs4" || !hello.isWritablePrimary || db.databaseName !== "phase4_campaignStage") {
      throw new Error("Expected the local rs4 writable primary and dedicated stage database.");
    }
    const empty = !(await db.listCollections({}, { nameOnly:true }).hasNext());
    if (empty) {
      console.log("Initializing the empty, isolated review database.");
      execFileSync(process.execPath, [join(root, "api/scripts/seed.js")], { ...options, stdio: "ignore" });
    } else console.log("Reusing the isolated review database.");
  } finally {
    await client.close();
  }
}

let api, server, stopping = false;
async function stop() {
  if (stopping) return;
  stopping = true;
  if (api?.exitCode === null && !api.killed) api.kill();
  if (server) await server.close();
}
async function start() {
  mkdirSync(state, { recursive:true });
  if (existsSync(join(state, ".env"))) throw new Error("Review state must not contain a .env file.");
  await Promise.all([checkPort(webPort), checkPort(apiPort)]);
  const outDir = process.argv[2] ? resolve(process.argv[2]) : join(state, "build-" + version);
  if (!process.argv[2]) {
    const build = "import {build} from 'vite'; await build({envFile:false, build:{outDir:process.argv[1]}})";
    execFileSync(process.execPath, ["--input-type=module", "-e", build, outDir], {
      cwd:front, env:{...clean, VITE_DEV_API_TARGET:target}, windowsHide:true, stdio:"inherit",
    });
  }
  if (!existsSync(join(outDir, "index.html")) || !existsSync(join(outDir, "film/in-the-right-hands.mp4"))) {
    throw new Error("Missing the campaign production build.");
  }
  await prepareDatabase();
  api = spawn(process.execPath, [join(root, "api/server.js")], { ...options, stdio: "ignore" });
  api.once("exit", () => {
    if (!stopping) {
      process.exitCode = 1;
      console.error("The isolated API has stopped.");
      void stop();
    }
  });
  let ready = false;
  for (let i=0; i<100 && !stopping; i++) {
    const response = await fetch(target + "/api/health/ready", { signal: AbortSignal.timeout(1500) }).catch(() => null);
    if (response?.ok && (await response.json()).checks?.db === "ok") { ready = true; break; }
    await delay(400);
  }
  if (!ready) throw new Error("The isolated API did not become ready.");
  const { preview } = await import(pathToFileURL(join(front, "node_modules/vite/dist/node/index.js")));
  server = await preview({
    root: front, configFile:false, envFile:false, build:{ outDir },
    preview: {
      host, port:webPort, strictPort:true, cors:false, open:false,
      proxy:{
        "/api":{ target, changeOrigin:true }, "/uploads":{ target, changeOrigin:true },
        "/socket.io":{ target, changeOrigin:true, ws:true },
      },
    },
  });
  const result = await fetch(origin + "/api/health").then(res => res.json());
  if (result.version !== version) throw new Error("Unexpected API version.");
  console.log("Local review ready at " + origin + " (" + version + "). API PID " + api.pid);
}

process.once("SIGINT", stop);
process.once("SIGTERM", stop);
start().catch(async error => {
  console.error("Review startup failed.", error.message);
  process.exitCode = 1;
  await stop();
});
