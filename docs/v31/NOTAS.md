# Gênesis v31 — notas

## O que mudou
- **HUD:** o G do Gênesis (desenhado no canvas, com as animações do átomo) substitui o átomo; sem as dicas no círculo
  ciano, sem “GESTOS ATIVOS”, sem o contorno da mão (os gestos continuam) — `js/v31.js`.
- **Só voz:** `.sub`/`.hlbl` escondidos; avisos falados quando o Gênesis está livre; imagem, código e arquivos ficam
  guardados até “mostre” (ou um toque).
- **RA dentro do HUD:** `ArLayer.java` (GLSurfaceView com ARCore) fica atrás do WebView transparente da `MainActivity`.
  A página solta a câmera dela (`__ar31want` → `camPause`) antes do ARCore ligar; quando fecha, devolve.
  Sem botões; o modelo vai sozinho para a mesa. As imagens da câmera do ARCore (JPEG ~8/s) alimentam os gestos.
  A `ArActivity` antiga continua só para a RA sem modelo do Gênesis.
- **Várias vistas:** `MultiView.kt` (vistas, alinhamento pela silhueta, cores pelas vistas, correção pelo cima/baixo),
  `CloudHunyuan.kt` (Hunyuan3D-2mv pela fila do Gradio), `FluxClient.generateRef` (FLUX.2 [klein] 4B com a frente como
  referência, multipart), `TextImage.planViews/front/otherViews`, `Engine.mvText/mvScene`, `Genesis.previewAsk`.
- **Celular por voz:** `SysCtl` ganhou Não perturbe, rotação, brilho automático, economia, tema escuro, ponto de acesso,
  sincronização e “qualquer bloco” das Configurações rápidas; `AurenAccess` abre a cortina, toca no bloco e fecha.
  Confirmação só no sensível (ligar modo avião, desligar Wi-Fi/dados/localização).
- **Configurações:** essencial à vista, o resto em “Mais opções”; avançado do motor 3D recolhido.
- **Limpeza automática** do cache (arquivos com mais de 3 dias).

## Limites conhecidos (honesto)
- Nada da v31 foi testado num celular de verdade: Cloudflare e Hunyuan **falsos/simulados** nos testes, motor e
  celular **simulados** na página, stubs no Java/Kotlin.
- **Hunyuan3D-2mv**: roda na GPU grátis (ZeroGPU) do Hugging Face, com cota. Sem token do Hugging Face a cota acaba
  rápido; aí o Gênesis usa o SF3D com a frente e avisa. O Space pode mudar a API (o app procura a função pelo nome e
  pelo formato e dá erro claro se não achar).
- O Hunyuan devolve **só a forma**: as cores vêm das vistas projetadas (sem textura em alta resolução como a do SF3D).
  Partes escondidas (dentro de alças, embaixo de abas) podem ficar com a cor da vista mais próxima ou cinza.
- **FLUX.2 [klein]** precisa estar disponível na conta da Cloudflare; se não estiver, as vistas saem do FLUX.1 sem
  referência e podem não combinar 100% (o Registro avisa).
- A correção pelo **cima/baixo** só mexe se a vista combinar com o modelo (≥ 55%) e não tirar mais de 25% do volume.
  Refazer o volume do zero (mudar a resolução) perde essa correção.
- **RA no HUD:** enquanto o modelo está na mesa, os gestos usam as imagens do ARCore (menos quadros por segundo que a
  câmera normal). O vídeo da RA continua **sem áudio**. Celular sem ARCore: o Gênesis fala o motivo e não abre.
- **Controle do celular:** sem Shizuku nem Acessibilidade, algumas coisas ainda precisam de um toque seu na tela que o
  Gênesis abre (é regra do Android). Os nomes dos blocos das Configurações rápidas variam por fabricante; se não achar,
  ele diz. Ponto de acesso: não tem comando direto (só pelo bloco).
- “Só voz”: o texto das respostas ainda é guardado no histórico (para “repita”), só não aparece na tela.
