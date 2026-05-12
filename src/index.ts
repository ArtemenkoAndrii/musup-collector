import makeWASocket, {
  DisconnectReason,
  fetchLatestBaileysVersion,
  useMultiFileAuthState,
} from "@whiskeysockets/baileys";
import { Boom } from "@hapi/boom";
import P from "pino";
import qrcode from "qrcode-terminal";
import { config } from "./config";
import { normalizeMessage } from "./normalize";
import { publishWhatsappMessage } from "./publisher";
import { appLogger } from "./appLogger";

const chatNameCache = new Map<string, string>();

function isAllowedChat(chatJid: string): boolean {
  if (config.allowedChatJids.length === 0) return true;
  return config.allowedChatJids.includes(chatJid);
}

function isGroupChat(chatJid: string): boolean {
  return chatJid.endsWith("@g.us");
}

function jidToReadableId(jid: string): string {
  return jid
    .replace("@s.whatsapp.net", "")
    .replace("@g.us", "")
    .replace("@lid", "");
}

async function resolveChatName(
  sock: any,
  chatJid: string,
  pushName?: string
): Promise<string> {
  const cached = chatNameCache.get(chatJid);
  if (cached) return cached;

  if (isGroupChat(chatJid)) {
    try {
      const metadata = await sock.groupMetadata(chatJid);
      const groupName = metadata?.subject;

      if (groupName) {
        chatNameCache.set(chatJid, groupName);
        return groupName;
      }
    } catch (err) {
      appLogger.warn("⚠️ Failed to resolve group name", {
        chatJid,
        err,
      });
    }
  }

  const contact = sock.contacts?.[chatJid];

  const contactName =
    contact?.name ||
    contact?.notify ||
    contact?.verifiedName ||
    pushName ||
    jidToReadableId(chatJid);

  chatNameCache.set(chatJid, contactName);
  return contactName;
}

async function startCollector() {
  const logger = P({ level: config.logLevel });

  appLogger.info("🚀 Starting WhatsApp collector", {
    appEnv: config.appEnv,
    authDir: config.authDir,
    pubsubTopic: config.pubsubTopic,
    allowedChatsCount: config.allowedChatJids.length,
  });

  const { state, saveCreds } = await useMultiFileAuthState(config.authDir);
  const { version } = await fetchLatestBaileysVersion();

  const sock = makeWASocket({
    version,
    auth: state,
    logger,
    printQRInTerminal: false,
    syncFullHistory: false,
  });

  sock.ev.on("creds.update", saveCreds);

  sock.ev.on("connection.update", async (update) => {
    const { connection, lastDisconnect, qr } = update;

    if (qr) {
      appLogger.info("\nScan this QR with WhatsApp Linked Devices:\n");
      qrcode.generate(qr, { small: true });
    }

    if (connection === "open") {
      appLogger.info("✅ WhatsApp connected", {
        pubsubTopic: config.pubsubTopic,
      });
    }

    if (connection === "close") {
      const statusCode = (lastDisconnect?.error as Boom | undefined)?.output
        ?.statusCode;

      const shouldReconnect = statusCode !== DisconnectReason.loggedOut;

      appLogger.warn("❌ WhatsApp disconnected", {
        statusCode,
        shouldReconnect,
      });

      if (shouldReconnect) {
        setTimeout(() => {
          startCollector().catch((err) => {
            appLogger.error("Reconnect failed", err);
          });
        }, 5000);
      } else {
        appLogger.error(
          "Logged out. Delete auth folder and scan QR again."
        );
      }
    }
  });

  sock.ev.on("messages.upsert", async ({ messages, type }) => {
    // For MVP, process only new live messages.
    // Ignore history sync / append / replace / prepend events.
    if (type !== "notify") return;

    for (const message of messages) {
      const normalized = normalizeMessage(message);

      if (!normalized) continue;

      // Ignore WhatsApp statuses.
      if (normalized.chatJid === "status@broadcast") continue;

      // Process only explicitly allowed chats.
      // If ALLOWED_CHAT_JIDS is empty, all chats are allowed for discovery.
      if (!isAllowedChat(normalized.chatJid)) continue;

      // Ignore protocol/system/history/crypto events and media without captions.
      if (!normalized.text) continue;

      const chatName = await resolveChatName(
        sock,
        normalized.chatJid,
        message.pushName ?? undefined
      );

      try {
        const pubsubMessageId = await publishWhatsappMessage(normalized);

        appLogger.debug("📩 WhatsApp message published", {
          pubsubMessageId,
          eventType: type,
          chatName,
          chatJid: normalized.chatJid,
          senderJid: normalized.senderJid,
          pushName: message.pushName,
          fromMe: normalized.fromMe,
          timestamp: normalized.timestamp,
          messageType: normalized.messageType,
          text: normalized.text,
        });
      } catch (err) {
        appLogger.error("❌ Failed to publish WhatsApp message", {
          err,
          eventType: type,
          chatName,
          chatJid: normalized.chatJid,
          senderJid: normalized.senderJid,
          pushName: message.pushName,
          fromMe: normalized.fromMe,
          timestamp: normalized.timestamp,
          messageType: normalized.messageType,
          text: normalized.text,
        });
      }
    }
  });
}

startCollector().catch((err) => {
  appLogger.error("Fatal collector error", err);
  process.exit(1);
});
