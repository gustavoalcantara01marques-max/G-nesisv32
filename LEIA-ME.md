# Gênesis para Android (APK) — versão 32

O Gênesis é o AUREN com outro nome e um motor novo de **modelos 3D e hologramas**. É um **app separado**
(pacote `com.genesis.assistente`, que agora também é o pacote do código): instala ao lado do AUREN, começa do zero
(sem memória nem chaves) e tem a própria assinatura.

## Gerar o APK no GitHub
1. Crie um repositório e envie **todo o conteúdo desta pasta**, inclusive `.github`.
2. Aba **Actions**, rode **uma vez** **Treinar palavra Gênesis (openWakeWord)** — 1 a 3 h. Publica a Release `palavra-genesis`.
3. Depois rode **Gerar APK do Gênesis**. O APK sai na aba **Releases** como `Genesis.apk` (tag `g31.N`), junto com o
   `Genesis-PC.exe`.
   - Sem a palavra treinada, o APK sai mesmo assim: com o app aberto, “Gênesis” é ouvida pelo reconhecimento de
     voz do Android; a escuta em segundo plano chega quando a Release `palavra-genesis` existir.
   - A v30 **não precisa mais** da ação “Preparar modelos do Gênesis (SDXS)” nem da Release `modelos-sdxs-v1`
     (pode apagar as duas). Se o download do U²-Net falhar, a build **para** com erro (antes seguia sem ele).

## Novo na v32
Detalhes em `docs/v32/NOTAS.md`. Tudo por voz; o que é sensível pede “sim”.
- **Ligações:** “ligue para o João” (chip) ou “ligue para a mãe pelo WhatsApp” / “chamada de vídeo…”.
- **Voz do dono:** “aprenda minha voz” — depois, nas ligações, mensagens e pagamentos só vale o “sim” dito por você.
- **Agente em qualquer app instalado:** “no iFood peça uma pizza”, “pelo Instagram mande oi para a Ana”.
- **Rotinas aprendidas** (sempre pergunta antes), **resumo do dia**, **modo conversa** (“vamos conversar”).
- **Memória espacial** (“onde deixei a chave?”), **tradução ao vivo**, **tutorial holográfico** (“como conserto/monto”).
- **Escanear o cômodo** (“escaneie a sala”, “cabe um sofá de 2 metros?”), **objeto animado**, **esboço no ar → 3D**,
  **peça de reposição pela foto**, **física na mesa** (“solte”, “derrube”, “aguenta 2 kg?”).
- **Casa por gestos:** preparada (aparelhos guardados; controle quando houver Home Assistant).
- **Mais leve:** a tela antiga de RA e código sem uso saíram; a tela abre antes dos módulos carregarem.

## Novo na v31
- **HUD limpo:** o **G do Gênesis** no lugar do átomo (com as mesmas animações ao ouvir, pensar e falar); sem as dicas
  no círculo ciano; sem “GESTOS ATIVOS”; os gestos continuam funcionando, só **sem o contorno da mão** na tela.
- **Só voz:** a resposta não aparece mais escrita. Imagens, códigos e arquivos ficam prontos e só abrem quando você diz
  **“mostre”** (ou toca). Os avisos curtos também passaram a ser falados.
- **O modelo 3D fica na mesa dentro do HUD**, sem tela separada e sem botões: a câmera do ARCore vira o fundo do HUD
  (relógio, bateria, o G e a escuta continuam). O modelo vai sozinho para a primeira mesa que a câmera achar.
  Os gestos da mão recebem as imagens da câmera do ARCore (a câmera é uma só). “Tire o modelo da mesa” devolve a
  câmera ao HUD. Tocar no modelo escolhe a peça (o Gênesis fala o nome).
- **Texto → 3D por várias vistas** (ligado por padrão):
  1. o Groq descreve o objeto e escolhe as vistas: **frente, trás, as duas laterais, cima e baixo** (e as diagonais
     quando o objeto tem mais de quatro lados);
  2. a **frente** sai do FLUX.1 [schnell] (2 a 4 imagens conferidas, a melhor);
  3. **prévia por voz:** a frente aparece no HUD e o Gênesis pergunta “continuo?” — diga **“sim”**, **“outra”** ou **“cancele”**
     (sem resposta em 3 minutos, ele segue);
  4. as **outras vistas** saem do **FLUX.2 [klein]** na Cloudflare, usando a frente como **referência** (o mesmo objeto);
  5. a forma 3D sai do **Hunyuan3D-2mv** (Space da Tencent no Hugging Face) com frente, trás, esquerda e direita;
  6. no celular: as **cores vêm das próprias vistas**, a frente é alinhada pela silhueta, e as vistas de **cima e baixo
     corrigem o volume** (só se combinarem com o modelo e sem tirar mais de 25% dele);
  7. se o Hunyuan falhar (cota de GPU, Space dormindo), usa o SF3D só com a frente e **diz isso**.
  - O **token do Hugging Face** (Configurações › Modelos 3D) aumenta a cota grátis de GPU do Hunyuan.
  - Gasta mais cota da Cloudflare por pedido: 2 a 4 imagens da frente + 5 a 9 vistas.
- **Progresso falado:** “metade pronta” e o aviso no fim.
- **Controle do celular por voz:** Wi-Fi, Bluetooth, dados, modo avião, localização, NFC e agora **Não perturbe,
  rotação automática, brilho automático, economia de bateria, tema escuro, ponto de acesso e sincronização automática**,
  além de **qualquer bloco das Configurações rápidas** (“ative o bloco Lanterna nas configurações rápidas”).
  - Só pergunta antes no que pode derrubar a internet ou o GPS: **ligar o modo avião, desligar Wi-Fi, desligar dados,
    desligar a localização**. O resto é feito direto e **conferido** (se não deu, ele diz).
  - Como ele consegue: o jeito oficial do Android quando a permissão já foi dada (Não perturbe, “Alterar configurações
    do sistema”, sincronização); senão o **Shizuku**; senão a **Acessibilidade do Gênesis** toca no botão ou no bloco das
    Configurações rápidas e fecha a cortina. Na primeira vez de rotação/brilho automático/Não perturbe, ele abre a tela
    para você liberar o Gênesis **uma vez**.
- **Configurações mais limpas:** à vista só Voz, Inteligência, Ativação por voz, Modelos 3D, Controle do celular e Perfil;
  o resto fica em **“Mais opções”**, e o avançado do motor 3D em **“Avançado do motor 3D”**.
- **Limpeza automática:** a cada abertura, arquivos temporários com mais de 3 dias saem do cache (nunca a galeria).

### Assinatura (importante)
- O projeto traz uma chave nova, `app/genesis-assistente.keystore`, com a senha escrita em `app/build.gradle`
  (como no AUREN). Num repositório público, qualquer um pode ver essa chave.
- Mais seguro: crie os segredos `GENESIS_KEYSTORE_B64` (o arquivo .keystore em base64) e `GENESIS_KEYSTORE_PASS`
  (a senha) em Settings › Secrets and variables › Actions. Com eles, a build usa a sua chave e ignora a do projeto.
  Troque **antes** da primeira instalação: com outra chave o Android não instala por cima.
- **Não use** o `genesis.jks` do projeto Gênesis original (a senha dele está no arquivo e o repositório é público).
- A troca do pacote do código (`com.auren.app` → `com.genesis.assistente`) **não muda** o app instalado: o
  `applicationId` já era `com.genesis.assistente`, então a v30 instala por cima da v29 (mesma chave).

## Texto → imagem com o FLUX na Cloudflare (novo na v30)
O SDXS (texto → imagem no celular) saiu. Agora a imagem vem do **FLUX.1 [schnell]** no **Workers AI da Cloudflare**
(cota grátis diária). Na primeira vez que a v30 abre, ela apaga os arquivos do SDXS que estavam no celular e escreve
no Registro quanto espaço liberou.

**Configurar (uma vez):**
1. Crie uma conta grátis em dash.cloudflare.com.
2. Copie o **ID da conta** (aparece em *Workers e Pages*, à direita, ou na URL do painel).
3. Em *Minha conta › Tokens de API › Criar token*, use o modelo **“Workers AI”** e copie o token.
4. No Gênesis: **Configurações › Modelos 3D e hologramas › Cloudflare**: cole o ID e o token, escolha os passos
   (4 a 8, padrão 4) e quantas imagens por pedido (2 a 4, padrão 3) e toque em **Testar Cloudflare**.
   (No Estúdio 3D: botão **Nuvem**, mesma seção.)
- O ID e o token ficam **só no celular** (não vão para o backup, nem para a página, nem para o GitHub).
- Erros aparecem em português no Registro e na voz: sem internet, token errado ou sem permissão, ID da conta errado,
  **cota do dia esgotada** (volta no dia seguinte). Erros 429 e 5xx são repetidos sozinhos (até 3 vezes).
- Sem a Cloudflare, **texto → 3D** avisa o que falta; **foto → 3D**, escaneamento e biblioteca continuam.

**Como o texto vira imagem para o 3D:**
- **Prompt pensado para 3D**: sempre com o complemento fixo (objeto inteiro, centralizado, ~80% do quadro, vista de
  três quartos, fundo branco liso, luz suave de estúdio, sem texto, sem outros objetos; nunca folha com várias vistas).
  Com o Groq, ele reescreve em inglês pensando nas seis vistas e lista as partes obrigatórias
  (JSON `{"prompt","partes_obrigatorias","vista"}`, conferido); sem o Groq, usa o pedido traduzido + o complemento.
- **Conferência com o U²-Net antes do SF3D**: margem de 3% em cada lado, área entre 15% e 90% e um só objeto grande.
  Imagem reprovada → nova semente (até 3 vezes); se todas falharem, usa a menos ruim e avisa.
- **2 a 4 imagens por pedido**: com o Groq, a visão escolhe a melhor (JSON `{"melhor","notas","motivo"}`, conferido;
  resposta inválida → a primeira aprovada); sem o Groq, a de maior nota na conferência. Notas e motivo vão para o Registro.

## O motor de modelos 3D e hologramas
- **Texto → 3D (v31):** Groq (planeja as vistas) → **FLUX na Cloudflare** (frente + outras vistas com referência) →
  **Hunyuan3D-2mv** (várias vistas, Hugging Face) → **núcleo C++ no celular** (volume, correção pelo cima/baixo, reparo,
  peças, cores pelas vistas). Desligando “Gerar por várias vistas”, volta ao caminho da v30 (uma imagem → SF3D).
- **Foto → 3D** (câmera ou galeria), **escaneamento guiado**, **recriar holograma** a partir de uma foto.
- **Hologramas na realidade aumentada** (ARCore): pedestal, anéis de luz, feixe, holograma ou cores, visão explodida,
  pirâmide holográfica e vídeo do holograma (Filmes/Genesis).
