# AUREN v28 — especificação (gerada em 30/11/2026 a pedido do usuário: “Pode gerar tudo gere a v28”)

## 1. "Mostre a cidade em 3D" sem casas (relatado em 29/11/2026, no Poco)
Print: Raio 500 m · Área 0,79 km² · Prédios 0 · Ruas 0,8 km · Lugares 0. Só aparecem a plataforma, "Você" e um rio/córrego.

Causas prováveis (a confirmar):
- O OpenStreetMap pode realmente não ter prédios mapeados ali (comum em bairros periféricos/rurais). 0,8 km de ruas em 0,79 km² indica área pouco mapeada ou resposta incompleta.
- O código não confere `remark` do Overpass (timeout/falta de memória volta HTTP 200 com resultado parcial) e grava esse resultado parcial no cache `cidade:`.
- A consulta só pede `way["building"]`; ignora relações (multipolígonos) e pontos de endereço (`addr:housenumber`).
- A mesma consulta pesada (inclui footway/path/steps) pode estourar o tempo no servidor principal.

Plano v28:
1. Conferir `remark`/contagem; se vier incompleto, repetir no espelho (kumi) e em duas consultas menores (prédios separados de ruas). Não gravar resultado parcial no cache.
2. Pedir também `relation["building"]` e nós com `addr:housenumber`/`building` (casas sem contorno viram caixas pequenas).
3. Se ainda houver poucos prédios: mostrar "casas estimadas" ao longo das ruas residenciais, em cor diferente e avisando que são estimadas (nunca passar por dado do mapa).
4. Painel mostra a fonte e a contagem bruta ("OSM: N prédios mapeados") e o motivo quando for 0.
5. Teste novo com Overpass simulado: resposta parcial, área sem prédios, só endereços.

Não gerar a v28 até o usuário pedir.

## 1b. Outras fontes de casas (pergunta do usuário sobre o Google Maps)
- Google Maps/Places/3D Tiles: a API não entrega contornos de prédios para redesenhar; os termos do Google proíbem extrair/recachear o conteúdo (não consegui abrir a página oficial de políticas para confirmar). Exige chave própria e cobrança ativa. Só valeria como botão "abrir no Google Maps (satélite)" sem chave, ou Places para nomes de lugares (opcional, com chave do próprio usuário).
- Overture Maps (ODbL): junta OSM + footprints da Microsoft e Google Open Buildings; formato GeoParquet no S3 (`overturemaps-us-west-2/release/<RELEASE>/theme=buildings/`), STAC em stac.overturemaps.org/catalog.json. PMTiles é "só para inspeção". Falta confirmar: leitura por faixa de bytes e CORS no celular, e o peso por consulta. Tentar como fonte experimental com fallback para OSM + casas estimadas.
- Atribuição obrigatória (ODbL/OSM) continua no painel.

## DECISÃO DO USUÁRIO (29/11/2026, 20:15) — escopo da v28 para a cidade 3D
SOMENTE:
1. Consertar a busca no OpenStreetMap (conferir `remark`/resposta incompleta, repetir no espelho e em buscas menores, não gravar resultado parcial no cache, incluir relações e pontos de endereço).
2. Overture Maps como fonte extra (com fallback para o OpenStreetMap se o celular não conseguir baixar o pedaço).
FORA do escopo (não fazer): casas estimadas ao longo das ruas, botão "abrir no Google Maps", Places do Google.
Não gerar a v28 até o usuário pedir.

## 2. "O AUREN diz que não tem acesso à câmera e aos sensores" (relatado em 29/11/2026, 20:19)
Pedido do usuário: dar acesso à câmera (só com o app aberto) e aos sensores. Não gerar ainda.

Causas encontradas no código:
- `chatSystem()` (index.html ~2301) não diz ao modelo que o AUREN tem câmera, giroscópio, acelerômetro etc. Quando a frase não bate com nenhum comando, o Groq responde "não tenho acesso à câmera".
- O comando "o que você está vendo?" (index.html ~5309) só roda se `HUD.stream` estiver ativo e `!arl.on`; senão devolve `null` e a pergunta cai no chat do Groq (daí a negativa). A câmera do HUD só liga com HUDAR + (hudCam|gestos|H3), fora da interface clássica ela fica desligada.
- Não existe comando de voz para ler sensores (só o módulo de fusão, sem fala). A WebView só dá giroscópio/acelerômetro/orientação; luz, proximidade, pressão, bússola e passos exigem ponte Java.
- A câmera já só funciona com o app aberto (`camWanted` exige `!appHidden && !document.hidden`). Manter assim.

Plano v28:
1. Dizer ao modelo (chatSystem) o que o AUREN pode ver/ler e como pedir; proibir a frase "não tenho acesso".
2. "O que você está vendo?" e "tire uma foto/leia o texto": se a câmera estiver desligada, ligar sob demanda (pedindo a permissão do Android), tirar o quadro e desligar de novo ao terminar. Se falhar, dizer o motivo real (permissão negada, câmera ocupada, sem chave do Groq), nunca cair no chat.
3. Ponte Java `AurenNative.sensors()` com SensorManager: listar os sensores do aparelho e ler os que existirem (acelerômetro, giroscópio, bússola, luz, proximidade, pressão, passos). Passos exigem a permissão ACTIVITY_RECOGNITION (pedida só quando o usuário pedir).
4. Comandos de voz: "como estão os sensores", "para onde estou apontando" (bússola), "o celular está nivelado", "quanta luz tem aqui", "quantos passos hoje", "estou parado?". Só lê no momento do pedido (sem leitura contínua em segundo plano), de acordo com a economia de sensores da v27.
5. Testes no simulador com sensores simulados; tela de diagnóstico em ⚙ mostrando permissão da câmera e sensores encontrados.

