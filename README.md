# AutoPulse Telemetry Engine

Plataforma orientada a eventos (*Event-Driven Architecture*) para **ingestão, processamento e monitoramento de telemetria veicular em alta escala**, construída com **Node.js**, **NestJS (Fastify)**, **React**, **Eclipse Mosquitto**, **Apache Kafka (KRaft)**, **Redis** e **TimescaleDB**.

![Demonstração do AutoPulse Ops Center](./docs/assets/autopulse-demo.gif)

---

## Visão Executiva

O **AutoPulse Telemetry Engine** resolve os principais gargalos de sistemas IoT automotivos conectando centenas de veículos simultâneos sem acoplamento síncrono ao banco de dados:

- **Borda leve e resiliente:** Veículos simulados em `worker_threads` publicam leituras contínuas via **MQTT** no **Eclipse Mosquitto**.
- **Ingestão de alta vazão:** O `ingestion-gateway` (**NestJS + Fastify**) valida contratos com **Zod** (`@autopulse/shared`), descarta *poison pills* sem bloquear o Event Loop e publica em micro-lotes comprimidos (`GZIP`) no **Apache Kafka** usando `vin` como *Partition Key*.
- **Isolamento Hot Path vs. Cold Path:**
  - **Hot Path (`emergency-hot-path-group`):** Detecta acionamento de airbag e superaquecimento (`> 115°C`) em baixa latência, garante idempotência com `SET NX` (TTL 24h) no **Redis** e dispara alertas via **Redis Pub/Sub + Socket.IO**.
  - **Cold Path (`storage-cold-path-group`):** Agrupa eventos em memória (**500 registros ou 2.000ms**), realiza *Bulk Insert* (`UNNEST ... ON CONFLICT DO NOTHING`) no **TimescaleDB**, atualiza o *Digital Twin* no **Redis** e só então faz *commit* dos offsets no Kafka.

---

## Arquitetura do Sistema

```mermaid
flowchart LR
    SIM["Fleet Simulator<br/>(500 Veículos · Worker Threads · :3005)"]
    MQTT["Eclipse Mosquitto<br/>(Broker MQTT · :1883)"]
    GW["Ingestion Gateway<br/>(NestJS + Fastify · Zod · Micro-batch GZIP · :3001)"]
    KAFKA["Apache Kafka (KRaft)<br/>Tópico: vehicle-telemetry-raw (key: vin)"]

    subgraph PROC["Telemetry Processor (NestJS · :3002)"]
        HOT["Hot Path Worker<br/>(emergency-hot-path-group)"]
        COLD["Cold Path Worker<br/>(storage-cold-path-group · 500 / 2s)"]
        WS["OpsRealtimeService<br/>(Socket.IO + Consumer Lag Admin)"]
    end

    REDIS[("Redis<br/>idempotency:* · alerts:active<br/>Pub/Sub alerts:critical · digital-twin:{vin}")]
    TSDB[("TimescaleDB<br/>Hypertable: telemetry_history")]
    UI["Ops Dashboard<br/>(React + Vite + Tailwind + Nginx · :5173)"]

    SIM -->|"vehicles/{vin}/telemetry (MQTT)"| MQTT
    MQTT -->|"Assina vehicles/+/telemetry"| GW
    SIM -.->|"Controles HTTP (/simulate/*)"| UI
    GW -->|"Produce (key=vin, GZIP)"| KAFKA
    KAFKA -->|"Consume (baixa latência)"| HOT
    KAFKA -->|"Consume (autoCommit=false)"| COLD
    HOT -->|"SET NX + HSET + PUBLISH"| REDIS
    COLD -->|"Bulk Insert (UNNEST)"| TSDB
    COLD -->|"Pipeline SET digital-twin:{vin}"| REDIS
    REDIS -->|"Pub/Sub alerts:critical + SCAN"| WS
    WS <-->|"WebSocket (alert:critical / ops:snapshot)"| UI
```

---

## Demonstração Visual do Dashboard

| Operação Normal (500 veículos) | Emergências Hot Path (Airbag + Motor) |
| :---: | :---: |
| ![Operação Normal](./docs/assets/dashboard-overview.png) | ![Emergências Ativas](./docs/assets/dashboard-emergency.png) |

| Pico de Tráfego (~3.900 msg/s e Lag) | Pós-Despacho de Resgate |
| :---: | :---: |
| ![Pico de Tráfego](./docs/assets/dashboard-spike.png) | ![Emergência Resolvida](./docs/assets/dashboard-resolved.png) |

---

## Stack & Portas

| Componente | Tecnologia | Porta | Função |
| --- | --- | --- | --- |
| **Ops Dashboard** | React + Vite + Tailwind + Nginx | `5173` | Central de Operações e Engenharia em tempo real |
| **Ingestion Gateway** | NestJS + Fastify + `mqtt` + `kafkajs` | `3001` | Ponte MQTT/HTTP → Kafka (`POST /v1/telemetry`, `GET /metrics`) |
| **Telemetry Processor** | NestJS + `kafkajs` + `ioredis` + `pg` + `socket.io` | `3002` | Hot Path, Cold Path, Socket.IO (`GET /health`, `GET /metrics`, `/ops/*`) |
| **Fleet Simulator** | Node.js `worker_threads` + Fastify | `3005` | Simulador de 500 veículos e API de cenários (`/simulate/*`) |
| **Kafka UI** | `provectuslabs/kafka-ui` | `8080` | Inspeção visual de tópicos, partições e *Consumer Lag* |
| **Eclipse Mosquitto** | `eclipse-mosquitto:2.0` | `1883` / `9001` | Broker MQTT na borda |
| **Apache Kafka** | `apache/kafka:3.9.0` (KRaft) | `29092` | Backbone distribuído (sem Zookeeper) |
| **Redis** | `redis:7.4-alpine` | `6379` | *Digital Twin*, idempotência e Pub/Sub |
| **TimescaleDB** | `timescale/timescaledb:latest-pg16` | `5432` | Série temporal histórica (`telemetry_history`) |