- **Novo na RA (v30):**
  - **Toque numa peça** para selecionar: o Gênesis fala o nome; depois diga “junte com a 2”, “esconda essa”.
  - **Oclusão por profundidade**: o holograma some atrás de objetos reais (celular com Depth API do ARCore).
  - **Vários modelos na mesa**: “ponha a caneca ao lado do vaso” (até 4 da galeria ao lado do principal).
  - **Gravar a RA com a câmera** (MP4 em Filmes/Genesis, **sem áudio**).
  - **Medida real**: “deixe com 10 cm de altura” — régua amarela na mesa e o STL sai com essa altura.
- **Edição por voz com a IA** (precisa do Groq): “deixe a alça mais grossa”, “tire a base”. A IA olha o modelo, muda
  o volume e confere a qualidade; se piorar muito, desfaz sozinha.
- **Uma frase só**: “crie uma caneca e mostre na mesa” — gera e, quando fica pronto, abre a RA e põe na mesa.
- **Lembra pedidos**: “faça igual à caneca de ontem, só que vermelha” (guarda os últimos 80 pedidos no celular).
- **Biblioteca 3D**: os modelos baixados guardam de novo a **licença e a origem** (autor, link, licença) no histórico.
- **Exportar** GLB, OBJ e STL (Download/Genesis). A **K1 Max** continua (andamento, câmera, aviso ao terminar).
- **Privacidade:** o texto do pedido vai para a Cloudflare (FLUX) e para o Groq; as imagens vão para o Hugging Face
  (Hunyuan3D-2mv ou SF3D, públicos, podem ter fila). Dá para usar uma cópia sua do Space em Configurações › Modelos 3D e hologramas.

## Por voz (diga “Gênesis” e peça)
- “Crie um modelo 3D de uma caneca azul” · “crie uma caneca e mostre na mesa” · “gere um holograma de um dragão”
- “Faça igual à caneca de ontem, só que vermelha” · “transforme essa foto em 3D” · “escanear um objeto”
- “Como está o modelo?” · “pause a geração” · “continue a geração” · “cancele a geração” · “limpe a fila”
- “Mostre o holograma” · “explodir” · “montar” · “modo normal” · “modo holograma” · “gire 90 graus” · “pirâmide holográfica”
- Na RA: toque numa peça → “junte com a 2” · “esconda essa” · “mostre todas as peças” · “selecione a peça 3”
- “Deixe com 10 cm de altura” · “ligue a oclusão” · “grave a realidade aumentada” · “pare de gravar”
- “Ponha a caneca ao lado do vaso” · “tire a caneca da mesa” · “limpe a mesa”
- “Deixe a alça mais grossa” · “tire a base” · “refine o modelo” · “corrija o modelo” · “desfaça” · “refaça”
- “Exporte em STL de 8 centímetros” · “exporte em GLB” · “grave um vídeo do holograma” · “meus modelos 3D” · “abra o 2”
- “Use 4 imagens do FLUX” · “use 6 passos do FLUX” · “ligue as texturas” · “abra as configurações de modelos 3D”
- Prévia da frente: “sim” · “outra” · “cancele” · “mostre” (abre a imagem, o código ou o arquivo que ficou pronto)
- “Tire o modelo da mesa” · “ligue o Bluetooth” · “ative o Não perturbe” · “desligue a rotação automática”
- “Ligue a economia de bateria” · “ative o tema escuro” · “ligue o ponto de acesso” · “o Não perturbe está ligado?”
- “Ative o bloco Lanterna nas configurações rápidas” (qualquer bloco pelo nome)

## Testes
- `tests/genesis/*.cpp`: núcleo C++ (g++). `tests/ci_core.mjs`: geometria da página, PLY, licenças, mapa.
- `app/src/test/.../FluxClientTest.kt`: Cloudflare **falsa** (servidor local): sucesso, token errado, cota esgotada,
  repetição em 5xx e 429, sem internet. `ImageCheckTest.kt`: bordas, área e vários objetos com máscaras sintéticas.
  `GroqJsonTest.kt`: JSON do Groq (prompt e escolha da imagem), inclusive respostas quebradas.
  `MultiViewTest.kt` (v31): vistas planejadas, eixos, alinhamento da frente pela silhueta, cores pelas vistas e a
  correção pelo cima/baixo, tudo com malhas e imagens sintéticas. O `FluxClientTest` também cobre o FLUX.2 [klein]
  (multipart com a referência, repetição no 503, modelo recusado).
  Rodam na build (passo “Testar o motor”) com `gradle :app:testReleaseUnitTest`.
- `tests/ci_web.py`: a página inteira num navegador simulado; o motor nativo é **simulado** por `tests/web/gnmock.js`
  (inclui as rotas de voz da v30 e da v31: HUD, só voz, “mostre”, prévia, modelo na mesa, configurações do celular).
- O código Kotlin/C++ do motor, a Cloudflare de verdade, o Hunyuan3D-2mv, a RA no HUD e o controle do celular só são
  testados de verdade no celular.

---

# Histórico: AUREN para Android (versões 1 a 28)

> A v29 (primeira do Gênesis) usava o SDXS no celular; veja `docs/v29`. Notas da v30: `docs/v30/NOTAS.md`; da v31: `docs/v31/NOTAS.md`.

## Jeito mais fácil: gerar o APK no GitHub (grátis, sem instalar nada)
1. Crie uma conta em github.com (se não tiver).
2. Clique em **New repository**, dê o nome `auren`, deixe **Public** ou **Private** e crie.
3. Na página do repositório, clique em **uploading an existing file**, arraste **todo o conteúdo desta pasta**
   (inclusive a pasta `.github`) e clique em **Commit changes**.
   - Se a pasta `.github` não subir pelo navegador, crie o arquivo manualmente em
     **Add file > Create new file**, com o nome `.github/workflows/build-apk.yml`, e cole o conteúdo do arquivo.
4. Abra a aba **Actions**. O processo "Gerar APK do AUREN" começa sozinho (leva ~5 minutos).
   Se pedir, clique em **I understand my workflows, go ahead and enable them** e depois em **Run workflow**.
5. Quando ficar verde, abra a aba **Releases** (lado direito da página inicial do repositório)
   e baixe o **AUREN.apk** (versão de teste, instala normalmente) — pode ser direto pelo celular.

## Alternativa: Android Studio
Abra esta pasta no Android Studio > menu **Build > Build App Bundle(s) / APK(s) > Build APK(s)**.

## Instalar no celular
1. Abra o `AUREN.apk` no celular.
2. Se o Android avisar, permita **Instalar apps desconhecidos** para o navegador/gerenciador de arquivos.
3. Abra o AUREN e permita o **microfone**.

## Voz masculina
O app usa a voz do próprio Android. Para a melhor voz masculina:
Configurações do Android > Sistema > Idioma > **Saída de texto para voz** > Mecanismo do Google >
**Instalar dados de voz** > Português (Brasil) > baixe as vozes.
Depois, no AUREN, abra ⚙ > Voz do sistema, escolha uma voz (as marcadas com ♂ são prováveis masculinas) e toque em **Testar voz**.

## Observações
- O reconhecimento de voz usa o serviço do Google no Android (precisa do app Google atualizado).
- O "núcleo neural" local normalmente não roda dentro de apps Android; para conversas livres,
  ative o **Modo avançado online** em ⚙.
- A palavra de ativação funciona, mas o Android emite um bipe cada vez que o microfone reinicia.

## Versão 6 — neural e voz embutidas

- A build do GitHub baixa o modelo Qwen 2.5 (0,5B) e grava os arquivos da voz Piper **dentro do APK**. O app não baixa nada depois de instalado.
- A Piper masculina é a única voz. A neural roda por código nativo (MediaPipe).
- O APK fica grande (várias centenas de MB) e a build demora mais. Só celulares de 64 bits (arm64).
- Opcional: se criar um segredo `HF_TOKEN` (Settings > Secrets and variables > Actions), a build o usa para baixar do Hugging Face.

## Versão 7 — comandos do celular e visão

- **Por voz (só no app):** "abrir WhatsApp", "ligar para Maria" (abre o discador, você toca em ligar; pede permissão de contatos na primeira vez), "alarme para as 7:30", "timer de 5 minutos", "rota para Avenida Paulista", "onde fica o Ibirapuera".
- **Foto:** botões 📷 (câmera) e 🖼 (galeria) ao lado do campo de texto, ou por voz: "tire uma foto e me diga o que é", "analise uma foto da galeria", "leia o texto dessa foto".
- A descrição da foto é feita online (Pollinations). O texto da foto é lido offline (ML Kit). Dá para desligar o envio de fotos nas configurações.

## Versão 8

- Sem a conversa contínua (∞) e sem os status do canto superior esquerdo.
- Neural: Qwen 2.5 **1,5B** (q8). APK perto de 1,8–1,9 GB; recomenda-se 6 GB de RAM ou mais.
- **Voz Piper nativa** (sherpa-onnx): bem mais rápida. Se não carregar, o app volta sozinho para a Piper do navegador.
- **Palavra de ativação em segundo plano** (Vosk, offline): com a tela ligada, dizer "AUREN" abre o app e ele já ouve. Para abrir sozinho, conceda "Sobrepor a outros apps" em ⚙ > Ativação. As configurações mostram o que a escuta está ouvindo, para calibrar.
- **Lembretes nativos**: tocam como notificação mesmo com o app fechado, e voltam a ser agendados depois de reiniciar o celular.

## Versão 9 — correções

- Voz: toca em PCM 16 bits pela saída de mídia; se a voz nativa falhar ou demorar, troca sozinha para a do navegador. Em ⚙ dá para escolher "Motor da voz: Navegador".
- Mensagens nunca são ignoradas: se ele ainda estiver respondendo, a nova mensagem aparece na conversa e é respondida em seguida. A neural tem tempo-limite (45 s para começar).
- Escuta "AUREN": liga logo ao abrir; reconhece sons parecidos (auren, aurem, orem, ao rem, lauren…) e aceita palavras extras em ⚙. A tela mostra o status e o que foi ouvido.
- Configurações reorganizadas; sem a escolha de modelo (0,4 / 1 / 2 GB).
- Lembretes não repetem quando o Android já tocou com o app em segundo plano.

## Versão 10 — interface mais limpa, histórico por data e escuta openWakeWord