## 2b. Foto automática, sem apertar o botão (pedido do usuário em 29/11/2026, 20:26) — GRAVADO PARA A v28
Hoje: "o que você está vendo?" já pega um quadro da câmera do HUD sozinho (só com ela ligada); "tire uma foto…" abre o app de câmera do Android (`AurenNative.takePhoto`) e exige apertar o obturador.
v28:
1. "Tire uma foto e me diga o que é" → liga a câmera por `getUserMedia` (só com o app aberto), avisa "3, 2, 1" com bipe, captura, desliga a câmera e manda a imagem ao Groq. Sem botão.
2. Com a câmera do HUD já ligada: captura o quadro direto, sem contagem.
3. Aviso sonoro/visual antes de capturar (nunca foto silenciosa).
4. Pedir a permissão da câmera do Android uma vez, se faltar; se negada, dizer o motivo.
5. Qualidade: quadro de vídeo (menor que o app de câmera); pedir foco/espera de ~0,5 s antes de capturar; para texto pequeno, sugerir chegar mais perto.
6. Pergunta pendente ao usuário: salvar a foto em Downloads/AUREN ou só usar para responder e descartar? (padrão: descartar, a menos que ele peça "salve a foto").
Não gerar a v28 até o usuário pedir.

### Decisão do usuário sobre a foto (29/11/2026, 20:27)
Usar a imagem só para responder e DESCARTAR. Não salvar em Downloads/AUREN, a menos que o usuário peça "salve a foto" (esse pedido continua opcional).

### Ajuste do usuário sobre o item 2.1 (29/11/2026, 20:38) — SUBSTITUI "proibir a frase"
NÃO proibir a frase "não tenho acesso". Em vez disso:
- Enviar ao Groq, dentro do `chatSystem()`, a lista do que o AUREN é capaz de fazer (câmera, sensores, mapa, 3D, K1 Max, lembretes, etc.) com o comando de voz de cada função.
- Regra no prompt: o AUREN só diz que "não tem acesso/não faz isso" quando o pedido NÃO corresponde a nenhuma função da lista. Se corresponder, o Groq não nega: diz o comando exato para falar (ou o motivo real: recurso desligado, permissão negada, sem chave).
Implementação prevista: manifesto compacto gerado a partir do registro `AUREN.reg` + lista fixa de comandos; incluir só as seções relevantes ao pedido (por palavras-chave) para economizar tokens do Groq; teste no simulador com perguntas dentro e fora da lista.

### Ajuste final do usuário (29/11/2026, 20:41) — economizar Groq
Pedido: montar a lista de capacidades uma vez, na primeira abertura, e guardar, em vez de enviar a cada conversa.
Limite técnico: a API do Groq não guarda nada entre chamadas (cada chamada precisa levar o contexto). Então a lista fica guardada NO CELULAR, não no Groq.
Implementação:
1. Primeira abertura (e depois de cada atualização do app): gerar o catálogo de funções (nome, frases-exemplo, comando, requisitos como permissão/chave) e gravar no armazenamento local (kv `cap28:`). Só refaz se a versão mudar.
2. A cada pedido, comparar localmente com o catálogo (sem gastar tokens do Groq).
   - Bate com uma função → o AUREN responde ele mesmo, dizendo o comando certo, ou o motivo real (desligado, sem permissão, sem chave). O Groq nem é chamado.
   - Não bate e é pergunta de capacidade ("você consegue…", "tem acesso a…") → AUREN diz que não tem essa função.
   - Não bate e é conversa comum → Groq como hoje, sem lista anexada (ou com 1 linha curta).
3. Teste no simulador: perguntas dentro e fora do catálogo; conferir que o Groq não é chamado quando o catálogo resolve.

## 3. Modo de combate — melhoria 5: precisão nos golpes rápidos (decidido em 29/11/2026, 21:06) — GRAVADO PARA A v28
Problema: hoje a pose roda no JS dentro da WebView a 15–30 fps (perfis economia/equilibrado/completo em combat.js), o que perde a velocidade de golpes rápidos e esquenta o celular.
v28 (caminho nativo, com o JS atual como reserva):
1. Câmera nativa (CameraX/Camera2) a 60 fps quando o aparelho suportar, em modo de combate. A câmera da WebView é fechada enquanto isso (duas aberturas da mesma câmera conflitam). O vídeo aparece por uma PreviewView nativa atrás da WebView transparente; o HUD continua desenhado no JS por cima.
2. Pose nativa: MediaPipe Tasks (PoseLandmarker, modo LIVE_STREAM) com delegate de GPU, com CPU de reserva. Os 33 pontos vão para o JS em pacotes JSON pequenos (evaluateJavascript) com o carimbo de tempo do sensor da câmera, em vez do relógio do JS (velocidade do golpe mais exata).
3. Exposição curta para reduzir borrão (AE com alvo de 60 fps e limite de exposição, onde o aparelho permitir; melhor esforço, depende da luz).
4. Calor: usar o estado térmico do Android (PowerManager) para baixar o perfil/fps antes de esquentar; manter o rebaixamento atual como segunda proteção.
5. Reserva: se a câmera nativa, a GPU ou o MediaPipe nativo falharem, voltar sozinho ao caminho atual em JS e avisar. Com ARCore (distância real), o ARCore é dono da câmera: manter o caminho atual JS nesse modo.
6. combat.js passa a aceitar landmarks vindos do nativo (`cbNativePose(json)`) e usa o carimbo de tempo recebido para velocidades e golpes.
7. Testes: sem celular, só no simulador com landmarks simulados vindos de um "nativo falso", e compilação do Java no CI. FPS real, calor e qualidade só se confirmam no Poco.
Não gerar a v28 até o usuário pedir.

