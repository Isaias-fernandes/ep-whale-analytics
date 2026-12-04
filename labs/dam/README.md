# DAM Lab — EP Analítico (branch isolada)

## Objetivo
Experimentos observacionais separados para:
- **DAM-1 — antecipação de tendência:** detectar impulso inicial antes de RSI/CCI/KDJ entrarem em extremos.
- **DAM-2 — exaustão/reversão:** detectar perda de força após uma tendência já esticada.

## Isolamento e segurança
- Esta implementação fica somente na branch `lab/dam-antecipacao-exaustao`.
- Não altera os cinco motores oficiais, a página principal, nem o fluxo de monitoramento.
- Não faz chamadas de rede, não grava Supabase/TiDB e não agenda tarefas.
- É uma biblioteca pura: recebe candles e devolve avaliações. Integração visual/ingestão só depois de revisão e backtest.

## Entrada
Array cronológico (mais antigo primeiro) de candles:
`{ time, open, high, low, close, volume }`
Mínimo de 40 candles.

## Saída
- `dam1.buy / dam1.sell`: impulso de tendência com pontuação 0–5; candidato confirmado a partir de 4/5.
- `dam2.sell / dam2.buy`: exaustão da tendência de alta/baixa com pontuação 0–5; candidato confirmado a partir de 3/5.
- Indicadores e preço ficam anexados para auditoria.

## Critérios independentes
DAM-1: inclinação RSI, aceleração CCI, relação K/D e inclinação do KDJ, OBV e deslocamento recente do preço. Não exige RSI 70/30 ou CCI +/-100.
DAM-2: exige extremo anterior e virada de RSI/CCI/KDJ, com confirmação adicional por preço/MACD. Não é acionado apenas porque um indicador tocou um extremo.

## Limitações atuais
- Protótipo de regras, não calibrado nem validado.
- O KDJ é calculado por suavização simplificada; deve ser comparado à fórmula/parametrização do painel antes de qualquer comparação operacional.
- O MACD é usado como filtro de sinal, sem linha de sinal/histograma neste primeiro protótipo.
- Pontuação não é probabilidade.
- Não emite ordens nem recomenda compra/venda.

## Plano de validação antes de integrar
1. Recalcular os indicadores exatamente como os cinco motores/painel.
2. Rodar histórico Binance spot 2024–atual, por ativo e por M1/M5/M15/M30/H1.
3. Evitar look-ahead: calcular sinais somente com candles fechados e comparar após o instante do sinal.
4. Medir antecedência vs. primeiro sinal dos cinco motores, MFE/MAE, retorno em 1/3/5/10 candles e falsos positivos.
5. Separar compra/venda, timeframes e regimes; usar períodos fora da amostra.
6. Só depois apresentar painel de laboratório e decidir se merece integração.

## Uso local
`const result = EPDAMLab.evaluate(candles, "M5");`