- **Botão +** ao lado do campo de texto: Falar, tirar foto, analisar foto da galeria, resumir, explicar, traduzir, ler em voz alta e exportar conhecimento. Saíram os botões de histórico, ferramentas e arquivos do topo e o microfone/fotos da barra de baixo. Tocar no átomo também começa a ouvir.
- **Histórico por voz ou texto:** "mostre o histórico de hoje", "histórico de ontem", "mostre o histórico do dia 14", "o que conversamos segunda". As setas ‹ › trocam de dia. "Apague o histórico de ontem" pede confirmação. O histórico fica guardado no aparelho (começa a contar a partir da v10).
- **Arquivos por voz:** "mostre todos os arquivos gerados dia 14", "mostre os arquivos de hoje", "mostre os arquivos gerados". A lista vem da pasta Downloads/AUREN, com botões Abrir e Enviar.
- **Mais leve:** o átomo virou um desenho em canvas, limitado a 30 quadros por segundo (15 enquanto a neural pensa), com resolução limitada; parado por 5 segundos, ele congela e só "respira". Sem desfoques e brilhos pesados. O histórico só é desenhado quando está aberto e recebe só a mensagem nova.
- **Escuta openWakeWord:** reconhece o som da palavra AUREN (em vez de transcrever a fala). Precisa de um modelo treinado só uma vez:
  1. Aba **Actions** > **Treinar palavra AUREN (openWakeWord)** > **Run workflow** (leva de 1 a 3 horas).
  2. Quando ficar verde, aparece a Release **palavra-auren** com o arquivo `auren.onnx`.
  3. Rode de novo **Gerar APK do AUREN**. A partir daí o APK já vem com a escuta openWakeWord.
  - Sem o modelo, o APK continua funcionando com a escuta Vosk.
  - Em ⚙ > Ativação por voz: **Motor da escuta** (Automático, openWakeWord ou Vosk) e **Sensibilidade**. O campo "Nível da palavra" mostra a nota de 0 a 1 enquanto você fala; ele dispara quando passa do limite.

## v11
- Voz: a frase não é mais cortada no meio ("Rio de | Janeiro"); só corta em pontuação ou antes de "e/que/mas…".
- Voz nativa: um único player de áudio para a resposta inteira (sem micro-pausa entre trechos) e menos threads para sobrar processador ao Qwen.
- Build: passo do Vosk acha o `final.mdl` em qualquer pasta do pacote e lista o conteúdo no log.
- Botão "Falar" saiu do +: para falar, toque no átomo ou diga AUREN.
- ⚙ → Voz: "Motor da voz" com a opção Nativa (Piper no Android) e "Sensibilidade do reconhecimento de voz" (tempo de silêncio antes de encerrar).
- ⚙ → Ativação por voz: sensibilidade da palavra também vale para o Vosk.
- Átomo: não pausa mais quando parado; só para com a tela apagada ou o app minimizado.

## v11.1
- Abrir o app pela palavra AUREN fora do app: mostra uma janela de 1 pixel por um instante (com a permissão de sobrepor) para o Android liberar a abertura; tenta também pelo PendingIntent com licença de segundo plano; se não abrir em 1,5 s, mostra a notificação.
- Xiaomi/Redmi/Poco: em ⚙ → Ativação por voz aparecem "Pop-up em segundo plano" (com status) e "Início automático", com botões que abrem a tela certa.

## v12
- Abre direto na interface (sem a tela "INICIAR").
- Voz nativa consertada: o sherpa-onnx 2.x tirou o espeak-ng, e a voz Piper ficava muda ("a voz nativa não tocou"). A build agora usa o sherpa-onnx 1.13.8, que tem o espeak-ng. Em ⚙ → Voz aparece o motivo de qualquer falha.
- APK menor: saíram a voz de reserva do navegador (cópia da Piper em WebAssembly) e o Vosk. A escuta usa só o openWakeWord; a build exige a Release "palavra-auren".
- Versão "release" (mais rápida) com assinatura fixa (`app/auren.keystore`): a partir da v12, dá para instalar por cima sem desinstalar e sem perder o histórico.
- Neural: a animação desacelera enquanto ele pensa, sobrando processador para a neural e a voz.
- Correções: prazo da voz mais folgado (não marca falha à toa), código do WebLLM removido, abrir sozinho no Xiaomi (v11.1).

## v13
- **IA online: Groq (única).** O Qwen (neural local) saiu do app e do build, e o APK ficou muito menor (não precisa mais do modelo de ~1,5 GB, nem do download dele na build).
  - Em ⚙ → Inteligência (Groq): cole a **chave** (grátis, sem cartão: console.groq.com/keys), toque em **Testar** (confere a chave e atualiza a lista de modelos) e escolha o modelo de conversa e o de programar/modelar. Os dois começam em `llama-3.3-70b-versatile`; se um modelo sair do ar ou atingir o limite, o app tenta os outros sozinho.
  - As chamadas ao Groq passam pelo lado nativo do app (Java), então não dependem das regras de CORS do navegador.
  - Sem a chave ou sem internet, continuam funcionando lembretes, listas, notas, comandos do celular, voz, arquivos e a base de conhecimento.
  - O Pollinations de texto foi removido. A geração de imagens continua usando o Pollinations.
- **Modo economia de bateria** (⚙ → Tela): átomo quase parado (~2 quadros/s), sem partículas de fundo e sem sombras, blur e animações. O visualizador 3D também não gira sozinho.
- **Modelos 3D (3MF):** peça "crie um modelo 3D de um porta-caneta". A IA descreve as peças (caixa, caixa oca, cilindro/tubo/hexágono, cone/pirâmide, esfera, toro, extrusão de polígono, com posição, rotação e cor); o app monta a malha, confere o tamanho, centraliza na mesa, grava o `.3mf` em Downloads/AUREN e **abre o visualizador 3D**. Arraste para girar, pinça para aproximar, toque duas vezes para centralizar, **X** (ou voltar) para fechar. "Aumente a altura dele" altera o último modelo; "mostre o último modelo 3D" reabre; no painel de arquivos o botão **Ver 3D** abre os modelos criados.
- **Programação:** peça "crie um código em Python que…", "programe um site de…", "corrija este código…". O AUREN escreve arquivos completos, mostra numa janela (com **Copiar**, **Copiar tudo** e **Executar** para páginas HTML) e salva em Downloads/AUREN (um arquivo, ou um `.zip` se forem vários). "Adicione… no código" altera o último. Apps, jogos e sites sob medida também passam por aqui.
- Visão (descrever fotos) usa o modelo de visão do Groq; ler texto de fotos continua offline.
- Build: removido o passo do modelo da neural e a dependência MediaPipe. versionCode 14, tag v13.

### v13: abrir o AUREN pela palavra, fora do app
Na v12, dizer "AUREN" na tela inicial não abria o app: o Android 14 e o HyperOS bloqueiam apps que tentam abrir sozinhos em segundo plano. Agora a abertura vai em camadas:
1. **Assistente padrão (opcional, o mais garantido):** em ⚙ → Ativação por voz → "Assistente padrão do celular", toque em **Escolher** e selecione AUREN em "Assistente digital". Assim a palavra abre o app pelo caminho oficial dos assistentes, e segurar o botão liga/desliga também chama o AUREN já ouvindo. O ditado de outros apps continua indo para o reconhecedor do Google.
2. Um **balão do AUREN** aparece no topo da tela (janela sobreposta, real e visível), e o app é aberto direto, trazendo a tarefa para a frente, e por PendingIntent.
3. Se em 1,6 s o Android não deixar, o balão vira **"Toque para abrir o AUREN"** (10 s) e sai a notificação.
4. **Últimas chamadas** em ⚙ → Ativação por voz: hora, nível da palavra e se abriu sozinho ou foi bloqueado. Mande print disso se continuar sem abrir.
- Xiaomi/Poco: o nome da permissão no HyperOS é "Abrir novas janelas enquanto em segundo plano" (ou "Exibir janelas pop-up enquanto executa em segundo plano").
- Arquivos novos: `AurenVoiceService.java`, `AurenSessionService.java`, `AurenRecognitionService.java`, `res/xml/auren_voice.xml`, `res/xml/auren_recognizer.xml`. Mudaram também `AndroidManifest.xml`, `WakeService.java` e `MainActivity.java`.

## v13.1: correção da escuta "AUREN"

- O build agora usa a **mesma versão** do ONNX Runtime que a voz nativa (sherpa-onnx) já traz, para a parte Java (`ai.onnxruntime`) e a parte nativa (`.so`) combinarem. Se essa versão não existir no Maven, usa a 1.15.1.
- O build **confere** se o pacote baixado tem a classe `ai.onnxruntime.OrtEnvironment` e a ponte `libonnxruntime4j_jni.so`, e depois confere se as duas **entraram no APK**. Se faltar algo, o build falha com a mensagem exata, em vez de gerar um APK sem a escuta.
- O diagnóstico em ⚙ › Ativação por voz agora separa: "não veio no APK" × "está no APK, mas a parte nativa não carregou: <erro exato>".

Arquivos alterados: `.github/workflows/build-apk.yml`, `app/src/main/java/com/auren/app/OrtNet.java`, `app/build.gradle`, `LEIA-ME.md`.

## v14

**Escuta "AUREN" (correção):** a voz nativa traz o ONNX Runtime 1.28.2 e a escuta usa o 1.15.1. Os dois motores tinham o mesmo nome (`libonnxruntime.so`), e no APK só cabe um, então a escuta acabava ligada ao motor errado (`cannot locate symbol "OrtGetApiBase"`). Agora o build renomeia o motor da escuta para `libortwakeword.so` (script `.github/scripts/ort_rename.py`) e ajusta a ponte Java dela para usar esse nome. O build confere tudo dentro do APK e fica vermelho se algo não bater.

**Sensibilidade da palavra:** vale agora também para a escuta dentro do app. Mais baixa = só "AUREN" dito com clareza, no começo da frase; a escuta nativa exige de 1 a 3 notas seguidas acima do limite.

**Removidos:** modo economia de bateria e modo leve.

**Modelos 3D:** novas peças (casco de barco, revolução/torno, cunha, pirâmide, semiesfera, elipsoide, extrusão em pé). A IA escreve um plano antes das peças, usa o gpt-oss-120b quando disponível, e o AUREN pede de novo quando vem peça desconhecida ou poucas peças para um objeto complexo.

**Celular:**
- Música toca sozinha: Spotify, YouTube Music, Deezer e outros. Para o play automático, libere em ⚙ → Música e celular → Tocar sozinho ("Acesso a notificações"; em celulares com Android 13+, se estiver bloqueado: Configurações › Apps › AUREN › ⋮ › Permitir configurações restritas). No YouTube (vídeo) ele só abre a busca.
- Pausar, continuar, próxima e anterior; volume, brilho, lanterna, silencioso/vibrar.
- Abre qualquer app pelo nome ("abra o Duolingo", "abra o Nubank"), mesmo com pequenos erros de fala.
- Links: "resuma este link: …" lê a página; "abra o link …" abre no navegador.
- Modo avião, Wi-Fi e dados abrem o painel rápido do Android (o Android não deixa apps mudarem isso sozinhos). Bluetooth: liga com um toque em Permitir; "conecte com X" abre a lista com o aparelho (apps comuns não podem conectar fones sozinhos).