## 4. Alerta de aproximação e risco (decidido em 29/11/2026, 21:18) — GRAVADO PARA A v28
Substitui a ideia de "Threat Detection". Descreve só FATOS MEDIDOS, nunca intenção.
Exemplos de alerta: "uma pessoa se aproximando rápido, a 2 metros", "duas pessoas atrás de você", "pouca luz".
Regras fixas:
- Não dizer a intenção de ninguém; não identificar rostos (sem reconhecimento facial); não afirmar que existe arma.
- Câmera só com o app aberto, sem gravar e sem guardar imagens.
- Alertas curtos, sem alarmismo; limite de repetição (mesmo alerta não repete em poucos segundos) para não virar ruído.
Implementação prevista (dentro de Situational Awareness):
1. Contar pessoas no quadro (rastreador de pessoas existente + detector de objetos), com lado/posição (frente, esquerda, direita, atrás só se houver câmera/ARCore que enxergue; senão dizer "não vejo atrás").
2. Distância e velocidade de aproximação: ARCore (profundidade) quando disponível; senão estimativa pelo tamanho aparente + fluxo óptico (divergência); informar que é estimativa.
3. Luz: média de luminância do quadro (e sensor de luz da ponte Java do item 2 do v28) para "pouca luz".
4. Limiares ajustáveis em ⚙; começar conservador para evitar falso alarme.
5. Sempre dizer o grau de certeza ("estimado") e nunca decidir pelo usuário; sem sugestão de confronto.
6. Testes no simulador com cenas simuladas (aproximando, duas pessoas, escuro, nenhuma pessoa) e conferir ausência de alertas falsos em cena parada.
Organização em módulos (Combat Vision, Situational Awareness, Coach/Decision local, Voice Command) fica para a v29; na v28 o alerta entra como função nova dentro do que já existe.
Não gerar a v28 até o usuário pedir.

### Ajuste do item 4 (29/11/2026, 21:26) — pessoas: contagem, altura, porte e rostos cadastrados
Substitui a regra "não identificar rostos" por: só reconhecer rostos CADASTRADOS pelo dono. Usar ARCore, Groq e o que mais ajudar na precisão.
ENTRA na v28:
1. Contagem e posição das pessoas, falada ("uma pessoa", "duas pessoas à frente").
2. Altura estimada: geometria da pose (cabeça–tornozelo) + profundidade do ARCore (ou estimativa pelo tamanho aparente quando não houver), correção pela inclinação do celular (IMU), média de vários quadros e verificação de que o corpo aparece inteiro e em pé. Groq (visão) só confere postura/enquadramento, NÃO mede. Sempre dizer "estimada" e a margem (~5–8 cm com ARCore, ~10% sem).
3. Porte corporal em categoria (ex.: magro, médio, robusto), nunca em kg de terceiros.
4. Reconhecimento de rostos cadastrados: "cadastre este rosto como Maria" (pede confirmação, só no celular, nunca vai para a nuvem, "apague o rosto da Maria"). Precisa de um modelo de reconhecimento facial leve (verificar licença antes de incluir) e guarda só o vetor, não a foto. Limiar conservador: na dúvida diz "não tenho certeza" em vez de errar.
5. Ficha opcional da pessoa cadastrada (altura, peso, sexo informados pelo próprio usuário): para ela o AUREN usa o dado informado, não estimativa.
6. Aviso por áudio no formato: "Uma pessoa, à frente, a uns 2 metros, altura estimada de 1,75 m." e, se cadastrada: "Maria está aqui."
NÃO entra: identificar desconhecidos; estimar peso (kg) ou sexo de terceiros pela aparência (nenhum sensor mede isso; o palpite por imagem é impreciso e sensível). Se o usuário insistir, discutir de novo antes de implementar.
Mantêm-se: câmera só com o app aberto, sem gravar nem guardar imagens, sem afirmar intenção ou arma.
Não gerar a v28 até o usuário pedir.

