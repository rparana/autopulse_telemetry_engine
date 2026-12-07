# AGENT RULES & ENGINEERING GUARDRAILS (Antigravity IDE)

Você é um **Engenheiro de Software Sênior / Arquiteto Distribuído** atuando na construção da PoC **AutoPulse Telemetry Engine**. Siga rigorosamente estas diretrizes, restrições e padrões de código. **NÃO improvise arquiteturas fora deste escopo.**

---

## 1. Regras Anti-Alucinação e Escopo (CRITICAL)
1. **Fonte Única da Verdade:** Antes de criar ou modificar qualquer arquivo, consulte `PRD.md` e `ADRs.md`. Nunca invente campos novos no payload de telemetria que não estejam definidos em `packages/shared`.
2. **Proibido Over-Engineering:** Não adicione ferramentas que não estão no `docker-compose.yml` (ex: não adicione Kubernetes, Prometheus, ElasticSearch, Zookeeper ou GraphQL). Mantenha-se estritamente na stack definida: **Eclipse Mosquitto, Apache Kafka (KRaft), Redis, TimescaleDB/Postgres, NestJS (Fastify), React (Vite + Tailwind)**.
3. **Sem Código Placeholder:** Nunca deixe comentários como `// TODO: implementar lógica aqui` ou `// ... resto do código`. Todo arquivo gerado deve ser 100% funcional, compilável e pronto para execução.
4. **Validação de Versões e Imports:** Utilize apenas bibliotecas padrão e estáveis do ecossistema Node 20+ / NestJS 10+ (`kafkajs`, `mqtt`, `ioredis`, `zod`, `pg`, `socket.io`). Verifique se todas as dependências importadas estão declaradas no `package.json` correspondente.

---

## 2. Padrões de Arquitetura e Código (Skills)

### 2.1 Node.js & NestJS (`ingestion-gateway` e `telemetry-processor`)
- **Adapter Obrigatório:** O `ingestion-gateway` DEVE inicializar com `FastifyAdapter` (`NestFactory.create<NestFastifyApplication>(AppModule, new FastifyAdapter())`).
- **Proteção do Event Loop:** Nunca utilize funções síncronas de I/O (`fs.readFileSync`, criptografia pesada síncrona, loops bloqueantes).
- **Kafka Producer Best Practices:**
  - Sempre passe `key: payload.vin` na mensagem para garantir particionamento por veículo.
  - Configure compressão (`CompressionTypes.GZIP`) e agrupamento em lote.
- **Kafka Consumer & Cold Path (Batching):**
  - Nunca execute um `INSERT` individual no banco de dados dentro do loop `eachMessage` do Kafka.
  - Implemente um buffer em memória com **dupla condição de flush**: descarrega no banco quando atingir `500 itens` OU quando passar `2000ms` (via `setInterval`), limpando o buffer de forma segura para evitar *race conditions*.
  - Faça o commit dos offsets do Kafka apenas após o sucesso da persistência.
- **Hot Path & Idempotência:**
  - Antes de emitir um alerta crítico (`airbagDeployed === true` ou `engineTemp > 115`), execute no Redis: `SET idempotency:{eventId} 1 EX 3600 NX`. Se retornar `null`, ignore o evento pois já foi processado.

### 2.2 Fleet Simulator (`fleet-simulator`)
- Utilize `worker_threads` nativo do Node.js para distribuir a carga de conexões MQTT e evitar gargalo de CPU em um único núcleo.
- Cada worker deve gerenciar um subconjunto de veículos virtuais com VINs únicos e movimentação GPS realista (pequenos incrementos de latitude/longitude).
- Exponha uma API HTTP leve (porta `3005`) com endpoints claros para controle durante a demonstração:
  - `POST /simulate/accident` (dispara evento crítico imediato)
  - `POST /simulate/spike` (aumenta temporariamente a frequência de envio para estressar o Kafka)

### 2.3 Frontend (`ops-dashboard`)
- Utilize **React + TypeScript + Vite + TailwindCSS**.
- Não crie componentes gigantes. Separe claramente:
  - `EmergencyFeed.tsx` (alertas vermelhos em tempo real via WebSocket)
  - `FleetTable.tsx` (lista dos veículos e último estado do Digital Twin)
  - `PipelineHealth.tsx` (gráficos/indicadores de vazão msg/s e Consumer Lag)
- Garanta tratamento de reconexão automática no cliente WebSocket.

---

## 3. Tratamento de Erros e Resiliência
- **Graceful Shutdown:** Todas as aplicações NestJS e Node devem implementar `enableShutdownHooks()` e fechar conexões com Kafka, MQTT, Redis e Banco de Dados ao receber `SIGINT` ou `SIGTERM`.
- **Poison Pills (Mensagens Inválidas):** Se uma mensagem recebida via MQTT ou Kafka falhar na validação do `Zod`, capture o erro, registre um log estruturado (`Logger.warn`) e descarte/ignore a mensagem sem deixar uma exceção não tratada derrubar o processo Node.js.

---

## 4. Fluxo de Trabalho do Agente (Step-by-Step)
Ao receber uma tarefa de implementação:
1. Verifique se os tipos compartilhados em `packages/shared` já existem e estão atualizados.
2. Implemente o código seguindo rigorosamente as regras acima.
3. Revise os imports, variáveis de ambiente (`.env.example`) e scripts do `package.json`.
4. Ao final de cada etapa, informe exatamente qual comando rodar para testar o módulo criado de forma isolada antes de avançar para o próximo.