**Controle remoto infravermelho:** + → Controle remoto. Escolha o aparelho e a marca; o AUREN testa os códigos com você e guarda o que funcionar. Códigos do Flipper-IRDB (domínio público, CC0) e dos controles universais do Flipper Zero, baixados na hora de configurar. Por voz: "ligue a TV", "aumente o volume da TV", "canal 12", "ligue o ar em 22 graus", "desligue o ar".

**+ (menu):** organizado em grupos, com atalhos para tudo isso; tudo também funciona por voz.

Arquivos novos: `app/src/main/java/com/auren/app/DeviceTools.java`, `app/src/main/java/com/auren/app/MediaListener.java`, `.github/scripts/ort_rename.py`.
Arquivos alterados: `.github/workflows/build-apk.yml`, `app/build.gradle`, `app/src/main/AndroidManifest.xml`, `app/src/main/assets/www/index.html`, `app/src/main/java/com/auren/app/MainActivity.java`, `app/src/main/java/com/auren/app/OrtNet.java`, `app/src/main/java/com/auren/app/WakeService.java`, `LEIA-ME.md`.

### v14: aviso do Google Play Protect
O "Tocar sozinho" usa o acesso a notificações, e no Brasil o Play Protect bloqueia apps de fora da Play Store que pedem esse acesso. Para instalar: pause o Play Protect (Play Store › foto do perfil › Play Protect › ⚙), instale e depois reative. Para ligar o acesso: Configurações › Apps › AUREN › ⋮ › "Permitir configurações restritas".
- Música tocando sozinha (ajuste): o Spotify e o YouTube Music só abrem a busca quando recebem o nome da música. Agora o AUREN acha a música exata (busca no YouTube e, para Spotify/Deezer/Apple Music/Amazon Music, converte o link pelo serviço song.link) e abre esse link no app; se o app não começar sozinho, ele aperta o play. Se a busca falhar, volta ao jeito antigo.

## v15: modelagem 3D caprichada

Escolha em ⚙ → Inteligência → Modelagem 3D: **Caprichada** (padrão) ou **Rápida**.

Caprichada, passo a passo:
1. **Imagem de referência:** o Pollinations desenha como o objeto deve ficar (grátis, sem chave; uma imagem a cada 45 s).
2. **Plano pela imagem:** o Groq (visão) olha a imagem e lista as partes e proporções.
3. **Montagem**, com:
   - **Fiscal:** o próprio AUREN mede o modelo, sem IA, e acha peças soltas no ar, peças escondidas dentro de outras, partes finas demais para imprimir e furos que não furam nada; a lista volta para o Groq corrigir.
   - **Furos e recortes:** qualquer peça com "furo" é subtraída das outras (janelas recortadas, furos de parafuso, encaixes). A malha continua fechada para o fatiador.
   - **Escultura:** formas que se fundem como massinha, para bichos, bonecos e objetos arredondados (roda no celular).
4. **Vistas:** o AUREN fotografa o próprio modelo (frente, trás, lados, cima, baixo e 3D, com as medidas).
5. **Revisão:** o Groq compara as vistas com a referência e corrige o que estiver diferente; se a correção piorar, fica o modelo anterior.

Rápida: só o modelo e o fiscal (uns 10 s). Ao alterar um modelo pronto, sempre é rápida.
Se o Pollinations falhar, tudo funciona sem a imagem de referência.

Também na v15: música pelo link exato (Spotify, YouTube Music...) e o "Tocar sozinho" com acesso a notificações (pausar o Play Protect para instalar).

Arquivos alterados na v15: `app/src/main/assets/www/index.html`, `app/build.gradle`, `app/src/main/java/com/auren/app/MainActivity.java`, `.github/workflows/build-apk.yml`, `LEIA-ME.md`, `PLANO-V15.md`.

## v16: hologramas, modelos de fora e Imprimir

**Hologramas das funções.** Enquanto uma função roda, o átomo some e aparece um holograma animado dela
(cubo para 3D, telefone para ligação, disco para música, controle para a TV, pincel, tela de código, lupa, nuvem,
relógio, celular com apps, câmera, Bluetooth, Wi-Fi, lanterna, avião, volume, brilho, impressora de PDF, QR code,
mapa e gráfico). Embaixo aparece o que ele está fazendo, grande e centralizado (ex.: "LIGANDO PARA MARIA",
"MODELANDO EM 3D"), e o texto muda a cada etapa. Funções rápidas ficam pelo menos 1,5 s na tela.
O átomo continua na espera, ouvindo, na conversa com a IA, falando e nas respostas instantâneas.

**Modelos 3D mais caprichados.**
- Biblioteca de exemplos (carro, avião, casa, robô, árvore, animais, móveis, castelo, foguete, barco, caneca):
  o Groq recebe um exemplo do mesmo tipo do pedido.
- Quinas arredondadas ("raio"), esculturas suavizadas e superfícies lisas no visualizador.
- Formas novas: perfil esticado (loft), tubo curvo e deformar (afinar, torcer, entortar). Até 120 peças.
- Pedidos "bem detalhado" ou "realista" ganham uma segunda etapa só de detalhes; a revisão pelas vistas faz até 2 rodadas.

**Abrir modelos de fora.** Botão + > Criar > **Abrir modelo 3D** (ou diga "abra um modelo 3D").
Abre STL, OBJ, GLB/glTF (sem compressão Draco), 3MF (inclusive do Bambu/Orca/Creality) e .zip com o modelo dentro.
Modelos muito pesados são simplificados. Depois é só pedir: "aumente para 12 cm de altura", "gire 90 graus",
"espelhe", "corte 2 mm de baixo", "divida ao meio", "faça um furo de 5 mm no meio", "coloque uma base com o nome Gustavo",
"coloque uma argola de chaveiro", "coloque um chapéu nele", "pinte de vermelho", "simplifique", "confira se está bom para imprimir".
Funciona também sem a chave do Groq (pedidos mais simples).

**Imprimir na K1 Max.** O AUREN não fatia: o botão **Imprimir** do visualizador (ou "imprima o modelo") abre o
compartilhar do Android com o .3mf; escolha **Creality Cloud** (ou Creality Print) para fatiar e mandar para a impressora.
O visualizador mostra uma estimativa de filamento (PLA, paredes + 15% de preenchimento; é aproximada).

Arquivos alterados na v16: `app/src/main/assets/www/index.html`, `app/build.gradle`, `app/src/main/java/com/auren/app/MainActivity.java`, `.github/workflows/build-apk.yml`, `LEIA-ME.md`, `PLANO-V16.md`.

## v17: correções (foto, localização, Spotify) e PDF completo

**Analisar foto (câmera e galeria).** O Groq desligou o modelo de visão que o AUREN usava (llama-4-scout) em 17/07/2026,
e o app mostrava a mensagem genérica "verifique a internet". Agora usa os modelos de visão atuais (qwen3.8-27b e, se a conta
tiver, muse-spark-open), troca sozinho se um sair do ar e, se der erro, diz o motivo real (chave, limite, conexão...).
Os modelos de conversa desligados (llama-3.3-70b e llama-3.1-8b, em 16/08/2026) foram trocados pelo gpt-oss-120b.
Toque em ⚙ → Inteligência → **Testar** para atualizar a lista de modelos.

**Localização.** Agora vem direto do Android (antes vinha do navegador interno, que falhava). Pede "Localização"
(precisa ou aproximada) na primeira vez. Novos comandos: "onde eu estou?", "em que cidade eu estou?", "qual é o meu endereço",
"qual o CEP daqui", "mostre onde estou no mapa", "farmácia perto de mim". O clima usa a posição atual.

**Spotify tocando sozinho.** O link da faixa abria o Spotify sem tocar. Agora o AUREN manda o Spotify tocar aquela faixa
pela sessão de mídia (precisa do "Tocar sozinho" liberado em ⚙ → Música e celular).

**PDF completo.** A IA escreve o documento e decide a disposição: capa, sumário com links, títulos e subtítulos, parágrafos
com negrito e itálico, listas, passo a passo, tabelas, quadros de dica/atenção, citações, números em destaque, gráficos
(barras, linhas, pizza), blocos de código e fotos (inteira, metade ou em grade, com legenda).
- "Crie um PDF bem explicado sobre o Sistema Solar com 4 fotos": fotos reais da internet (Wikimedia Commons, com crédito).
- "Faça um PDF da minha viagem com as fotos da minha galeria": você escolhe as fotos; a IA olha cada uma e decide onde
  e como colocar (todas entram).
- "Monte um PDF com 2 fotos que eu vou tirar": abre a câmera.
- "... com 3 ilustrações": imagens geradas por IA.
- Especifique o que quiser: número de páginas, seções, tabelas, público, tom.
- Depois: "adicione uma tabela no PDF", "coloque mais fotos da galeria no PDF", "troque a cor da capa".
Sem a chave do Groq, o PDF sai com o texto da Wikipédia e as fotos em grade.

Arquivos novos: `app/src/main/java/com/auren/app/LocationTools.java`.
Arquivos alterados: `app/src/main/assets/www/index.html`, `app/src/main/java/com/auren/app/MainActivity.java`,
`app/src/main/java/com/auren/app/DeviceTools.java`, `app/src/main/java/com/auren/app/PhoneTools.java`,
`app/src/main/AndroidManifest.xml`, `app/build.gradle`, `.github/workflows/build-apk.yml`, `LEIA-ME.md`.

## v18: realidade aumentada completa (nível 3)

Diga "mostre o modelo na minha mesa" (ou toque em **📱 Ver na mesa** no visualizador 3D, ou + › Criar › **Realidade aumentada**).

**Com o ARCore do Google** (app "Google Play Services para AR"; o AUREN pede para instalar na primeira vez):
- Aponte para a mesa ou o chão e mova o celular devagar: as superfícies reconhecidas aparecem em azul.
- Toque para colocar o modelo: ele fica **preso no lugar, em tamanho real**, com sombra; dá para andar em volta.
- Arraste para mover, pinça para mudar o tamanho, gire com dois dedos; **↺ Real** volta ao tamanho real.
- **📏 Medir**: toque em dois pontos para medir (cm/m).
- **❓ O que é?** e **🎤 Perguntar**: o AUREN olha a tela (câmera + modelo) e responde falando. Pedidos de alteração
  ("aumente para 12 cm", "pinte de vermelho") alteram o modelo e o AR atualiza na hora.