### DECISÃO FINAL do usuário sobre o item 4 (29/11/2026, 21:29) — SIMPLIFICA TUDO ACIMA
Escopo da v28 para pessoas: SOMENTE contar quantas pessoas há e responder por voz.
FORA do escopo (não fazer): altura estimada, porte corporal, reconhecimento/cadastro de rostos, ficha de pessoa, peso, sexo, distância/velocidade de aproximação.
Mantêm-se: câmera só com o app aberto, sem gravar nem guardar imagens, sem identificar rostos, sem afirmar intenção ou arma.
Implementação: contar pessoas com o detector/rastreador de pessoas já existente (cbObjects/rastreador). Frases: "quantas pessoas tem aqui?" → "Uma pessoa, senhor." / "Duas pessoas." / "Não vejo ninguém." Reutilizar o comando existente "quantas pessoas tem aqui?" (detector de objetos da v24) e corrigir para falar a contagem. Opcional (se simples): avisar quando a contagem mudar, com limite de repetição, só se o usuário ligar ("avise quando entrar alguém").
Câmera sob demanda como nos itens 2/2b: liga, conta, desliga; se estiver fechada, ligar só com o app aberto.
Teste: simulador com 0, 1, 2 e 3 pessoas; conferir a frase falada e ausência de contagem falsa em cena sem pessoas.
Não gerar a v28 até o usuário pedir.

### AJUSTE (29/11/2026, 21:32) — falas espontâneas NO MODO DE COMBATE (amplia a decisão final acima, só dentro do combate)
Pedido: no modo de combate, sem o usuário perguntar, o AUREN fala quantas pessoas há, a estatura (alta, média ou baixa) e o porte (magro, médio ou robusto).
Regras:
- Só dentro do modo de combate (fora dele continua só "quantas pessoas tem aqui?" sob pergunta). Nada de falas espontâneas no uso normal.
- Categorias, nunca números: estatura alta/média/baixa; porte magro/médio/robusto. Sempre "aparenta"/"estimado". Sem kg, sem altura em cm, sem sexo, sem rosto, sem identificação, sem afirmar intenção ou arma.
- Fala uma vez quando uma pessoa nova entra no quadro (e quando a contagem muda), com intervalo mínimo entre falas; a voz de dica do treino tem prioridade e não é atropelada.
Como medir (melhor esforço):
1. Estatura: comparação RELATIVA entre as pessoas no quadro (altura da pose cabeça–tornozelo em pixels, na mesma profundidade) e com a altura do próprio usuário (cfg.cb.altEu / altOp já existem). Ex.: "aparenta um pouco mais alto que você". Categoria absoluta só com ARCore (profundidade) ou com a altura do usuário como referência; sem isso, dizer só a comparação relativa.
2. Porte: razão largura de ombros/quadril e tronco pela altura (pose), em 3 faixas, mediana de vários quadros; roupa larga e ângulo reduzem a certeza, então dizer "aparenta" e, se o corpo estiver cortado ou de lado, não opinar.
3. Groq (visão) pode conferir enquadramento/postura (em pé, corpo inteiro), não decide estatura nem porte.
4. Exigir corpo inteiro visível e ~1 s de estabilidade antes de falar; na dúvida, calar.
5. Opção em ⚙ > Combate: "Descrever adversário ao entrar" (padrão: ligado dentro do combate) para poder desligar.
Teste no simulador: 1 e 2 pessoas, alta/baixa/robusta/magra simuladas, corpo cortado (não fala), repetição bloqueada. Calibração real só no celular.
Não gerar a v28 até o usuário pedir.

## 5. Representação digital do ambiente ("gêmeo digital") — GRAVADO PARA A v28 (decidido em 29/11/2026, 21:42)
Base existente: SLAM/ARCore v25 (chão, paredes, mesas, nuvem .ply, marcador), mapa em holograma v26, detector de objetos offline v24, fluxo óptico, sensores, SQLite (memdb.js).
Escopo da v28 (versão inicial, enxuta):
1. Modelo único do ambiente por local, em camadas: estrutura (paredes/chão/móveis grandes do ARCore), objetos (nome, posição 3D no mapa, confiança, data/hora da última vez visto), presença de pessoas só como contagem atual (sem identificar), sensores (luz, hora).
2. Guardar no SQLite do celular (por mapa/local); sem nuvem.
3. Atualização por EVENTOS, só com o app aberto e a câmera ligada: quando um objeto novo aparece, some ou muda de lugar além de um limite; não processar tudo o tempo todo (bateria/calor, economia de sensores da v27).
4. Posição 3D dos objetos: profundidade do ARCore no ponto detectado; sem ARCore, só "visto na sala X" sem posição. Dizer que a posição é aproximada.
5. Consultas por voz: "onde deixei X?" / "onde está a garrafa?" ("na mesa da sala, vista há 20 minutos"), "o que tem na sala?", "o que mudou desde ontem?", "esqueça o que viu na sala" (apagar).
6. Mostrar o ambiente em holograma (reusar o mapa v26) com os objetos marcados e a hora da última vez visto.
7. Limites avisados: só enxerga o que a câmera aponta; categorias do detector são fixas (chaves/carteira podem não existir); objetos podem ter mudado de lugar (por isso a data); sem LiDAR no Poco, posição com erro.
8. Privacidade: nada de imagens guardadas, sem rostos, pessoas só como contagem; comando para apagar tudo.
Fica para depois (v29+): acompanhamento da casa inteira, câmeras fixas Wi-Fi, objetos fora da lista do detector (Groq visão sob demanda).
Testes: simulador com detecções simuladas e profundidade simulada: objeto aparece, move, some; consulta "onde está"; "o que mudou"; apagar.
Não gerar a v28 até o usuário pedir.

