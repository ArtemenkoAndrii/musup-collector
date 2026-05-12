import dotenv from "dotenv";

const appEnv = process.env.APP_ENV || "local";
const envFile = appEnv === "vm" ? ".env.vm" : ".env.local";

dotenv.config({ path: envFile });

export const config = {
  appEnv,
  authDir: process.env.AUTH_DIR || "./auth",
  logLevel: process.env.LOG_LEVEL || "silent",
  appLogLevel: process.env.APP_LOG_LEVEL || "debug",

  allowedChatJids: (process.env.ALLOWED_CHAT_JIDS || "")
    .split(",")
    .map((x) => x.trim())
    .filter(Boolean),

  gcpProjectId: process.env.GCP_PROJECT_ID || "",
  pubsubTopic: process.env.PUBSUB_TOPIC || "",
};