- Sem modelo 3D, a tela de AR serve para perguntar sobre o que a câmera vê e para medir.

**Sem o ARCore** (celular fora da lista do Google): o AUREN abre o **AR simples**: a câmera com o modelo por cima, que
acompanha o giro do celular (mas não fica preso na mesa ao andar), e as mesmas perguntas.

O app agora pede a permissão da **câmera** (para o AR e também antes de tirar foto).

Arquivos novos: `app/src/main/java/com/auren/app/ArActivity.java`.
Arquivos alterados: `app/src/main/assets/www/index.html`, `app/src/main/java/com/auren/app/MainActivity.java`,
`app/src/main/java/com/auren/app/WakeService.java`, `app/src/main/AndroidManifest.xml`, `app/build.gradle`
(biblioteca `com.google.ar:core:1.50.0`), `.github/workflows/build-apk.yml`, `LEIA-ME.md`.

## v19: interface HUD Jarvis em realidade aumentada, tudo por voz, gestos e casa inteligente

**A tela inicial agora é a câmera com o HUD por cima** (cantos, mira, hora, local, clima, bateria e estado).
O único botão é o ⚙ de configurações; o resto é por voz. Diga **“AUREN”** e peça. Depois de cada resposta ele
continua ouvindo por alguns segundos (**conversa contínua**), então dá para emendar comandos sem repetir “AUREN”.
Na primeira abertura o Android pede a **câmera**: toque em Permitir. Para voltar à interface antiga:
⚙ › Interface e gestos › desligue “Interface HUD em realidade aumentada” (ou diga “volte para a interface antiga”).

**Imagens (corrigido):** as imagens geradas agora abrem dentro do AUREN. Por voz: “mais zoom”, “afaste”,
“mova para a direita”, “gire”, “espelhe”, “recorte quadrado” / “para papel de parede” / “o que estou vendo”,
“preto e branco”, “sépia”, “vintage”, “mais brilho”, “mais contraste”, “mais quente”, “desfoque”, “nitidez”,
“moldura”, “escreva Feliz aniversário na imagem”, “desfazer”, “volte ao original”, “transforme em estilo anime”,
“refaça”, “o que tem nessa imagem?”, “salve na galeria”, “compartilhe”, “coloque como papel de parede”,
“apague esta imagem”, “próxima”, “anterior”, “fechar”. “Mostre minhas imagens” abre a grade (“abrir a 3”).
Também dá para usar os dedos: pinça, arrastar e dois toques.

**Voz avançada:** o reconhecimento usa até 5 possibilidades do que você falou e escolhe a que é um comando;
vários comandos de uma vez (“abra a última imagem e depois compartilhe”); opção **Whisper (Groq)** em ⚙ › Voz avançada
para entender melhor frases longas e ambiente com barulho (usa a chave do Groq).
**Voz expressiva:** ritmo e tom mudam por frase (perguntas, alertas, boas notícias, momentos delicados, noite).
**Empatia:** o AUREN percebe tristeza, irritação, ansiedade, cansaço e alegria e ajusta a resposta e a voz.
Em frases de risco ele indica o CVV (188).

**Gestos da mão** (câmera; na primeira vez precisa de internet para baixar o reconhecedor):
✋ parar · ☝ falar · 👍 confirmar / volume + · 👎 cancelar / volume − · ✊ fechar · ✌ “o que é isso?” ·
🤟 play/pausa · mão aberta deslizando: próxima/anterior · pinça e mover: zoom na imagem / girar o modelo 3D.

**“O que você está vendo?”** descreve o que a câmera do HUD mostra (precisa da chave do Groq).

**Casa inteligente** (para quando tiver aparelhos): ⚙ › Casa inteligente. Home Assistant (endereço + token) ou
aparelhos direto na rede: Shelly, Tasmota, WLED, ou um link de liga/desliga. Depois: “acenda a luz da sala”,
“luz do quarto em 30%”, “luz azul”, “ar do quarto em 22 graus”, “ative a cena cinema”, “o que está ligado?”,
“desligue tudo”.

Janelas sem botões no modo HUD: arquivos (“abrir o 2”, “compartilhar o 1”), visualizador 3D (“gire”, “aproxime”,
“imprimir”, “ver na mesa”), código (“executar”, “copiar”), histórico (“dia anterior”), AR simples (“tamanho real”,
“o que é isso?”). “Fechar”, “rolar para baixo” e “configurações” valem em qualquer tela.

Arquivos novos: `app/src/main/java/com/auren/app/Whisper.java`, `app/src/main/res/xml/network_security_config.xml`.
Arquivos alterados: `app/src/main/assets/www/index.html`, `app/src/main/java/com/auren/app/MainActivity.java`,
`app/src/main/java/com/auren/app/NativeTts.java`, `app/src/main/AndroidManifest.xml`, `app/build.gradle`,
`.github/workflows/build-apk.yml`, `LEIA-ME.md`.

## v19.1
- Modelo 3D agora vai direto para a realidade aumentada (câmera). Para a tela do modelo, diga "ver em 3D"; para voltar, "realidade aumentada".
- "Coloque na RA", "no RA", "na realidade aumentada" passam a ser entendidos.

## v19.2
- Menos bateria no HUD: a onda e as partículas escondidas atrás da câmera não são mais desenhadas, o átomo desenha menos quando está parado e o relógio do HUD para com a tela apagada (cerca de 84% menos desenhos por segundo).
- Removidos trechos de código sem uso.

## v20
- **Modelo 3D na própria interface:** o modelo aparece sobre a câmera do HUD, sem abrir outra tela. Os gestos da mão continuam funcionando.
- **Preso na mesa sem ARCore:** o AUREN acompanha a textura da mesa pela câmera, junto com o giroscópio. Comandos: "deixe fixo" (fica no lugar mesmo se a câmera perder a mesa), "solte", "fixe na tela", "traga o modelo para cá", "tamanho real".
- **Modo de edição** ("AUREN, editar"):
  - Toque numa parte (ou aponte ☝ e segure) e ela fica vermelha.
  - Diga "remova", "pinte de azul", "aumente/diminua essa parte", "mova essa parte para cima 5 mm", "duplique" ou "salve só essa parte". Também dá para arrastar a parte até a 🗑 com o dedo ou com a pinça 🤏.
  - Desfazer e refazer: por voz ou 👎. ✊ desmarca.
  - Também funcionam as edições do modelo inteiro: aumentar, girar, base com nome, argola, furo, dividir, cortar a base, conferir.
- **"Envie para o Creality Cloud":** salva em STL e manda direto para o app Creality Cloud.
- **Chamar o AUREN não fecha mais o que está na tela:** só "feche o modelo" tira o modelo. O "voltar" do Android só minimiza o app.
- **Lanterna corrigida:** a câmera do HUD segurava o flash. Agora ela liga pela própria câmera.
- **Perguntas em segundo plano:** em outro app, diga "AUREN" e pergunte. Ele responde por voz e num cartão no alto da tela, sem sair do app. Pedidos como "gere…" abrem o AUREN. Precisa da permissão "Aparecer sobre outros apps"; dá para desligar em ⚙ › Interface e gestos.

## v21
- **Impressora K1 Max na rede:** diga "procure a impressora".
  - O AUREN acha a K1 no Wi-Fi sozinho. Ele usa o mesmo canal do painel da própria impressora (porta 9999) e não precisa de root.
  - Comandos: "como está a impressão?", "mostre a câmera da impressora", "pause", "continue", "cancele" (pede confirmação), "luz da impressora".
  - Ele avisa quando a impressão termina ou dá erro, mesmo com o AUREN em segundo plano, por voz e por notificação.
- **Biblioteca de modelos:** "procure um suporte de celular no Thingiverse / MakerWorld / Creality Cloud".
  - **Thingiverse com a chave grátis** (⚙ › Impressão 3D): o AUREN busca, baixa e abre sozinho o primeiro resultado já no modo de edição. "Mostre outras opções" e "abra o 2" mostram e abrem os outros.
  - **MakerWorld, Creality Cloud ou Thingiverse sem chave:** abre a busca no navegador do AUREN. Você toca em baixar e o modelo vem direto para a interface no modo de edição. O login nesses sites fica guardado só no celular.
- **Memória de longo prazo** (fica só no celular):
  - Cada modelo vira um projeto, com todas as edições.
  - "Abra a peça que fizemos ontem", "retome o projeto do suporte", "quais projetos fizemos esta semana?".
  - "Lembre que eu prefiro PLA preto", "o que você lembra sobre mim?", "esqueça que…". Preferências ditas na conversa ficam guardadas sozinhas.
- **Mensagens:** "o que chegou no WhatsApp?", "leia as mensagens do João". Também funciona com Telegram, SMS e outros.
  - Precisa do "acesso a notificações". As mensagens ficam guardadas só por 2 dias.
  - Para o resumo, usa a IA (Groq). Sem ela, lê a lista.
- **WebGPU:** é o desenho principal do modelo 3D. Se o Android do celular não tiver WebGPU, ele usa o WebGL sozinho. Se a GPU reiniciar, ele recria o desenho.
- **Calibração e diagnóstico:** na primeira vez que a v21 abre, calibra os 13 sistemas (permissões, microfone, voz, câmera, sensores, rastreamento, GPU, gestos, internet e IA, impressora, Creality Cloud, segundo plano e memória) e fala o resultado. Depois: "AUREN, diagnóstico" ou "calibrar de novo".
- **Modo óculos:** "modo óculos" deita a tela e divide em duas, para óculos de encaixar o celular. Cada olho vê a câmera, o modelo 3D e o HUD em texto. Para voltar: "sair do modo óculos".