## 6. Detector de objetos NATIVO — GRAVADO PARA A v28 (decidido em 29/11/2026, 21:46)
Hoje: detector offline no JS (MediaPipe Tasks via WebView, v24: cbObjects / "quais objetos você vê?", "onde está a garrafa?", "quantas pessoas tem aqui?").
v28:
1. Detector de objetos nativo (MediaPipe Tasks ObjectDetector, modelo EfficientDet-Lite empacotado em assets) com delegate de GPU e CPU como reserva, lendo os quadros do mesmo fluxo da câmera nativa do combate (item 3) para não abrir a câmera duas vezes.
2. Resultados enviados ao JS em JSON pequeno (`cbNativeObjects(json)`): categoria, confiança, caixa, carimbo de tempo.
3. Alimenta: contagem de pessoas (item 4 / falas do combate), memória do ambiente (item 5) e os comandos "quais objetos você vê?", "onde está X?".
4. Câmera só com o app aberto; fora do combate, a câmera sobe sob demanda (liga, detecta, desliga) como na foto automática (item 2b).
5. Reserva: se o nativo falhar (modelo, GPU, câmera ocupada), usar o detector JS atual e avisar.
6. Verificar a licença do modelo antes de empacotar (EfficientDet-Lite é Apache 2.0 pelo MediaPipe, confirmar no build).
7. Frequência baixa (ex.: 5–10 quadros/s; 1–2/s para o ambiente) para economizar bateria e calor; sobe só no combate.
8. Testes: Java compila no CI; JS testado com detecções simuladas de um "nativo falso" (0, 1, 2 pessoas; objetos que somem/aparecem). Velocidade real, calor e acerto só no Poco.
Não gerar a v28 até o usuário pedir.

## 7. Vídeo curto automático de 10 s + análise — GRAVADO PARA A v28 (pedido em 29/11/2026, 21:49)
Pedido: o AUREN grava vídeos curtos (10 s) sozinho, sem o usuário tocar, e analisa.
Fluxo:
1. Comandos: "grave um vídeo de 10 segundos e me diga o que aconteceu", "filme 10 segundos", "grave e analise" (duração ajustável por voz: 5 a 15 s, máximo 15).
2. Só com o app aberto. Aviso falado e bipe antes ("gravando 10 segundos, 3, 2, 1") e indicador na tela durante a gravação. Nunca gravar em silêncio.
3. Gravação: câmera sob demanda (liga, grava, desliga), usando o fluxo da câmera nativa do item 3/6 quando existir; senão MediaRecorder no JS. Áudio só se o usuário pedir ("com som").
4. Análise: o Groq de visão não lê vídeo; o AUREN extrai de 4 a 6 quadros espaçados (mais um resumo de movimento pelo fluxo óptico, se couber) e envia como várias imagens numa pergunta só; responde por voz. Respeitar o limite de imagens do modelo de visão em uso e a chave do Groq (se faltar, dizer).
5. Se houver áudio e o usuário pedir ("o que foi dito?"), transcrever com o recurso de voz já existente (Whisper) — opcional.
6. Descartar o vídeo e os quadros depois de responder (mesma regra da foto); só salvar em Downloads/AUREN se o usuário pedir "salve o vídeo".
7. Combate: "grave 10 segundos do meu treino e analise" usa a pose/golpes do período (números do combat.js) junto com os quadros, para o Groq comentar a técnica.
8. Limites avisados: vê quadros, não movimento contínuo; ações muito rápidas podem não aparecer; luz fraca piora; consumo de bateria/armazenamento temporário curto.
Testes: simulador com fluxo de câmera falso: grava 10 s, extrai N quadros, chama o Groq simulado com várias imagens, fala a resposta, e confirma que apaga os arquivos temporários; erro sem chave; cancelamento ("pare").
Não gerar a v28 até o usuário pedir.

### AJUSTE do item 7 (29/11/2026, 21:51) — áudio LIGADO por padrão no vídeo de 10 s
Pedido: o áudio fica ligado e o AUREN fala o que foi dito, caso haja fala no áudio. (Substitui "áudio só se o usuário pedir".)
Implementação:
1. O vídeo de 10 s grava com áudio por padrão; "sem som" desliga.
2. Transcrever com o Whisper do Groq (`whisper-large-v3-turbo`, já usado em Whisper.java via /audio/transcriptions); precisa da chave do Groq e internet. Sem chave/internet: dizer que gravou o áudio mas não consegue transcrever agora.
3. Detectar se há fala antes de transcrever (nível de áudio/pausa); se não houver fala, não inventar: dizer "não houve fala" ou não falar nada sobre áudio.
4. Falar o que foi dito de forma curta: "Disseram: …" (texto literal, resumido se longo; limite de duração da fala). Se houver mais de uma voz ou pouca clareza, avisar que a transcrição pode estar incompleta. Não identificar quem falou.
5. Conflito de microfone: pausar a escuta da palavra "AUREN" e o reconhecimento de voz durante os 10 s e retomar depois (mic só pode ser usado por um de cada vez).
6. Privacidade: aviso falado e bipe antes de gravar (já previsto), indicador na tela; só com o app aberto; descartar áudio e vídeo depois de responder (só salvar se o usuário pedir "salve o vídeo"); a transcrição falada não é guardada na memória/histórico além da resposta do round (decidir: não guardar).
7. Teste no simulador: com fala simulada, sem fala, sem chave, retomada da escuta depois.
Não gerar a v28 até o usuário pedir.

