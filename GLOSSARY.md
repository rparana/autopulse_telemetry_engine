# Glossário de Domínio — AutoPulse Telemetry Engine

Definições canônicas dos conceitos de domínio utilizados em todo o projeto.

---

## Vehicle (Veículo)
Unidade física ou virtual conectada da frota monitorada pelo sistema. Um veículo pode estar em operação normal, em superaquecimento ou imobilizado após uma colisão.

## VIN (Vehicle Identification Number)
Identificador alfanumérico único de 17 caracteres que representa o chassi de um **Vehicle**. Atua como chave de identidade de cada veículo em toda a plataforma.

## TelemetryEvent (Evento de Telemetria)
Leitura pontual emitida pelos sensores de um **Vehicle** contendo identificação única do evento (`eventId`), momento da coleta, velocidade, rotação do motor (RPM), temperatura do motor, nível de combustível, estado do airbag e coordenadas GPS.

## DigitalTwin (Gêmeo Digital)
Representação do estado mais recente conhecido de um **Vehicle**, mantida continuamente atualizada a partir dos **TelemetryEvents** recebidos.

## HotPath (Caminho Crítico)
Fluxo de processamento de baixa latência dedicado exclusivamente à detecção imediata de condições de risco à vida ou integridade do **Vehicle** (como acionamento de airbag ou superaquecimento severo do motor).

## ColdPath (Caminho Analítico / Histórico)
Fluxo de processamento orientado a vazão e eficiência de escrita responsável por consolidar o histórico de **TelemetryEvents** e atualizar o **DigitalTwin** da frota.

## CriticalAlert (Alerta Crítico)
Notificação de emergência gerada pelo **HotPath** quando um **TelemetryEvent** indica acionamento de airbag ou superaquecimento do motor acima do limite seguro. Possui ciclo de vida próprio (`ACTIVE` até ser atendido/resolvido).

## SpikeMode (Modo Pico de Tráfego)
Estado temporário de simulação em que a frota virtual aumenta drasticamente sua frequência de emissão de **TelemetryEvents** para validar a absorção de carga (*backpressure*).

## AccidentSimulation (Simulação de Acidente)
Cenário sob demanda em que um **Vehicle** ativo sofre parada imediata e emite um **TelemetryEvent** com acionamento de airbag, ficando imobilizado em seguida.

## RescueDispatch (Despacho de Resgate)
Ação do operador na central de operações que confirma o atendimento de um **CriticalAlert** ativo, removendo-o da fila de emergências pendentes.
