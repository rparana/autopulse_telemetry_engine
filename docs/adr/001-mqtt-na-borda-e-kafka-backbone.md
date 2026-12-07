# ADR-001: Uso de MQTT na Borda + Apache Kafka como Backbone

- **Status:** Aceito

## Contexto
Veículos conectados operam em redes móveis (4G/5G) instáveis, sujeitas a quedas de sinal em túneis e alto custo de tráfego de dados. Além disso, o volume de envio simultâneo pode gerar picos severos que derrubariam uma API REST tradicional acoplada diretamente ao banco de dados.

## Decisão
Adotar **MQTT (Eclipse Mosquitto)** para a comunicação entre os veículos e a nuvem, acoplado a um **Ingestion Gateway (NestJS)** que encaminha os eventos para o **Apache Kafka**.

## Consequências
- **Positivas:** Redução drástica de overhead de rede (cabeçalho MQTT de 2 bytes vs centenas de bytes no HTTP); suporte nativo a níveis de garantia de entrega (QoS); o Kafka atua como *buffer* distribuído absorvendo picos de tráfego (*backpressure*) sem perda de dados.
- **Negativas:** Aumento na complexidade da infraestrutura local e necessidade de gerenciar eventual consistência entre ingestão e leitura.