## v28
Câmera e sensores por voz, foto e vídeo automáticos, memória do ambiente, cidade 3D com mais casas, modo de combate com visão nativa e modo análise, sua fala interrompendo o AUREN e configurações só por voz. A IA continua sendo só o Groq.
- **Configurações por voz (o botão ⚙ saiu):** “abrir configurações do AUREN” (ou “suas configurações”). Seções direto: “configurações de inteligência”, “de ativação”, “da casa inteligente”, “do combate”… Frase ambígua (“abrir configurações”, “configurações de voz”) → ele pergunta “Do AUREN ou do celular?” e ouve sozinho. “Configurações do celular”, Wi-Fi, Bluetooth, bateria… vão para o Android. Reserva sem voz: segure o relógio (ou o nome AUREN) por 2 segundos. As mensagens que diziam “em ⚙ → …” agora dizem “nas configurações do AUREN → …”.
- **Catálogo de funções (`js/base28.js`):** montado na 1ª abertura e depois de cada atualização, guardado no celular (não vai para o Groq). “Você consegue ver minha câmera?” → ele responde o comando certo, sem gastar o Groq. Só diz “não tenho essa função” quando o pedido não está no catálogo. Se o Groq negar algo que está no catálogo, o AUREN corrige na hora.
- **Câmera sob demanda:** só com o app aberto, liga, faz o pedido e desliga. “O que você está vendo?” funciona mesmo com a câmera do HUD desligada. O motivo real aparece quando falha (permissão, câmera ocupada, sem chave).
- **Foto automática:** “tire uma foto e me diga o que é” / “leia o texto dessa foto” → “Foto em 3, 2, 1”, bipe, captura e análise. A foto é descartada (só fica salva se você disser “salve a foto”).
- **Vídeo de 10 s:** “grave um vídeo de 10 segundos e me diga o que aconteceu” (5 a 15 s; “sem som” desliga o áudio). Aviso e bipe antes, indicador vermelho durante. 5 quadros vão ao Groq de visão; se houve fala, o Whisper do Groq transcreve e ele diz “Disseram: …”. Tudo é apagado depois (só salva com “salve o vídeo”). A escuta “AUREN” pausa durante a gravação.
- **Sensores (`Sensors28.java`):** “como estão os sensores”, “para onde estou apontando” (bússola), “o celular está nivelado?”, “quanta luz tem aqui”, “quantos passos hoje” (pede a permissão “atividade física” só nessa hora), “estou parado?”, “proximidade”, “pressão/altitude” (se o celular tiver barômetro), “temperatura do celular”. Lê só na hora do pedido.
- **Pessoas:** “quantas pessoas tem aqui?” → “Uma pessoa, senhor.” “Avise quando entrar alguém” / “pare de avisar” (só com o app aberto, até 30 min).
- **Memória do ambiente (`js/world28.js`):** com a câmera ligada, lembra em que lugar e quando viu cada objeto (sem imagens, sem pessoas, sem animais). “Aqui é a sala”, “onde deixei a garrafa?”, “o que tem na sala?”, “o que mudou desde ontem?”, “esqueça o que viu na sala” (pede confirmação), “mostre a memória do ambiente”. Com o ARCore e o mapa salvo com marcador, guarda a posição e diz a direção. O detector conhece 80 tipos de objetos comuns (chaves e carteira não).
- **Cidade 3D:** a busca no OpenStreetMap confere se a resposta veio incompleta (o servidor avisa “runtime error” mas responde “ok”); se vier, refaz em duas buscas menores (prédios e o resto) e não guarda o resultado pela metade. Agora entram também prédios cadastrados como relação e casas marcadas só por um ponto de endereço. **Overture Maps** (`js/ov28.js`, experimental): prédios extras de satélite (Microsoft + Google Open Buildings) lidos por faixa de bytes do arquivo PMTiles, pelo lado nativo (`Net28.java`, só endereços do Overture). Se falhar, segue só com o OpenStreetMap. O painel mostra quantos vieram de cada fonte e o motivo quando não há prédios.
- **Modo de combate (`js/combat28.js`, `NativeVision.java`):**
  - **Visão nativa:** Camera2 a até 60 quadros/s (exposição curta quando dá) e MediaPipe nativo (pontos do corpo e objetos) com a placa gráfica, tempo de cada quadro pela própria câmera, proteção de calor pelo estado térmico do Android. Se falhar, volta sozinho para a câmera normal e avisa. Com o ARCore, o ARCore continua sendo a câmera. Modelos dentro do APK (ou baixados na 1ª vez). Diga “desligar visão nativa” para voltar ao modo antigo.
  - **Só pessoa confirmada vira lutador:** o detector precisa ver “pessoa” no mesmo lugar, o esqueleto precisa ter proporções de gente e não pode ser figura parada (pôster, tela). Acaba o “objeto armando um direto”.
  - **Parado × em movimento e “objeto vindo”:** cada coisa vista vira entidade (viva ou objeto; parado, movendo, aproximando, afastando, com o movimento do celular descontado). Objeto (não pessoa) crescendo rápido no meio da imagem → “Objeto vindo!” e vibração. Funciona de verdade com a visão nativa (~10 detecções/s). Não é um sistema de segurança.
  - **Sem falas de golpes e guarda** por padrão (as dicas ficam na tela; “ligar dicas por voz” volta). Continuam falados: sino, tempo do round, resumo (“resumo só na tela” desliga) e quem entra: “Uma pessoa. Ela aparenta estatura alta e porte médio.” (só categorias, sempre “aparenta”; sem peso, sexo ou rosto).
  - **Modo análise ligado ao entrar:** contorno brilhante, linha de alcance, etiquetas curtas (distância, guarda, base) e previsão do próximo golpe (linha tracejada que some em ~0,5 s). Pontos do corpo e das mãos invisíveis (“mostrar os pontos” mostra). Os gestos não ligam sozinhos no combate.
- **Sua fala interrompe o AUREN (`Barge.java`):** enquanto ele fala, o microfone compara o seu nível com o nível da voz que está tocando (com cancelamento de eco quando o Android oferece). Ao detectar você falando por ~0,3 s, ele corta a fala, cancela o resto da resposta do Groq e já ouve o novo pedido. No combate só corta com voz bem forte ou com “AUREN”. Configurações do AUREN › AUREN v28: Desligado / Normal / Sensível. Com fone de ouvido funciona melhor.
- **Átomo:** some desde o primeiro instante no modo de combate e no modo óculos.
- **Testes automáticos:** `tests/ci_web.py` ganhou os comandos da v28 (com câmera, sensores, Overpass, Overture e visão nativa simulados: `tests/web/pose28.js`, `nvmock.js`, `ov_fixture.py`). A build baixa os modelos da visão nativa e, se a build com o MediaPipe falhar, gera o APK sem ele (aviso no Summary).
- Arquivos novos: `js/base28.js`, `js/world28.js`, `js/combat28.js`, `js/ov28.js`, `NativeVision.java`, `Sensors28.java`, `Barge.java`, `Net28.java`, `tests/web/pose28.js`, `tests/web/nvmock.js`, `tests/web/ov_fixture.py`, `docs/v28/PENDENCIAS.md`.

## v27
AUREN 3D Knowledge Network, Fusion Engine, motor orgânico com escultor por voz, orquestrador de motores, desempenho e backup. A IA continua sendo só o Groq; sem nuvem própria e sem PC para gerar 3D. As especificações pedidas estão em `docs/v27/`.
- **Orquestrador (`js/base27.js`):** cada pedido 3D vai para o motor certo e a resposta diz qual foi: CAD exato (peças mecânicas com medidas), Blueprint (projetos grandes), gerador do Groq, **motor orgânico** (animais, criaturas, esculturas, plantas…) ou **geração híbrida** (produto com várias peças: “caixa mecânica com dobradiças, travas e encaixes”). “Qual motor você usou?”. “Use o gerador antigo” força o caminho de antes.
- **Motor orgânico (`js/org27.js`, `js/core27.js`, `js/sdf27.wasm`):** o Groq descreve a escultura como partes simples que se fundem suavemente (SDF, JSON de formato fixo conferido). A malha sai **fechada** por *marching tetrahedra* (variante do marching cubes sem buracos), calculada **só perto da superfície** e em **WebAssembly** (≈5× mais rápido que JavaScript; o código-fonte em C está em `tools/wasm/sdf27.c`). Depois: suavização Taubin, remalha (tira triângulos finos sem abrir buracos) e subdivisão Loop.
  - **Escultor por voz:** “engrosse a cauda”, “afine o pescoço”, “alongue as orelhas”, “encurte”, “afunde a barriga”, “adicione um calombo na cabeça”, “mova a cauda para cima”, “gire a cabeça 20 graus”, “remova os chifres”, “adicione escamas/textura”, “mais liso”, “suavize”, “quais são as partes”, “adicione chifres” (o Groq edita), “desfazer”, “refazer”, “finalizar a escultura” (alta qualidade + 3MF).
  - Limite: sai estilizado (miniatura, decoração), não com detalhe de artista.
- **3D Knowledge Network (`js/kn27.js`):** “pesquise modelos 3D de …” procura ao mesmo tempo em **Thingiverse** (sua chave), **Sketchfab** (pesquisa sem chave; baixar com o seu API token), **Smithsonian 3D** (API aberta, Open Access/CC0), **NASA 3D Resources** (repositório oficial no GitHub) e **MyMiniFactory** (sua chave; baixar exige o seu login no site, então eu abro a página). **Printables, NIH 3D, MakerWorld e Creality Cloud** não têm API pública: “abra o Printables” abre a busca. Nada de contornar login ou bloqueio.
  - Tela com miniatura, nome, autor, fonte, licença, formato e botões Importar / Analisar / Adaptar / Licença. Voz: “importe o 2”, “analise o 1”, “licença do 3”, “adapte o 2”, “abra a página do 1”, “favorite o 2”, “parecidos com o 1”, “histórico de modelos”, “limpar o cache de modelos”, “fechar a biblioteca”.
  - **Descoberta:** pedidos com várias peças viram componentes e consultas em inglês (Groq, JSON de formato fixo; sem o Groq, por palavras).
  - **Licenças (5 classes):** comercial permitido · com atribuição · só não comercial · com restrições específicas · desconhecida. “Grátis” não vira “comercial”; desconhecida nunca é tratada como liberada; “sem derivações” bloqueia modificar. Origem, autor, link e licença ficam presos ao modelo e ao projeto.
  - **Cache inteligente:** buscas por 7 dias; metadados, licença, medidas, forma e histórico só dos modelos **usados**; arquivos só dos usados (até 5 MB cada, 40 MB no total; os mais antigos saem sozinhos). Busca por sentido nos modelos já usados (funciona sem internet).
  - Arquivos de fora são tratados como não confiáveis: só https, até 60 MB, formato conferido, nada é executado.
- **Importador:** além de STL, OBJ, 3MF, GLB e glTF, agora **PLY** (texto ou binário; nuvem de pontos é avisada). STEP só é exportado (o motor CAD do celular não lê STEP).
- **Analisador e reparo:** “analise o modelo” (triângulos, peças soltas, medidas, volume, normais, faces repetidas, buracos, arestas não-manifold, cruzamentos, paredes finas, balanços, apoio na mesa, K1 Max e nota FDM). “Repare a malha” (solda, tira faces ruins e repetidas, desvira, tapa buracos).
- **Editor de malha por voz (novos):** “deixe com 80 mm de altura” (medida exata), “aumente a espessura em 1 mm”, “faça uma cavidade de 20 por 20 por 10 mm em cima”, “suavize o modelo”, “subdivida”, “separe as peças”. Em STL não existe histórico de CAD: são edições de malha, e eu aviso.
- **Fusion Engine (`js/fusion27.js`):** montagem com várias peças (“nova montagem chamada …”, “adicione à montagem”, “lista de peças”). “Coloque a peça 2 em cima da peça 1” (ao lado, na frente, atrás, embaixo), “gire a peça 2 90 graus”, “aumente a peça 2 20%”, “mova a peça 2 10 mm para a direita”, “una / subtraia / interseção” (Manifold), “funda tudo”, “verifique interferências” (folga FDM de 0,3 mm; “folga de 0,2 mm”), “corrija as interferências”, “crie um adaptador entre a peça 1 e a peça 2”, “encaixe macho e fêmea entre …”, “reforço entre …”. Cada operação é validada e vai para o histórico (“histórico de modificações”).
  - **Exportar:** “exporte em OBJ / GLB / STL / 3MF”, “exporte as peças separadas”, sempre com `…_creditos.txt` (autores, links e a licença do conjunto, que é a mais restritiva).