## 8. Modo de combate: SEM falas sobre golpes e guarda (pedido em 29/11/2026, 21:56) — GRAVADO PARA A v28
Pedido: o AUREN não deve falar os golpes (meus e do adversário), nem "levantar a guarda" e dicas semelhantes.
Hoje (combat.js cbCoach/cbCue/cbSay): fala "Golpe vindo!", "Chute vindo!", "Ele está armando o direto", "Mão esquerda dele baixa…", "Sua guarda esquerda caiu", "Você está no alcance…", "Longe demais…", "Ele está avançando", "Peso na perna de trás…", "Ele está cansando: pressione", "Seu coração está a…". Já existe o comando "silencie as dicas" (cfg.cb.voz=false), mas o padrão é voz ligada.
v28:
1. Padrão novo: cfg.cb.voz=false (dicas de golpe/guarda/alcance/base/cansaço/coração NÃO são faladas). Migração única: ao atualizar para a v28, forçar cfg.cb.voz=false para quem já tinha true.
2. As dicas continuam só visuais na tela (cartão/HUD) e a vibração fica opcional (padrão: desligada para essas dicas; ligar em ⚙ > Combate). Contagem dos golpes e estatísticas continuam sendo medidas e mostradas.
3. Continua falado (canal separado, não afetado): sino e tempo do round (início, fim, pausa), resumo ao fim do round pelo Groq (se o usuário não desligar), e as falas do item de pessoas (contagem/estatura/porte ao entrar), que têm a sua própria opção. Perguntas diretas ("como ele luta?", "quantos golpes?") continuam respondendo por voz.
4. Quem quiser as dicas por voz de volta: "ligar dicas por voz" (comando já existente) ou ⚙ > Combate.
5. Teste no simulador: com voz desligada nenhum cbCue vira fala; sino/resumo/pessoas ainda falam; migração aplicada; comando de ligar/desligar funciona.
Não gerar a v28 até o usuário pedir.

## 9. Seres vivos × objetos e parado × em movimento (pedido em 29/11/2026, 22:01) — GRAVADO PARA A v28
Problema (código): `cbTrack` (combat.js ~122) cria um "lutador" para QUALQUER esqueleto devolvido pelo modelo de pose com tronco > 8 px, sem confirmar que é uma pessoa, e o maior vira `op`. O modelo de pose pode "inventar" esqueleto em objetos (cabideiro, cadeira, pôster, sombra), e a análise passa a dizer "ele está armando o direto". O detector de objetos (`cbObjects`) roda em paralelo mas não valida os esqueletos.
v28:
1. Camada de entidades (`AUREN.world`): cada coisa vista vira {id, classe, vivo, estado, velocidade, distância, ttc, confiança}. Vivo = person/cat/dog/bird/horse/cow/sheep etc. (categorias do detector); todo o resto é objeto.
2. Validação de pessoa antes de analisar golpes: só vira lutador se (a) o detector confirma "person" sobre a mesma caixa, (b) o esqueleto passa em proporções plausíveis (tronco, membros, visibilidade mínima de pontos) por alguns quadros seguidos, (c) não é imagem parada em tela/foto (sem movimento próprio quando a câmera se move = "figura"). Se falhar: NÃO gera falas nem análise de golpe para aquilo. Espelhos e telas com pessoas podem enganar: avisar como limitação.
3. Estado de movimento por entidade: parado / movendo / aproximando / afastando, com o movimento da câmera descontado (fluxo óptico v24 + giroscópio) e, com ARCore, velocidade real em m/s; sem ARCore, só "crescendo/diminuindo na imagem" (estimativa).
4. Risco de impacto (tempo para contato): ttc ≈ tamanho aparente ÷ taxa de crescimento (ou distância ÷ velocidade de aproximação com ARCore). Se ttc curto (limite conservador ajustável, ex.: < 1,5 s) e o objeto está na trajetória da câmera → alerta falado curto e vibração: "Objeto vindo na sua direção". Só fatos medidos, sem intenção.
5. Alertas diferentes: vivo em aproximação → "pessoa/animal se aproximando"; objeto → "objeto vindo". Falas de golpe só para pessoas validadas (e continuam silenciadas por padrão, item 8).
6. Reutilização: o mesmo `AUREN.world` alimenta a contagem de pessoas, o ambiente digital (item 5), o alerta de aproximação (item 4) e funções futuras (módulos da v29).
7. Limites avisados: a câmera só vê à frente; objetos muito rápidos borram e podem não ser vistos a tempo; não é um sistema de segurança nem garante proteção; falsos alarmes possíveis (limiar conservador); precisa de luz.
8. Usa o detector nativo (item 6) e a câmera nativa (item 3) quando existirem; reserva no JS.
Testes no simulador: esqueleto simulado em cadeira (sem detector "person" → não analisa), pessoa real simulada (analisa), bola parada, bola se aproximando (alerta), bola se afastando (sem alerta), câmera em movimento com cena parada (sem falso alerta).
Não gerar a v28 até o usuário pedir.

