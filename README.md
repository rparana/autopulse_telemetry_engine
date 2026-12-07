# AutoPulse Telemetry Engine

Prova de Conceito (PoC) de uma plataforma orientada a eventos para **ingestão e processamento de telemetria veicular em alta escala**, utilizando **Node.js**, **NestJS (Fastify)**, **React**, **Eclipse Mosquitto**, **Apache Kafka (KRaft)**, **Redis** e **TimescaleDB**.

---

## Visão Geral

O **AutoPulse Telemetry Engine** demonstra a transição de um modelo síncrono acoplado para uma **Arquitetura Orientada a Eventos (EDA)** voltada para IoT automotivo:

- **Borda leve (MQTT):** Veículos simulados publicam leituras contínuas via **Eclipse Mosquitto**.
- **Backbone resiliente:** O **Apache Kafka** (em modo KRaft, sem Zookeeper) absorve picos de tráfego (*backpressure*) e garante ordenação por veículo (`vin` como *Partition Key*).
- **Separação Hot Path vs. Cold Path:**
  - **Hot Path:** Detecção imediata de eventos críticos (ex.: acionamento de airbag, superaquecimento) com publicação via **Redis Pub/Sub**.
  - **Cold Path:** Acúmulo em memória (*micro-batching*) para gravação em lote no **TimescaleDB** e atualização do *Digital Twin* no **Redis**.

---

## Stack & Infraestrutura

| Componente | Tecnologia | Porta Padrão | Finalidade |
| --- | --- | --- | --- |
| Broker MQTT | Eclipse Mosquitto (`2.0`) | `1883` / `9001` (WS) | Ingestão leve na borda |
| Mensageria | Apache Kafka (`3.9.0` KRaft) | `29092` (externa) | Backbone de eventos |
| UI de Tópicos | Kafka UI (`provectuslabs/kafka-ui`) | `8080` | Inspeção de tópicos e *consumer lag* |
| Cache & Pub/Sub | Redis (`7.4-alpine`) | `6379` | *Digital Twin*, idempotência e alertas |
| Séries Temporais | TimescaleDB (`pg16`) | `5432` | Histórico de telemetria em lote |

---

## Estrutura do Monorepo

```text
autopulse_telemetry_engine/
├── apps/
│   ├── ingestion-gateway/     # Gateway de ingestão (NestJS + Fastify: MQTT -> Kafka)
│   ├── telemetry-processor/   # Workers Hot Path e Cold Path (NestJS: Kafka -> Redis/TimescaleDB)
│   ├── fleet-simulator/       # Simulador de frota (Node.js Worker Threads + Fastify: MQTT)
│   └── ops-dashboard/         # Dashboard operacional em tempo real (React + Vite + Tailwind)
├── packages/
│   └── shared/                # Contratos TypeScript e schemas Zod (@autopulse/shared)
├── infra/
│   ├── mosquitto/             # Configuração do Eclipse Mosquitto
│   └── timescaledb/           # Script SQL inicial (hypertable telemetry_events)
├── docs/
│   ├── PRD.md                 # Product Requirements Document
│   └── adr/                   # Architecture Decision Records (ADRs)
├── docker-compose.yml         # Orquestração da infraestrutura local
├── package.json               # Scripts do workspace
└── pnpm-workspace.yaml        # Definição dos pacotes do monorepo
```

---

## Como Executar Localmente

### Pré-requisitos
- **Node.js** `>= 20`
- **pnpm** `>= 9`
- **Docker** e **Docker Compose**

### Passos

1. **Instalar dependências do monorepo:**
   ```bash
   pnpm install
   ```

2. **Configurar variáveis de ambiente (opcional):**
   ```bash
   cp .env.example .env
   ```

3. **Subir a infraestrutura (Mosquitto, Kafka, Kafka UI, Redis e TimescaleDB):**
   ```bash
   pnpm infra:up
   ```

4. **Compilar e testar o pacote compartilhado (`@autopulse/shared`):**
   ```bash
   pnpm test:shared
   ```

5. **Encerrar a infraestrutura:**
   ```bash
   pnpm infra:down
   ```

### Interfaces Locais
- **Kafka UI:** `http://localhost:8080`
- **Mosquitto MQTT:** `mqtt://localhost:1883` (`ws://localhost:9001` via WebSockets)
- **TimescaleDB:** `localhost:5432` (banco padrão `autopulse_telemetry`)
- **Redis:** `localhost:6379`

---

## Documentação

- [PRD — Product Requirements Document](./docs/PRD.md)
- [ADRs — Architecture Decision Records](./docs/adr/architecture_decision_records.md)
  - [ADR-001: Uso de MQTT na Borda + Apache Kafka como Backbone](./docs/adr/001-mqtt-na-borda-e-kafka-backbone.md)
  - [ADR-002: Separação de Caminhos (Hot Path vs. Cold Path)](./docs/adr/002-separacao-hot-path-vs-cold-path.md)
  - [ADR-003: Particionamento por VIN e Idempotência via Event ID](./docs/adr/003-particionamento-por-vin-e-idempotencia.md)
  - [ADR-004: NestJS com Fastify Adapter para Alta Vazão em Node.js](./docs/adr/004-nestjs-com-fastify-adapter.md)

---

## Status do Desenvolvimento

- [x] Estrutura do monorepo (`pnpm` workspaces + TypeScript)
- [x] Infraestrutura containerizada com `healthcheck` e redes isoladas (`docker-compose.yml`)
- [x] Pacote `@autopulse/shared` com schemas Zod, interfaces TypeScript e testes unitários
- [ ] Serviço de ingestão (`apps/ingestion-service`)
- [ ] Serviço de processamento Hot/Cold Path (`apps/processor-service`)
- [ ] Dashboard operacional (`apps/web-dashboard`)