- **Geração híbrida (Multi-Source):** interpreta o pedido, divide em componentes com medidas e posições (Groq), pesquisa nas bibliotecas quando você pede (“use modelos da internet”), importa só o que a licença permite modificar, cria o resto (CAD exato ou motor de formas), ajusta as medidas, monta, afasta colisões, confere folgas, valida cada peça e entrega o 3MF do conjunto com os créditos.
- **Print Optimizer:** “otimize para impressão”: limites da K1 Max, volume e gramas de PLA, balanços e suporte, espessura, encaixes da montagem e depois o “prepare para imprimir” de sempre (deitar e dividir), tudo registrado.
- **Desempenho:** worker de cálculo (`js/work27.js`) para a cidade 3D (OpenStreetMap e triangulação saíram da tela: `js/mapgeo27.js`), o `.ply` do mapa, o motor orgânico, a análise e o reparo. Os módulos da v27 só carregam quando você pede. Modelos acima do limite de triângulos são simplificados com aviso.
- **Economia de sensores:** o sensor de movimento pausa depois de 1 minuto sem nada que use (modelo no HUD, óculos, painéis espaciais, combate) e **religa sozinho** quando uma função pede; a câmera usada só pelos gestos pausa depois de 3 minutos sem mão e volta ao tocar na tela ou falar. O microfone da palavra “AUREN” nunca pausa. Chave em ⚙ › “Economia de sensores”; “desligue a economia de sensores”.
- **Backup:** “faça um backup” e semanal ao abrir o app (sem segundo plano), em `Downloads/AUREN/AUREN-backup-….json`, guardando os 6 mais novos. **Sem chaves de API.** “Restaure o backup” pede confirmação; depois de reinstalar, escolha o arquivo.
- **Groq com JSON de formato fixo** (`groqJSON`): confere o formato e pede de novo uma vez se vier errado (descoberta, escultura, montagem).
- **Já existia (conferido):** a voz em fluxo (o AUREN começa a falar enquanto o Groq responde) e o controle da K1 Max pela rede (andamento, temperatura, pausar, continuar, cancelar, luz e câmera pelo protocolo da própria Creality, sem Moonraker). Enviar o arquivo direto para a impressora não foi feito: a K1 precisa de G-code fatiado, e o AUREN continua mandando o 3MF para o Creality Print/Cloud.
- **Chaves novas em ⚙:** Sketchfab (API token) e MyMiniFactory (API key). Ficam só no celular, como a do Groq.
- **Testes automáticos na build:** `tests/ci_core.mjs` (sem tela: motor orgânico, malhas, PLY/GLB/OBJ, licenças, mapa e as booleanas com o Manifold de verdade) e `tests/ci_web.py` (tela simulada: comandos das versões 24 a 27). O APK sai mesmo se um teste falhar; o resultado aparece no **Summary** da build.

## v26
Holograma translúcido, mapa holográfico (ambiente e cidade 3D), escuta depois do “Posso ativar?” e limpeza das funções repetidas. A IA continua sendo só o Groq; o modelo 3D de sempre não mudou.
- **Holograma (`js/hg26.js`):** “gere um holograma de …” usa o mesmo gerador dos modelos 3D e mostra numa tela preta própria: corpo translúcido, luz nas bordas e onde as camadas se sobrepõem, malha fina, varredura subindo, partículas, anéis na base e brilho suave (bloom). Peças de cor viva (ciano, branco) brilham como núcleo. “Mostre o último modelo como holograma”, “gire 90 graus”, “aproxime”, “vista de cima”, “deixe o holograma azul” (verde, azul, ciano, roxo, dourado), “fechar o holograma”. Dedo: gira; dois dedos: aproxima; mãos (câmera do HUD): pinça e arraste gira, pinça com as duas mãos aproxima, punho fechado 1 s fecha.
- **Mapa do ambiente em holograma (`js/map26.js`):** “mostrar o mapa” (ao vivo enquanto mapeia, ou o último salvo; “mostrar o mapa salvo”). Pontos azuis, chão, paredes e mesas do ARCore translúcidos com contorno, móveis detectados como caixas de luz, o caminho em neon com nós vermelhos, a sua posição e as medidas do cômodo. Depois de “salvar o mapa” ele abre sozinho.
  - **Arquivo `.ply` corrigido:** agora sai como **malha colorida** (cada ponto vira um cubinho de 3,6 cm, mais paredes e chão), que qualquer visualizador 3D abre. Antes era só nuvem de pontos e alguns apps ligavam os pontos em triângulos (os “espinhos verdes”).
  - O ARCore agora manda o contorno real de cada superfície (`Slam.java`), e o mapa salvo guarda também o caminho e a posição do marcador.
- **Cidade 3D:** “mostre a cidade em 3D” (raio de 500 m; “raio de 1 km”, até 1,5 km). Prédios translúcidos com contorno luminoso e janelas, ruas em neon azul (as principais com luz correndo), rios e lagos, parques com árvores, pontos de interesse flutuando sobre os prédios (hospital, parque, shopping, mercado, escola, farmácia, posto, banco, polícia…), você no centro, plataforma flutuante, painéis translúcidos (resumo, clima e hora, menu), bússola. “Rota até o hospital” (ou o nome do lugar; “a pé” também), “iniciar navegação” (Google Maps), “pontos de interesse”.
  - Dados reais do **OpenStreetMap** (Overpass, sem chave) e rotas do **OSRM**, servidores públicos: só a sua posição vai para eles, para buscar o mapa. A cidade fica guardada no celular e abre sem internet depois. Não há trânsito em tempo real (não existe fonte gratuita); o tempo da rota é sem trânsito e isso é dito.
- **Confirmação por voz:** depois de perguntar “Posso ativar?”, o AUREN **espera terminar de falar, dá um bipe e abre o microfone sozinho**; se você não responder, tenta mais uma vez. Antes ele desistia se ainda estivesse falando. Aceita também “eu confirmo”, “sim, pode ativar”, “pode ligar” e erros comuns do reconhecimento (“com firmo”).
- **Limpeza:**
  - **Tarefas:** um lugar só (SQLite). As da lista antiga são trazidas uma vez; “nova tarefa …”, “o que tenho para fazer?”, “adicione … na lista de tarefas”, “risque … da lista de tarefas” e o organizador de arquivos usam a mesma lista.
  - **Memória:** uma habilidade só; “o que você sabe sobre mim?” agora conta também as lembranças (antes só os fatos).
  - **Wi-Fi, Bluetooth, dados, modo avião, localização e NFC:** sempre pelo System Core (pergunta, faz e confere); sem a Acessibilidade ele abre o painel do Android e avisa.
  - **Mostrar o modelo:** `ver3d`, `h3mostrar`, `ar3d-tela` e `arcompleto` viraram uma entrada (`mostrar3d`). **Imprimir:** `imprimir3d`, `ar3d-imprimir` e `creality` viraram uma (`imprimir`). As frases continuam as mesmas.
  - Removido `kvDel` (sem uso). `memPack` **fica**: na v25 eu disse que não era usado, mas ele é chamado ao guardar projetos (`...memPack(m)`).
  - “Adicione calibrar a mesa na lista de tarefas” não dispara mais o diagnóstico.

## v25
AUREN 3D Engine, AUREN Vision, Spatial, SLAM, Autonomy, inteligência preditiva, agentes especialistas e controle do celular por voz (Voice Authorization). A IA continua sendo só o Groq; sem IA local. Código Android continua todo em Java.
- **Motor 3D novo (sem travar a tela):** a montagem roda num *worker* (`js/geo-worker.js`). A geometria saiu do `index.html` para `js/geo3d.js`.
  - **Manifold** (WebAssembly, Apache-2.0): funde as peças numa malha fechada e faz furos de verdade. **OCCT** (occt-wasm, LGPL-2.1): “arredonde as quinas com 2 mm”, “chanfre 1 mm”, “exportar STEP”.
  - Os dois são baixados pela build do GitHub e **testados com o código real do worker antes de entrar no APK** (resultado no resumo da build e em `www/lib/engines.json`). Se um falhar, o app usa o jeito antigo.
  - Sem limite fixo de 120 peças: o limite é o orçamento de triângulos do celular (3 milhões com 8 GB de RAM).
- **CAD Engine (peças mecânicas, também sem internet):** “engrenagem de 20 dentes módulo 2 com furo de 5”, “par de engrenagens de 20 e 40 dentes”, “cremalheira”, “parafuso M8 de 30 mm”, “porca M8”, “barra roscada M10”, “eixo de 8 por 100 com chaveta”, “polia”, “mola com 8 voltas”, “pistão de 40 mm”, “dobradiça” e “junta de pino” (impressas já montadas, com folga), “rabo de andorinha”, “encaixe por pressão”, “suporte de rolamento 608”, “caixa de 50 por 30 por 20 com paredes de 2”. Engrenagem com perfil evolvente; rosca métrica ISO.
- **Project Blueprint:** “crie um projeto de um guindaste de mesa”. O Groq faz só o plano (conjuntos); cada conjunto é modelado em lotes de 10 a 40 peças, o fiscal confere e o Groq corrige só as peças com problema. Conjuntos soltos no ar descem até apoiar. O progresso fica no SQLite: “pare o projeto”, “continue o projeto”, “status do projeto”, “liste os projetos”. Se o celular esquentar, ele espera entre conjuntos.
- **Assembly Manager:** “vista explodida”, “montar de novo”, “mostrar o movimento” (engrenagens giram acopladas), “gire a torre 30 graus”, “mova o braço 10 mm para cima”, “encoste o braço na torre”, “verifique interferências”, “quais são os corpos?”.
- **Fiscal 3D na malha real:** buracos na malha, paredes finas, peças repetidas, corpos que se atravessam ou ficam colados demais, medida diferente da pedida, maior que a mesa da K1 Max.
- **Print Engine:** “prepare para imprimir” (deita a peça na posição com menos suporte e divide modelos maiores que a mesa da K1 Max em várias partes), “exportar em STL”.
- **Visualizador (o mesmo, melhorado):** corpos com movimento próprio (explodir, articular) sem refazer o modelo e versão leve na tela para modelos gigantes (o arquivo continua completo).
- **Voice Authorization:** “ligue o Bluetooth” → “O Bluetooth está desligado. Posso ativar?” → “confirmo” → ele executa e **confere de verdade** (“Bluetooth ativado com sucesso”). Wi-Fi, dados móveis, modo avião, localização e NFC também. Se o Android exigir um toque que ele não consegue dar, ele avisa em vez de fingir.
  - Para fazer **sem tocar na tela**: diga “configurar controle do celular” e ligue a **Acessibilidade** do AUREN (no Xiaomi: Configurações › Acessibilidade › Apps baixados › AUREN — controle por voz; se estiver apagado: Configurações › Apps › AUREN › ⋮ › “Permitir configurações restritas”). Opcional: **Shizuku** (“configurar shizuku”) liga direto, sem abrir telas.
  - “abrir o System Core”: Conectividade, Tela, Energia, Permissões e Desempenho.
