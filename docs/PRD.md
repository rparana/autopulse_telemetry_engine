# PRD: AutoPulse Telemetry Engine (PoC)

## 1. Visão Geral do Produto
O **AutoPulse Telemetry Engine** é uma Prova de Conceito (PoC) de uma plataforma de telemetria veicular conectada projetada para altíssima vazão (*high-throughput*) e baixa latência. O sistema simula uma frota de veículos conectados enviando leituras contínuas de sensores para a nuvem, processando eventos críticos em tempo real e armazenando dados históricos de forma resiliente.

### 1.1 Objetivo Estratégico (Contexto da PoC)
Demonstrar na prática a transição de uma arquitetura acoplada/síncrona para uma **Arquitetura Orientada a Eventos (EDA)** utilizando a stack **Node.js / NestJS + React**, resolvendo gargalos clássicos de IoT automotivo:
- Absorção de picos massivos de tráfego (*Backpressure*).
- Isolamento entre alertas críticos de vida/segurança (*Hot Path*) e persistência analítica (*Cold Path*).
- Observabilidade da saúde do pipeline de dados.

---

## 2. Arquitetura e Componentes do Sistema

O projeto será estruturado como um **Monorepo** composto por 4 aplicações principais e uma camada de infraestrutura containerizada:

### 2.1 Infraestrutura (`docker-compose.yml`)
- **Eclipse Mosquitto (MQTT Broker):** Gerencia conexões persistentes leves com os veículos simulados.
- **Apache Kafka (Modo KRaft):** Backbone de mensageria distribuída para desacoplamento e retenção temporária.
- **Kafka UI:** Interface web para inspeção visual de tópicos, partições e *Consumer Lag*.
- **Redis:** Armazenamento em memória para o estado atual do veículo (*Digital Twin*), controle de idempotência e Pub/Sub de alertas.
- **TimescaleDB (PostgreSQL):** Banco relacional otimizado para séries temporais para persistência histórica em lote.

### 2.2 Aplicações (`apps/`)
1. **`fleet-simulator` (Node.js + Worker Threads):**
   - Simula centenas/milhares de veículos enviando telemetria via MQTT a cada 1 segundo.
   - Possui controles via CLI ou API HTTP local para disparar cenários de teste ao vivo: **Simulação de Acidente** e **Spike de Carga (Pico de Tráfego)**.
2. **`ingestion-gateway` (NestJS + Fastify):**
   - Atua como ponte segura entre a borda (Eclipse Mosquitto / HTTP fallback) e o core (Kafka).
   - Valida o contrato dos dados (Zod), enriquece metadados e publica no tópico `vehicle-telemetry-raw` usando o `vin` (chassi) como *Partition Key*.
3. **`telemetry-processor` (NestJS Microservices):**
   - Consome eventos do Kafka utilizando dois *Consumer Groups* isolados:
     - **Hot Path (`emergency-group`):** Analisa eventos em tempo real buscando anomalias críticas (`airbagDeployed: true` ou `engineTemp > 115°C`). Dispara alertas instantâneos via Redis Pub/Sub.
     - **Cold Path (`storage-group`):** Acumula eventos em memória e executa *Bulk Inserts* no TimescaleDB a cada 500 registros ou 2 segundos, além de atualizar o *Digital Twin* no Redis.
4. **`ops-dashboard` (React + Vite + TailwindCSS):**
   - Interface web dividida em **Visão Operacional** (alertas de emergência em tempo real e status da frota) e **Visão de Engenharia** (métricas de vazão msg/s e *Consumer Lag* do Kafka).

---

## 3. Contrato de Dados (Single Source of Truth)

Todos os serviços devem compartilhar estritamente o mesmo contrato de telemetria (`packages/shared`):

```typescript
export interface TelemetryPayload {
  eventId: string;          // UUID v4 gerado no veículo (garantia de idempotência)
  vin: string;              // Identificador único do veículo (ex: "9BWZZZ377VT004251")
  timestamp: string;        // ISO-8601 UTC timestamp da leitura no sensor
  speed: number;            // Velocidade em km/h (0 - 300)
  rpm: number;              // Rotações por minuto (0 - 9000)
  engineTemp: number;       // Temperatura do motor em °C (0 - 150)
  fuelLevel: number;        // Nível de combustível em % (0 - 100)
  airbagDeployed: boolean;  // Flag crítica de colisão
  gps: {
    lat: number;
    lng: number;
  };
}
```

---

## 4. Requisitos Funcionais e Não-Funcionais

### Requisitos Funcionais (RF)
- **RF01:** O simulador deve permitir iniciar/parar a frota virtual e injetar falhas críticas sob demanda.
- **RF02:** O gateway deve aceitar mensagens via MQTT (`vehicles/+/telemetry`) e REST (`POST /v1/telemetry`).
- **RF03:** Eventos críticos devem aparecer no Dashboard React em menos de 1 segundo após a emissão pelo simulador.
- **RF04:** O sistema deve exibir métricas em tempo real de mensagens ingeridas/s, processadas/s e atraso na fila (Lag).

### Requisitos Não-Funcionais (RNF)
- **RNF01 (Resiliência):** Se o serviço `telemetry-processor` for derrubado manualmente, nenhuma mensagem enviada pelos carros pode ser perdida; ao religar o serviço, a fila acumulada no Kafka deve ser drenada automaticamente.
- **RNF02 (Idempotência):** O reenvio de um mesmo `eventId` não pode gerar alertas duplicados de emergência.
- **RNF03 (Performance):** O `ingestion-gateway` deve utilizar o adapter **Fastify** no NestJS e evitar operações síncronas bloqueantes no Event Loop.
- **RNF04 (Portabilidade):** Todo o ambiente deve subir localmente com um único comando `docker-compose up -d`.