---

## Guia Rápido de Execução

### 1. Execução Completa via Docker (Recomendado)

Não requer Node.js ou `pnpm` instalados localmente:

```bash
# Sobe toda a infraestrutura + os 4 serviços de aplicação
docker compose up -d --build

# Acompanhar saúde dos containers
docker compose ps
```

Acesse:
- **Ops Dashboard:** `http://localhost:5173`
- **Kafka UI:** `http://localhost:8080`

Para encerrar (ou limpar volumes):
```bash
docker compose down      # mantém volumes
docker compose down -v   # remove volumes e recria o banco na próxima subida
```

### 2. Execução & Testes Locais via `pnpm` (Desenvolvimento)

```bash
# Instalar dependências do workspace
pnpm install --config.strict-dep-builds=false

# Rodar todos os testes unitários e validação de tipos
pnpm test:shared
pnpm test:gateway
pnpm test:processor
pnpm test:simulator
pnpm typecheck

# Scripts individuais de build e start
pnpm build:shared && pnpm build:gateway && pnpm build:processor && pnpm build:simulator
pnpm start:gateway
pnpm start:processor
pnpm start:simulator
pnpm dev:dashboard
```

---

## Roteiro de Chaos Engineering (Prova de Resiliência)

Este roteiro valida o requisito **RNF01 (Zero Perda de Dados)** e o isolamento **Bulkhead** do pipeline durante um pico de tráfego:

1. **Abra o Dashboard** em `http://localhost:5173` e observe o fluxo estável (~500 msg/s com `Kafka Consumer Lag` próximo de `0`).
2. **Ative o Pico de Tráfego (30s)** clicando em **"Disparar Pico de Tráfego (30s)"** no cabeçalho (ou `curl -X POST http://localhost:3005/simulate/spike`). A ingestão subirá para ~3.800–4.000 msg/s.
3. **Derrube o `telemetry-processor` no meio do pico:**
   ```bash
   docker compose stop telemetry-processor
   ```
4. **Observe o comportamento no Kafka UI (`http://localhost:8080`) e no `ingestion-gateway` (`curl http://localhost:3001/metrics`):**
   - O `fleet-simulator` e o `ingestion-gateway` continuam operando normalmente sem erros.
   - As mensagens se acumulam de forma durável no tópico `vehicle-telemetry-raw` (o *Consumer Lag* dos grupos `emergency-hot-path-group` e `storage-cold-path-group` cresce visivelmente).
5. **Religue o `telemetry-processor`:**
   ```bash
   docker compose start telemetry-processor
   ```
6. **Valide a recuperação automática:**
   - No **Ops Dashboard**, veja o card e o gráfico de **Kafka Consumer Lag** drenarem rapidamente até voltar a `0`, enquanto o **Processamento (Cold Path)** acelera para consumir o *backlog*.
   - Como o Cold Path só faz *commit* dos offsets após o *Bulk Insert* (`ON CONFLICT (event_id, time) DO NOTHING`) e o Hot Path valida `idempotency:{eventId}` no Redis, nenhum dado é perdido e nenhum alerta de emergência é duplicado.

---

## Estrutura do Monorepo

```text
autopulse_telemetry_engine/
├── apps/
│   ├── ingestion-gateway/     # Gateway MQTT/HTTP -> Kafka (NestJS + Fastify)
│   ├── telemetry-processor/   # Consumers Hot/Cold Path + Socket.IO (NestJS)
│   ├── fleet-simulator/       # Simulador de 500 veículos (Worker Threads + Fastify)
│   └── ops-dashboard/         # Central de Operações (React + Vite + Tailwind + Nginx)
├── packages/
│   └── shared/                # Contratos TypeScript, schemas Zod e constantes (@autopulse/shared)
├── infra/
│   ├── mosquitto/             # mosquitto.conf (MQTT :1883 e WebSockets :9001)
│   └── timescaledb/           # init.sql (hypertable telemetry_history)
├── docs/
│   ├── assets/                # Prints e GIF animado do dashboard
│   ├── adr/                   # Architecture Decision Records (ADR-001 a ADR-004)
│   └── PRD.md                 # Product Requirements Document
├── GLOSSARY.md                # Glossário canônico de domínio
├── Dockerfile.node            # Build multi-stage compartilhado para apps Node.js
├── docker-compose.yml         # Orquestração completa da plataforma
├── package.json               # Scripts do workspace
└── pnpm-workspace.yaml        # Configuração de pacotes pnpm
```

---

## Documentação Complementar

- [PRD — Product Requirements Document](./docs/PRD.md)
- [Glossário de Domínio](./GLOSSARY.md)
- [Architecture Decision Records (ADRs)](./docs/adr/architecture_decision_records.md)
  - [ADR-001: Uso de MQTT na Borda + Apache Kafka como Backbone](./docs/adr/001-mqtt-na-borda-e-kafka-backbone.md)
  - [ADR-002: Separação de Caminhos (Hot Path vs. Cold Path)](./docs/adr/002-separacao-hot-path-vs-cold-path.md)
  - [ADR-003: Particionamento por VIN e Idempotência via Event ID](./docs/adr/003-particionamento-por-vin-e-idempotencia.md)
  - [ADR-004: NestJS com Fastify Adapter para Alta Vazão em Node.js](./docs/adr/004-nestjs-com-fastify-adapter.md)
