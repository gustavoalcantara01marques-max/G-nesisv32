# Gênesis v30 — notas

## O que mudou
- **SDXS → FLUX.1 [schnell] na Cloudflare Workers AI** (`FluxClient.kt`, `TextImage.kt`).
  - `POST https://api.cloudflare.com/client/v4/accounts/{ID}/ai/run/@cf/black-forest-labs/flux-1-schnell`,
    `Authorization: Bearer <token>`, corpo `{prompt, steps (4..8), seed}`, resposta com a imagem em base64.
  - Erros em português: sem internet, token errado/sem permissão, ID da conta errado, cota do dia esgotada, pedido recusado.
  - 429 e 5xx: repete sozinho (até 3 tentativas, espera crescente).
  - Removido: download do SDXS, ORT do SDXS, opções de núcleos/memória/precisão/candidatos, `TextToImage.kt`,
    `ClipTokenizer.kt`, a ação `preparar-modelos.yml`. Os arquivos antigos são apagados na primeira abertura
    (o Registro diz quantos MB foram liberados).
- **Prompt pensado para 3D** (`FluxPrompts`): complemento fixo; com o Groq, JSON `{"prompt","partes_obrigatorias","vista"}`.
- **Conferência U²-Net** (`ImageCheck`): margem 3%, área 15–90%, um só objeto grande; até 3 sementes; a menos ruim com aviso.
- **2 a 4 imagens** com escolha pelo Groq visão (`{"melhor","notas","motivo"}`) ou pela nota da conferência.
- **RA**: toque para selecionar peça, oclusão por profundidade, vários modelos na mesa, gravação MP4 da RA (`ArRecorder.kt`),
  medida real com régua.
- **Edição por voz com IA** (`Engine.aiEdit`), **fluxo de uma frase**, **histórico de pedidos**.
- **Licença/origem** dos modelos da biblioteca registradas de novo (`kn27Prov`).
- **Limpeza**: `holo.js` e 41 blocos mortos do `index.html` (~880 linhas); pacote do código `com.genesis.assistente`;
  programa do PC renomeado para **Gênesis PC** (`pc/genesis_pc.py`, `Genesis-PC.exe`).

## Limites conhecidos (honesto)
- Nada da v30 foi testado num celular de verdade: os testes usam Cloudflare **falsa**, motor **simulado** na página e stubs.
- O vídeo da RA **não tem áudio**.
- A oclusão só funciona em celulares com a Depth API do ARCore; nos outros, o comando é aceito mas não tem efeito.
- A cota grátis da Cloudflare acaba no dia se pedir muitas imagens (cada pedido gasta 2 a 4 imagens, mais as repetições).
- O núcleo do H3 (holograma antigo) continua no `index.html` porque `vr.js`, os gestos (v24) e o espaço (v25) ainda usam;
  os leitores de malha (`parseModelFile` etc.) continuam porque “abrir arquivo 3D” e a biblioteca usam.
- Por compatibilidade com o celular e o PC já pareados, continuam com o nome antigo por dentro: a ponte JS `AurenNative`,
  o endereço `/auren` e o cabeçalho `x-auren-token` do Gênesis PC, e os arquivos `~/.auren_pc.json` / `.auren_pc.db` no PC.
  O QR novo é `genesis-pc://` (o celular aceita os dois). A pasta de troca de arquivos no PC passou a ser `Downloads/Genesis`.
