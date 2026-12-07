# ADR-004: NestJS com Fastify Adapter para Alta Vazão em Node.js

- **Status:** Aceito

## Contexto
A stack alvo do projeto exige Node.js com NestJS. Por padrão, o NestJS utiliza o Express, que possui maior overhead de serialização e roteamento sob alta concorrência.

## Decisão
Configurar o `ingestion-gateway` utilizando `@nestjs/platform-fastify` e bibliotecas de validação rápidas (`zod`), mantendo o serviço *stateless* e delegando qualquer processamento pesado aos workers assíncronos.

## Consequências
- **Positivas:** Ganho significativo de requisições por segundo (throughput) e menor latência de p99 mantendo a estrutura modular e injeção de dependência do NestJS.
- **Negativas:** Pequenas diferenças de assinatura caso sejam necessários middlewares específicos do ecossistema Express.