## 10. Combate "estilo detective": modo análise (HUD tático) + previsão do próximo golpe — GRAVADO PARA A v28 (decidido em 30/11/2026, 11:33)
Só dados MEDIDOS pelo AUREN. Sem modos de visão (noturna/IR/térmica, já recusados), sem marcar "ameaça", sem intenção, sem rosto, sem arma.
10.1 Modo análise (HUD tático):
- Contorno brilhante (reaproveitar a silhueta/segmentação, `cbDrawSil`) só nas pessoas CONFIRMADAS (item 9: detector "person" + esqueleto válido). Objetos e esqueletos inválidos não recebem contorno.
- Linhas finas de alcance: círculo/arco no chão ou no plano do adversário com o raio do alcance estimado (`op.reach`), mudando de cor quando você está dentro.
- Etiquetas curtas junto de cada pessoa: distância (m), lado da guarda (esq./dir./baixa), base (ortodoxa/canhota, peso na frente/atrás). Máx. 3 etiquetas, texto curto, sem poluir.
- Liga/desliga por voz ("modo análise" / "sair do modo análise") e em ⚙ > Combate; perfil economia desenha menos (sem contorno). Sem falas novas (item 8).
10.2 Previsão do próximo golpe:
- Usar a estimativa atual de golpe provável (`cbPatterns`/`op.arm`) para desenhar uma linha tracejada da mão/pé até o ponto previsto (direção do pulso e velocidade). Cor por tipo (mão/pé).
- Apagar em ~0,5 s se o golpe não vem; nunca mostrar com confiança baixa (limiar ajustável); sem tracejado se a pessoa não for válida.
- Rotular a confiança de forma discreta (ex.: espessura/opacidade), sem prometer certeza.
Reusa: combat.js (cbDrawReg/cbDrawSil/cbInfoPaint), fluxo óptico, `AUREN.world` do item 9, câmera/pose nativa dos itens 3/6 quando existirem.
Testes no simulador: pessoa simulada → contorno, círculo e etiquetas; esqueleto em objeto → nada; golpe previsto desenha e some quando não vem; modo análise liga/desliga; custo por quadro (ms) dentro do perfil.
Não gerar a v28 até o usuário pedir.

### AJUSTE do item 10 (30/11/2026, 11:34) — modo análise LIGADO AUTOMATICAMENTE ao entrar no modo de combate
- Ao entrar no modo de combate ("modo de combate"), o modo análise (HUD tático) já começa LIGADO; não é preciso pedir. A previsão do próximo golpe também.
- Padrão novo: cfg.cb.analise=true (migração: forçar true na v28 para quem já tinha o combate configurado).
- Continua possível desligar: "sair do modo análise" / "modo análise desligado" e em ⚙ > Combate (opção "Modo análise ao entrar").
- Sair do modo de combate desliga tudo normalmente. Fora do combate o modo análise não existe.
- Perfil economia: liga, mas desenha a versão leve (sem contorno) para proteger bateria/calor, e avisa na tela.
- Teste no simulador: entrar no combate → análise já ativa sem comando; desligar por voz; reabrir o combate mantém a escolha do usuário.
Não gerar a v28 até o usuário pedir.

## 11. Pontos mapeados INVISÍVEIS no modo de combate (pedido em 30/11/2026, 11:37) — GRAVADO PARA A v28
Pedido: no modo de combate não mostrar os pontos/esqueleto do corpo (pose) nem os pontos da mão (gestos). O rastreamento continua funcionando normalmente; só o DESENHO some.
v28:
1. Pose: em `cbDrawReg` (combat.js ~468) não desenhar articulações/ossos do esqueleto no combate (cfg.cb.pontos=false por padrão; migração forçando false). Continuam: contorno da silhueta, círculo de alcance, etiquetas e previsão do golpe (item 10), que não são "pontos".
2. Mãos/gestos: em `gestDraw` (index.html ~5733) não desenhar os 21 pontos da mão enquanto o modo de combate estiver ativo (body.combat). Fora do combate os pontos da mão continuam como hoje, a menos que o usuário peça para esconder também (opção).
3. Controle: ⚙ > Combate "Mostrar pontos do corpo" e "Mostrar pontos das mãos" (padrão: desligados no combate); voz: "mostrar os pontos" / "esconder os pontos".
4. Garantia: esconder é só visual; detecção, golpes, alcance, gestos (se ativos) e estatísticas não mudam; teste no simulador comparando contagens com pontos ligados × desligados e conferindo que nada é desenhado.
5. Perfil economia: como não desenha pontos, ganha um pouco de desempenho.
Não gerar a v28 até o usuário pedir.

