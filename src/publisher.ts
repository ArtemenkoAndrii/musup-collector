import { PubSub } from "@google-cloud/pubsub";
import { config } from "./config";
import type { NormalizedMessage } from "./normalize";

if (!config.gcpProjectId) {
  throw new Error("GCP_PROJECT_ID is required");
}

if (!config.pubsubTopic) {
  throw new Error("PUBSUB_TOPIC is required");
}

const pubSub = new PubSub({
  projectId: config.gcpProjectId,
});

const topic = pubSub.topic(config.pubsubTopic);

export async function publishWhatsappMessage(
  message: NormalizedMessage
): Promise<string> {
  const data = Buffer.from(JSON.stringify(message), "utf8");

  return topic.publishMessage({
    data,
    attributes: {
      source: "whatsapp",
      schemaVersion: String(message.schemaVersion),
      chatJid: message.chatJid,
      messageType: message.messageType,
      fromMe: String(message.fromMe),
    },
  });
}
