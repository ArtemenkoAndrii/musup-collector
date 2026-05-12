# musup-collector

A WhatsApp message collector that listens for incoming messages via the [Baileys](https://github.com/WhiskeySockets/Baileys) multi-device API and publishes them to **Google Cloud Pub/Sub** for downstream processing.

---

## Table of Contents

- [Features](#features)
- [Architecture](#architecture)
- [Prerequisites](#prerequisites)
- [Getting Started](#getting-started)
  - [Installation](#installation)
  - [Environment Variables](#environment-variables)
  - [Running Locally](#running-locally)
- [Docker](#docker)
  - [Build](#build)
  - [Run](#run)
- [Deployment (GCP VM)](#deployment-gcp-vm)
- [Project Structure](#project-structure)
- [License](#license)

---

## Features

- 📱 Connects to WhatsApp via the multi-device protocol (no phone required after initial QR scan).
- 🔍 Normalizes raw Baileys messages into a clean, versioned schema (`schemaVersion: 1`).
- ☁️ Publishes messages to a Google Cloud Pub/Sub topic with useful attributes (`source`, `chatJid`, `messageType`, `fromMe`).
- 🔒 Supports chat allow-listing — process only specific group/private chats.
- 🔄 Auto-reconnects on transient disconnections with a 5-second back-off.
- 🐳 Ships with a production-ready, multi-stage Dockerfile.

---

## Architecture

```
WhatsApp ──▶ Baileys (WebSocket) ──▶ musup-collector ──▶ GCP Pub/Sub
```

---

## Prerequisites

| Tool | Version |
|------|---------|
| [Node.js](https://nodejs.org/) | ≥ 22 |
| [npm](https://www.npmjs.com/) | ≥ 9 |
| [Google Cloud SDK](https://cloud.google.com/sdk) | latest (for deployment) |
| [Podman](https://podman.io/) or [Docker](https://www.docker.com/) | latest (optional) |

You also need:
- A **GCP project** with Pub/Sub enabled.
- A **service account key** JSON file (e.g. `mas-home-*.json`) with Pub/Sub Publisher permissions.

---

## Getting Started

### Installation

```bash
npm install
```

### Environment Variables

Create a `.env.local` file (or `.env.vm` for VM deployment) in the project root:

| Variable | Required | Description | Default |
|---|---|---|---|
| `APP_ENV` | No | Application environment (`local` \| `vm`) | `local` |
| `AUTH_DIR` | No | Path to Baileys auth state directory | `./auth` |
| `LOG_LEVEL` | No | Baileys/Pino log level (`silent`, `info`, `debug`, …) | `silent` |
| `APP_LOG_LEVEL` | No | Application log level (`debug`, `info`, `warn`, `error`) | `debug` |
| `GCP_PROJECT_ID` | **Yes** | Google Cloud project ID | — |
| `PUBSUB_TOPIC` | **Yes** | Pub/Sub topic name to publish messages to | — |
| `ALLOWED_CHAT_JIDS` | No | Comma-separated list of chat JIDs to process (empty = all) | — |
| `GOOGLE_APPLICATION_CREDENTIALS` | **Yes** | Path to the GCP service account key JSON file | — |

### Running Locally

**Development (with hot-reload via tsx):**

```bash
npm run dev:local
```

**Production build:**

```bash
npm run build
npm start
```

On the first run, a QR code is printed to the terminal — scan it with **WhatsApp → Linked Devices** to authenticate. Session credentials are saved in the `auth/` directory for subsequent runs.

---

## Docker

### Build

```bash
# Using Podman
podman build -t musup-collector:latest .

# Using Docker
docker build -t musup-collector:latest .
```

### Run

```powershell
# PowerShell (Podman)
podman run --rm `
  --name musup-collector `
  --env-file .env.local `
  -v "${PWD}\auth:/app/auth" `
  -v "${PWD}\mas-home-9c8f55c807e0.json:/app/mas-home-9c8f55c807e0.json" `
  musup-collector:latest
```

```bash
# Bash (Docker)
docker run --rm \
  --name musup-collector \
  --env-file .env.local \
  -v "$PWD/auth:/app/auth" \
  -v "$PWD/mas-home-9c8f55c807e0.json:/app/mas-home-9c8f55c807e0.json" \
  musup-collector:latest
```

---

## Deployment (GCP VM)

Below is a step-by-step guide for deploying to a GCP Compute Engine VM.

### 1. Save & transfer the image

```bash
podman save -o musup-collector.tar musup-collector:latest

gcloud compute scp ./musup-collector.tar musup-collector-vm:/home/AndriiArtemenko/musup-collector.tar \
  --project=mas-home \
  --zone=us-central1-a
```

### 2. SSH into the VM

```bash
gcloud compute ssh musup-collector-vm \
  --project=mas-home \
  --zone=us-central1-a
```

### 3. Load the image & prepare the app directory

```bash
docker load -i ~/musup-collector.tar

rm -rf ~/musup-collector/auth
mkdir -p ~/musup-collector/auth
cd ~/musup-collector
```

### 4. Configure environment

```bash
nano .env.vm
```

### 5. Run the container

```bash
# Stop old container if exists
docker stop musup-collector || true
docker rm musup-collector || true

# Start new container
docker run -d \
  --name musup-collector \
  --restart unless-stopped \
  --env-file .env.vm \
  -v "$PWD/auth:/app/auth" \
  localhost/musup-collector:latest
```

### 6. Verify

```bash
docker ps
docker logs -f musup-collector
```

---

## Project Structure

```
musup-collector/
├── src/
│   ├── index.ts          # Entry point — WhatsApp socket, event handlers, reconnect logic
│   ├── config.ts         # Environment variable loading & app configuration
│   ├── normalize.ts      # Raw Baileys message → NormalizedMessage schema
│   ├── publisher.ts      # Google Cloud Pub/Sub publishing
│   └── appLogger.ts      # Lightweight leveled logger
├── auth/                 # Baileys multi-device auth state (git-ignored)
├── Dockerfile            # Production container image
├── tsconfig.json         # TypeScript configuration
├── package.json          # Dependencies & scripts
└── README.md
```

---

## License

*No license specified yet. Add a `LICENSE` file to declare how this project may be used.*
