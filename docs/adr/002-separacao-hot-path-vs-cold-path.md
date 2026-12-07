# ADR-002: Separação de Caminhos (Hot Path vs. Cold Path)

- **Status:** Aceito

## Contexto
Os dados enviados pelos carros possuem criticidades opostas. Um acionamento de airbag exige reação imediata (segundos) para acionar resgate, enquanto a leitura periódica de temperatura e combustível serve para histórico e manutenção preditiva, podendo tolerar alguns segundos de atraso na gravação.

## Decisão
Dividir o consumo do tópico `vehicle-telemetry-raw` no Kafka em dois *Consumer Groups* independentes:

1. **Hot Path (`emergency-group`):** Processamento unitário imediato focado apenas em regras críticas, publicando alertas via Redis Pub/Sub para o WebSocket do Dashboard.
2. **Cold Path (`storage-group`):** Processamento em lote (*micro-batching*), acumulando registros em memória para realizar *Bulk Inserts* otimizados no banco relacional/time-series.

## Consequências
- **Positivas:** Isolamento de falhas (*Bulkhead Pattern* — lentidão no banco de dados não atrasa alertas de acidentes); redução de até 95% nas operações de I/O de escrita no banco de dados graças ao *batching*.
- **Negativas:** Maior consumo de memória RAM nos workers do Cold Path para manter os buffers temporários antes do *flush*.