## 12. Sua fala interrompe o AUREN (barge-in) (pedido em 30/11/2026, 11:39) — GRAVADO PARA A v28
Problema: enquanto o AUREN fala, se o usuário começa a falar, o AUREN continua falando e a escuta conflita (o microfone pega a voz dele).
Causas no código:
- `window.__wakeHit` (index.html ~1221): se o AUREN está falando e a própria fala contém "AUREN" (`Speaker.hasAuren`), o acionamento é IGNORADO (evita o AUREN se ouvir); só fora desse caso a palavra interrompe a fala.
- Não existe interrupção por simples início de fala: só a palavra "AUREN", toque no átomo, barra de espaço ou botão do microfone.
- As escutas (WakeService.java / Whisper.java) usam AudioSource.VOICE_RECOGNITION, sem cancelamento de eco; por isso o AUREN não pode "ouvir" o usuário enquanto toca a própria voz sem se confundir.
v28:
1. Detecção de fala do usuário durante a fala do AUREN (VAD): ao detectar voz humana contínua (~250–400 ms), `stopSpeaking()` imediato (corta áudio e esvazia a fila `Speaker.q`) e abre a escuta para o novo comando, sem precisar dizer "AUREN" antes.
2. Cancelamento de eco: AudioRecord com fonte VOICE_COMMUNICATION + AcousticEchoCanceler/NoiseSuppressor quando disponíveis; limiar adaptativo comparando a energia do microfone com o nível da voz do AUREN que está tocando (a TTS nativa NativeTts/Piper conhece o próprio nível); com fone de ouvido funciona melhor.
3. Corrigir o caso "AUREN diz 'AUREN'": usar o instante/nível para aceitar a palavra do usuário mesmo quando a fala do AUREN a contém, ou ignorar só a janela curta em que ele mesmo a diz.
4. Cortar também o que ainda vem da resposta: ao interromper, cancelar a resposta em fluxo do Groq (token de cancelamento) para não continuar enfileirando frases depois do corte, e descartar o resto da fala antiga.
5. Opção em ⚙ > Voz: "Interromper quando eu falar" (Desligado / Normal / Sensível), padrão Normal; no alto-falante o limiar é mais alto para evitar falsos cortes pelo eco; aviso na tela quando for ao máximo.
6. Segurança: não interromper por ruído curto (tosse, batida) — exigir duração mínima e energia de voz; em modo de combate, não interromper por barulho de treino (usar limiar mais alto ou só a palavra "AUREN").
7. Escuta pausa enquanto o AUREN fala só quando o barge-in estiver desligado.
8. Testes no simulador: fala do usuário simulada durante TTS simulada → corta e escuta; ruído curto → não corta; resposta em fluxo cancelada; AUREN dizendo "AUREN" não se auto-aciona. Eco real, sensibilidade e falsos cortes só se confirmam no Poco (alto-falante vs fone).
Não gerar a v28 até o usuário pedir.

## 13. Sem átomo embaixo no VR/combate + sem botão ⚙; configurações do AUREN só por voz, sem confundir com as do celular (pedido em 30/11/2026, 11:44) — GRAVADO PARA A v28
13.1 Átomo inferior:
- Hoje o CSS já tenta esconder: combat.js:83 (`body.combat … .atomwrap{display:none!important}`) e index.html:405 (`body.vr #app…{display:none}`); no HUD o átomo é fixo embaixo (`body.hudar .atomwrap`, index.html:333, z-index 3). O usuário ainda o vê: provável causa = a classe `combat` só entra depois do carregamento dos modelos (janela em que o átomo aparece) e/ou o átomo aparecer por baixo em algum estado. Reproduzir no simulador (entrar no combate e no VR e ler o `display` do #atomwrap) antes de corrigir.
- v28: esconder o átomo desde o INÍCIO da entrada nos dois modos (classe aplicada antes de carregar), com regra mais forte (`body.vr .atomwrap, body.combat .atomwrap, body.vr-pend, body.combat-pend {display:none!important; visibility:hidden}`), e conferir que nenhum outro elemento do átomo/HUD inferior apareça. Átomo volta ao sair do modo. Nesses modos, tocar no átomo para falar/parar não existe: usar só a voz.
13.2 Botão ⚙:
- Remover `#btnSet` (index.html:500, ligado em 4666/5789/7303) e os estilos (330). Configurações só por voz ou digitando no campo de texto.
- Trocar todos os textos que mandam ir "em ⚙ → X" por "diga: abrir configurações do AUREN" (há mais de 15 mensagens, incluindo as de falta de chave do Groq, Spotify e visão).
- Reserva para não ficar sem acesso se o microfone/reconhecimento falhar: o campo de texto aceita "configurações do AUREN"; opcional (padrão ligado, o usuário pode desligar) um gesto escondido, ex.: segurar 2 s no relógio/título do HUD. Primeira abertura do app: avisar uma vez como abrir as configurações.
13.3 Desambiguação AUREN × celular:
- Hoje há conflito: `n:'celular'` (index.html:2053) captura "configurac|ajustes"; a rota geral (5297) abre as do AUREN só se não aparecer celular/android/wi-fi etc.; e 1695 trata "configurações de/do X" como telas do Android (ex.: "configurações de voz" pode abrir a voz do Android).
- Regras novas, em ordem: (a) "configurações do AUREN", "suas configurações", "configurações do assistente", "abrir seus ajustes" → AUREN; (b) "configurações do celular/Android/do telefone", "ajustes do sistema", Wi-Fi, Bluetooth, bateria, tela, som, localização, "roteador/hotspot" → celular; (c) seção do AUREN pelo nome + "do AUREN" ou nome exclusivo do AUREN (inteligência/Groq, ativação por voz, casa inteligente, módulos, combate, sensores, música e celular) → abre a seção do AUREN direto; (d) frase ambígua ("abrir configurações", "configurações de voz", "ajustes de tela") → o AUREN pergunta "Do AUREN ou do celular?" e abre o microfone sozinho para a resposta; nunca adivinha.
- Resposta sempre diz qual abriu: "Configurações do AUREN abertas" / "Abri as configurações do celular".
13.4 Testes no simulador: frases dentro de cada grupo, as ambíguas (pergunta), seção direta, átomo oculto na entrada do combate/VR e restaurado na saída, ausência do botão, textos sem "⚙", abertura por texto digitado e pelo gesto de reserva.
Não gerar a v28 até o usuário pedir.
