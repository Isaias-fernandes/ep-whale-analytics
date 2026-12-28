# EP Radar de Contágio BTC V1

Observador de mercado independente para as duas áreas existentes: Central de Interpretação e Monitoramento dos Ativos. Nenhuma mudança em motores, regras de decisão, score, chamadas de market data, processos automáticos, armazenamento ou ordens. A leitura ocorre no navegador enquanto o EP está aberto e não grava históricos em nenhum banco ou localStorage. A coletora A/B continua independente.

Fonte: os candles Binance Spot já obtidos pelo aplicativo para o timeframe selecionado, em todos os símbolos da watchlist. Derivação precisa de M1/M5/M15/M30/H1/H4 quando a fonte tem resolução suficiente. Exclui sempre o último candle retornado, que pode estar aberto no momento em que foi solicitado. Exige janelas contíguas, timestamps alinhados, preços OHLC positivos e observação até três minutos; se ausente ou atrasada, abstém-se e informa a cobertura. BTC deve estar na lista. Stablecoins e ouro ficam visíveis como referência mas não entram na amplitude.

Impulso provisório absoluto em cada janela: M1 0,15%, M5 0,30%, M15 0,50%, M30 0,75%, H1 1%, H4 2%. Fator observado é retorno percentual do ativo / retorno percentual do BTC; não é divergência causal nem previsão. Amplificação >=1,25x e acompanhamento >=0,50x. Cenários de alta/baixa comparam medianas de até 96 janelas fechadas anteriores, não sobrepostas, excluindo a janela atual; mínimo de 8 amostras por direção para exibir mediana. Todos os critérios são experimentais e não determinam entrada ou saída.

As sete moedas solicitadas (ZEC, AAVE, UNI, TIA, QNT, SAND e XLM) são destacadas se estiverem monitoradas; outras moedas permanecem disponíveis na tabela. O resumo exibe distribuição/cobertura e reações atuais. Nenhuma previsão de retorno ou recomendação de operação.
