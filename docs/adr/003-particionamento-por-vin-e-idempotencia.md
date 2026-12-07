# ADR-003: Particionamento por VIN e Idempotência via Event ID

- **Status:** Aceito

## Contexto
Em sistemas distribuídos com múltiplas instâncias de consumidores, mensagens de um mesmo carro podem ser processadas fora de ordem ou duplicadas (devido a retentativas de rede do veículo).

## Decisão
1. Utilizar o **VIN (Chassi do Veículo)** como *Partition Key* ao publicar no Kafka.
2. Exigir um `eventId` (UUID v4) único gerado na origem e validar sua existência no Redis (`SETNX` com TTL) antes de disparar alertas críticos.

## Consequências
- **Positivas:** Garantia estrita de ordenação cronológica para todos os eventos de um mesmo carro (pois caem na mesma partição); eliminação de disparos duplicados de emergência em caso de reenvio de pacotes.
- **Negativas:** Risco teórico de *Hot Partition* caso um único veículo envie volume desproporcional de dados (mitigado por *rate limiting* no gateway de borda).