- **AUREN Vision:** aponte a câmera e diga “o que é isso e como funciona?”: identifica o equipamento (lê a etiqueta), marca os componentes na foto e explica. “Como conserto?”, “próximo passo”, “repetir o passo”, “terminar o reparo”, sempre com os alertas de segurança.
- **AUREN Spatial:** “modo espacial”: painéis (agora, sistema, tarefas, projetos, modelo 3D) presos no ambiente. Indicador = cursor; pinça = tocar; pinça no título = mover; pinça no conteúdo = rolar; mão aberta parada = fechar o painel; punho 1 s = sair.
- **AUREN SLAM:** “mapear o ambiente” (mini-mapa no canto), “salvar o mapa” (.ply), “onde estou no mapa?”, “imprimir o marcador” (imprima com 15 cm e cole na parede) e “carregar o mapa”: o mapa volta para o lugar quando o AUREN vê o marcador. Sem nuvem.
- **Fluxo óptico ampliado:** “o que está se movendo?” (objetos e direção) e deslizar a mão rápido continua funcionando mesmo quando o desfoque esconde os dedos.
- **AUREN Autonomy:** “organize meus arquivos” mostra o plano de pastas (projetos e tipos) e só move depois do “sim”; nunca apaga (repetidos viram tarefa). “Adicione a tarefa …”, “quais são minhas tarefas?”, “conclua a tarefa 2”. Com “Acesso a todos os arquivos” (System Core › Permissões): “organize a pasta download do celular”.
- **Inteligência preditiva:** sugere o que você costuma pedir naquele horário (3 dias ou mais nas últimas 3 semanas), bateria fraca e projeto parado, sempre com o motivo e só com o seu “sim”. “Por que você sugeriu isso?”, “não sugira mais isso”, “desligue as sugestões”, “apague meu histórico de uso”. Fica só no celular.
- **Agentes especialistas:** o agente de tarefas divide o pedido entre 3D, arquivos, celular, visão, PC, casa, impressora e memória; cada um confere o que precisa antes de agir.

## v24
Modo de combate, visão no próprio celular, gestos avançados, ARCore com profundidade, relógio, tradução offline, memória com busca por sentido (SQLite) e MCP no Gênesis PC. Continua sem nuvem; a IA continua sendo só o Groq.
- **Modo de combate** (treino combinado): "modo de combate", "começar o round", "pausar o round", "terminar o round", "replay", "como ele luta?", "sair do modo de combate". HUD próprio em tempo real (na tela e no óculos): esqueleto e rastros, golpes com velocidade, guarda esquerda/direita, base e peso, distância e alcance, estado (guarda, armando, golpe, recuperação), padrões e próximo golpe provável, olhar, olhos fechados e cansaço, coração (relógio), relógio do round e dicas por voz e vibração.
  - Tecnologias: MediaPipe Pose (33 pontos, 2 pessoas), Hands (21 pontos), Face (olhar e olhos), detector de objetos (obstáculos), segmentação (silhueta), sons YAMNet (impacto, gongo, respiração, opcional), fluxo óptico próprio, filtro One Euro, rastreador de pessoas, ARCore (distância real) e Groq (resumo entre rounds).
  - Perfis: completo, equilibrado e economia; baixa sozinho se o celular esquentar. "Câmera no tripé" acompanha os dois lutadores.
- **Fluxo óptico** (código próprio, sem OpenCV): Lucas–Kanade em pirâmide, velocidade fina dos golpes, início de golpe, fintas, impacto, aproximação (divergência), movimento da câmera descontado e mapa de movimento ("mostrar o mapa de movimento").
- **Detector de objetos offline:** "quais objetos você vê?", "onde está a garrafa?", "quantas pessoas tem aqui?", "mostre os objetos".
- **Gestos:** duas mãos, 45 gestos ("quais são os gestos?"): parados, movimento, modelo 3D (pinça, agarrar e mover, duas pinças), sequências e desenho no ar (🤙).
- **Fusão de sensores:** giroscópio + acelerômetro; holograma sem tremer; no óculos o HUD segue a cabeça suave ("HUD fixo no ambiente", "HUD seguindo a cabeça", "centralizar o HUD").
- **ARCore:** no "AR completo" agora há oclusão (o modelo some atrás de objetos reais), medida em qualquer ponto, ver a profundidade e resumo das superfícies. No modo de combate, ⚙ › Imagem › ARCore dá a distância real.
- **Relógio:** "conectar relógio" (padrão Bluetooth de frequência cardíaca; ligue "Transmitir frequência cardíaca" no relógio). Na interface normal só ❤ e bateria; no combate, tudo.
- **Tradução offline:** "traduza isso" (câmera), inglês, espanhol, chinês, híndi e árabe → português. "Baixar os idiomas" no Wi-Fi uma vez. Árabe na foto usa a visão do Groq para ler (o ML Kit não lê a escrita árabe).
- **Memória:** SQLite no celular com vetores (busca por sentido). Cópia no Gênesis PC.
- **Gênesis PC (antes Gênesis PC, v24):** QR para parear ("conectar ao PC por QR" ou 📷 Ler QR), memória com SQLite + sqlite-vec, e servidor MCP (Genesis-PC.exe --mcp, ou http://127.0.0.1:8765/mcp com a chave do painel). Ações sensíveis pedidas por outras IAs pedem o "sim" por voz no celular.

## v22
Organizado em módulos, como no diagrama: **Core**, **IA (só Groq)**, **Agente**, **Memória**, **Segurança**, **Voz**, **Visão**, **Interface holográfica**, **Automação** e **Dispositivos** (Android, PC e óculos). Sem nuvem: tudo fica no celular e na rede de casa.
- **Módulos:** os módulos novos são arquivos separados na pasta `app/src/main/assets/www/js/`. O código das versões anteriores continua no `index.html`. "Como estão os módulos?" fala o estado de cada um, e ⚙ › Módulos mostra a lista.
- **Segurança (só dois níveis):**
  - *Livre:* faz na hora.
  - *Pedir "sim" por voz:* o AUREN diz o que vai fazer e espera você falar "sim" ou "não". O joinha não vale como confirmação.
  - O que seria "bloqueado" também vira confirmação por voz.
  - Pedem "sim" por padrão: apagar coisas, cancelar a impressão, fechaduras/portão/alarme/"desligar tudo", desligar ou reiniciar o PC, digitar no PC e mexer na área de transferência dele.
  - Ajuste em ⚙ › Segurança, ou por voz: "peça confirmação para a casa". Para deixar uma ação livre por voz, ele pede "sim" antes.
  - Histórico: "o que você fez hoje?".
- **Agente (tarefas de vários passos):** "procure um suporte de celular no Thingiverse, aumente 20% e mande para o PC".
  - O Groq monta o plano só com comandos que o AUREN já sabe, e um painel mostra cada passo.
  - Passos que pedem "sim" pausam a tarefa até você responder. Se um passo falha, ele tenta outro caminho uma vez e, se não der, para e avisa.
  - "Parar a tarefa" interrompe. Sem a chave do Groq, executa os pedidos na ordem em que foram ditos.
- **Memória:** "mostre minha memória" abre o painel com lembranças, projetos 3D, fatos, notas e o **perfil**.
  - O perfil é um resumo do que ele aprendeu sobre você, escrito pelo Groq, e vai junto nas conversas.
  - Lembranças repetidas viram uma só, e as mais usadas sobem na lista.
  - Para apagar um item, toque em ✕ duas vezes. "Apague toda a sua memória" pede "sim".
- **Holograma:** o modelo 3D aparece em estilo holograma: contorno ciano nas bordas, varredura, faixa de luz, disco e anéis na base e etiqueta com nome e medidas. A peça selecionada fica vermelha. "Modo sólido" / "modo holograma" trocam o estilo.
- **Modo óculos otimizado (Cardboard):**
  - Correção das lentes, para a imagem ficar reta através delas.
  - Distância entre os olhos, altura e tamanho ajustáveis.
  - Câmera, modelo e HUD desenhados num passo só, com menos resolução no modelo e o texto redesenhado só quando muda.
  - "Alinhar o óculos" abre a grade de alinhamento. Depois: "olhos mais perto/longe", "lente mais forte/fraca", "imagem para cima/baixo", "maior/menor", "padrão", "pronto". Os mesmos ajustes estão em ⚙ › Holograma e óculos.
- **PC (rede de casa):** no computador, rode o **Gênesis PC**: `Genesis-PC.exe` (Windows, vem junto na aba Releases) ou `pc/genesis_pc.py` (Windows, Linux ou macOS, com Python 3).
  - No celular: "conectar ao PC" e o código de 6 números que aparece na janela dele.
  - Comandos: "abra o Creality Print no PC", "abra o YouTube no computador", "pesquise … no PC", "toque … no PC", "pause/próxima música do PC", "aumente o volume do PC", "como está o PC?", "o que tem na tela do PC?", "mande o modelo para o PC" (abre no fatiador de lá), "pegue o último arquivo do PC", "avise no PC que…", "bloqueie o PC", "digite … no PC" e "copie … para o PC" (pedem "sim"), "desligue/reinicie o PC" (pede "sim"; desliga em 1 minuto e dá para cancelar).
  - No PC, o painel http://localhost:8765 conversa com o AUREN pelo teclado e manda arquivos para o celular.
  - O Gênesis PC só aceita a rede de casa, só o celular pareado e só uma lista fechada de ações.
- **Diagnóstico por módulo:** na primeira vez que a v22 abre, calibra tudo de novo e fala por módulo. Ele agora inclui Segurança, Agente e PC.
