# Gênesis v32 — notas

A voz (Piper/Kokoro/TTS) **não foi mexida**.

## O que mudou
- **Ligações por voz** (`PhoneTools` `find`/`callnow`/`wacall`/`wavideo`, `AurenAccess.startWaCall`): pelo chip
  (`ACTION_CALL`, permissão `CALL_PHONE` pedida uma vez) ou pelo WhatsApp (abre a conversa e a Acessibilidade toca em
  “ligar”/“vídeo”). Sempre pergunta por voz, lendo o final do número; diga “sim”. Nada de toque.
- **Voz do dono** (`VoiceId.java` + `Fbank.kt`): “aprenda minha voz” grava 3 frases; o modelo WeSpeaker ResNet34
  (~26 MB) é baixado do Hugging Face no primeiro uso. Nos comandos sensíveis (ligações, mensagens, compras, celular,
  apagar) o “sim” é gravado, conferido (semelhança ≥ 0,55) e transcrito pelo Whisper do Groq. Voz diferente = cancela.
  Sem Groq/internet, volta ao “sim” comum. “esqueça minha voz” apaga.
- **Agente em qualquer app** (`AurenAccess.screen/act`, `js/v32.js`): os apps instalados são reconhecidos sozinhos
  (lista do Android). “no iFood peça…”, “pelo Instagram mande…”: a cada passo o Groq lê a tela (textos, botões,
  campos) e escolhe UMA ação. Enviar, publicar, pagar, pedir, ligar, apagar → pede “sim” (categorias novas da
  Segurança: Mensagens e publicações, Compras e pagamentos). Até 18 passos; “pare a tarefa” cancela.
- **Rotinas aprendidas:** se o mesmo comando aparece em 3 dias no mesmo horário (±45 min), o Gênesis **pergunta** se
  pode fazer sozinho. Também por voz: “crie uma rotina às 7h ligue a lanterna”, “quais são minhas rotinas”,
  “apague a rotina …”. Só funciona com o Gênesis rodando.
- **Resumo do dia:** na primeira conversa entre 5h e 12h (desligável) e por voz (“resumo do dia”): data, tempo,
  mensagens, rotinas, impressora K1, motor 3D.
- **Conversa contínua:** “vamos conversar” (ouve sem dizer “Gênesis” até “pode parar de ouvir”); ao interromper, a
  próxima resposta sabe o que estava sendo dito.
- **Memória espacial** (junta com a memória do ambiente da v28): com a câmera do HUD, a cada 30 s e só se a imagem
  mudou, a visão do Groq anota objetos (até chaves e carteira) e onde estão. “onde deixei a chave?”.
- **Tradução ao vivo:** rótulos traduzidos em cima das placas (~2,5 s por quadro). “pare a tradução”.
- **Tutorial holográfico:** o reparo guiado (e agora “como monto”) mostra um anel e uma seta no ponto do passo;
  a cada “próximo passo” a posição é procurada de novo na imagem atual.
- **Casa por gestos (preparada):** “esta é a lâmpada da sala” guarda o aparelho; apontar + mão fechada identifica.
  Sem casa inteligente, avisa que não há controle. Campos do Home Assistant (endereço/token) já nas configurações.
- **Escanear o cômodo** (`ArLayer` modo scan + `RoomCalc.kt`): “escaneie a sala” → “terminei” → medidas, pé-direito,
  paredes, móveis. “cabe um sofá de 2 metros aqui?”.
- **Objeto animado** (`Animation.kt`): o Groq escolhe articulações (peça, pivô, eixo, amplitude); o renderizador anima.
- **Esboço no ar:** “desenhar no ar”, dedo indicador para cima desenha; “pronto, é uma cadeira” → FLUX.2 [klein] usa o
  desenho como referência → várias vistas → 3D.
- **Peça de reposição** (`SparePart.kt`): foto com moeda/cartão/régua → medidas em mm → formas CAD → modelo com a
  altura real (exporta no tamanho medido).
- **Física na mesa** (`PhysicsSim`): soltar (quica), derrubar/empurrar (tomba se o ângulo passar), “aguenta X kg”
  (estimativa de compressão do PLA na camada mais fina).

## Otimizações (aceitas)
- **Código morto removido:** `ArActivity.java` (1.389 linhas) e a página dela (`__arAsk`, `__arResult`), funções JS sem
  uso (`build3MF`, `memPack`, `arSay`, `m27model`, `tri27Fit`) e 14 métodos da ponte nativa que a página não chamava.
  A RA agora é só a `ArLayer` (modelos do visualizador são importados no motor e vão para a mesa).
- **Abrir mais rápido:** os 32 módulos carregam depois do primeiro quadro da tela, na mesma ordem.
- **Duplicados juntos:** a memória do ambiente (v28) e a memória espacial (v32) respondem juntas (“onde deixei”,
  apagar, ligar/desligar); o agente de tarefas (v22) conhece o agente de apps.

## Limites conhecidos (honesto)
- Nada foi testado num celular de verdade: celular, motor, apps e Groq **simulados** nos testes.
- WhatsApp e agente dependem da tela dos apps (Acessibilidade): mudanças de layout podem quebrar; o erro é falado.
- Voz do dono **não é segurança de banco**: uma gravação boa da sua voz pode passar.
- Medidas do ARCore e da peça: ±1–3 cm por metro / alguns mm; confira antes de imprimir.
- “Aguenta X kg” é só compressão; dobra, impacto e camadas mal coladas não entram.
- Memória espacial, tradução, tutorial e peça mandam imagens para o Groq.
