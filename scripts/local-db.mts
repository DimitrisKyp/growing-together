// A private PostgreSQL server for this project, stored in your user folder. It uses the PostgreSQL programs
// installed on the PC, but is separate from the PostgreSQL service and from other projects. No admin rights needed.
//
//   npm run db:init     one-time setup: server, development and test databases, addresses in .env.local
//   npm run db:start    start it (after each reboot)
//   npm run db:stop     stop it
//   npm run db:status   is it running?
//
// PG_BIN (PostgreSQL's bin folder) and LOCAL_DB_DIR can be set to use other locations.
import { spawn, spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const PORT = 5434;
const DB_NAME = "growing_together";
const TEST_DB_NAME = "growing_together_test";
const DB_USER = "app";

const PG_BIN = process.env.PG_BIN ?? "C:\\Program Files\\PostgreSQL\\17\\bin";
const ROOT = process.env.LOCAL_DB_DIR ?? path.join(process.env.LOCALAPPDATA ?? path.join(os.homedir(), ".local"), "growing-together");
const DATA_DIR = path.join(ROOT, "pgdata");
const LOG_FILE = path.join(ROOT, "postgres.log");
const ADMIN_PASSWORD_FILE = path.join(ROOT, "postgres-admin-password.txt");
const ENV_FILE = path.join(process.cwd(), ".env.local");

const program = (name: string) => path.join(PG_BIN, process.platform === "win32" ? `${name}.exe` : name);

function run(name: string, args: string[], options: { input?: string; env?: Record<string, string> } = {}) {
  const result = spawnSync(program(name), args, { input: options.input, env: { ...process.env, ...options.env }, encoding: "utf8" });
  if (result.error) throw result.error;
  return result;
}

const isRunning = () => run("pg_ctl", ["status", "-D", DATA_DIR]).status === 0;

// Started in a hidden console of its own: otherwise Ctrl+C in this terminal would also stop the database.
function startDetached() {
  return new Promise<number | null>((resolve, reject) => {
    const child = spawn(program("pg_ctl"), ["start", "-D", DATA_DIR, "-l", LOG_FILE, "-w"], {
      detached: true,
      windowsHide: true,
      stdio: "ignore",
    });
    child.on("error", reject);
    child.on("exit", resolve);
  });
}

async function start() {
  if (!fs.existsSync(DATA_DIR)) throw new Error("No local database yet. Run: npm run db:init");
  if (isRunning()) return console.log(`Already running on port ${PORT}.`);
  if ((await startDetached()) !== 0) throw new Error(`Could not start. See ${LOG_FILE}`);
  console.log(`Started on port ${PORT}.`);
}

function stop() {
  if (!isRunning()) return console.log("Not running.");
  if (run("pg_ctl", ["stop", "-D", DATA_DIR, "-m", "fast", "-w"]).status !== 0) throw new Error(`Could not stop. See ${LOG_FILE}`);
  console.log("Stopped.");
}

function writeEnvValues(values: Record<string, string>) {
  let text = fs.existsSync(ENV_FILE) ? fs.readFileSync(ENV_FILE, "utf8") : "";
  for (const [key, value] of Object.entries(values)) {
    const line = `${key}=${value}`;
    const existing = new RegExp(`^${key}=.*$`, "m");
    text = existing.test(text) ? text.replace(existing, () => line) : `${text.trimEnd()}\n${line}\n`;
  }
  fs.writeFileSync(ENV_FILE, text);
}

async function init() {
  if (fs.existsSync(DATA_DIR)) throw new Error(`A local database already exists in ${DATA_DIR}.`);
  fs.mkdirSync(ROOT, { recursive: true });

  // Hex: only letters and digits, so the passwords never need encoding inside an address.
  const adminPassword = randomBytes(18).toString("hex");
  const appPassword = randomBytes(18).toString("hex");
  fs.writeFileSync(ADMIN_PASSWORD_FILE, `${adminPassword}\n`);

  console.log(`Creating a database server in ${DATA_DIR} ...`);
  const created = run("initdb", [
    ...["-D", DATA_DIR, "-U", "postgres", `--pwfile=${ADMIN_PASSWORD_FILE}`, "--auth=scram-sha-256", "--encoding=UTF8"],
    // ICU sorts Greek and English text properly, whatever the language of the PC.
    ...["--locale-provider=icu", "--icu-locale=en-US", "--lc-messages=C"],
  ]);
  if (created.status !== 0) throw new Error(`initdb failed:\n${created.stderr}`);

  // Reachable only from this PC.
  fs.appendFileSync(path.join(DATA_DIR, "postgresql.conf"), `\n# growing-together\nport = ${PORT}\nlisten_addresses = 'localhost'\n`);
  await start();

  // Sent through stdin, because command-line arguments are visible to other programs.
  const setup = run("psql", ["-h", "localhost", "-p", String(PORT), "-U", "postgres", "-d", "postgres", "-v", "ON_ERROR_STOP=1", "-q"], {
    env: { PGPASSWORD: adminPassword },
    input: [
      `CREATE ROLE ${DB_USER} WITH LOGIN PASSWORD '${appPassword}';`,
      `CREATE DATABASE ${DB_NAME} OWNER ${DB_USER};`,
      `CREATE DATABASE ${TEST_DB_NAME} OWNER ${DB_USER};`,
    ].join("\n"),
  });
  if (setup.status !== 0) throw new Error(`Creating the databases failed:\n${setup.stderr}`);

  const address = (database: string) => `postgresql://${DB_USER}:${appPassword}@localhost:${PORT}/${database}`;
  writeEnvValues({
    DATABASE_URL: address(DB_NAME),
    DATABASE_DIRECT_URL: address(DB_NAME),
    TEST_DATABASE_URL: address(TEST_DB_NAME),
  });
  // Signs session cookies. Made here, so nobody copies one from a tutorial; an existing one is kept.
  if (!/^BETTER_AUTH_SECRET=.+$/m.test(fs.readFileSync(ENV_FILE, "utf8"))) {
    writeEnvValues({ BETTER_AUTH_SECRET: randomBytes(32).toString("hex") });
  }

  console.log(`Databases ${DB_NAME} and ${TEST_DB_NAME} are ready; their addresses are in .env.local.`);
}

const commands: Record<string, () => void | Promise<void>> = {
  init,
  start,
  stop,
  status: () => console.log(fs.existsSync(DATA_DIR) && isRunning() ? `Running on port ${PORT}.` : "Not running."),
};

const name = process.argv[2] ?? "";
if (!Object.hasOwn(commands, name)) {
  console.error(`Usage: node scripts/local-db.mts <${Object.keys(commands).join("|")}>`);
  process.exit(1);
}
try {
  await commands[name]();
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
}
