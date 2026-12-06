# AUREN v27 — especificação (implementada em 28/11/2026; ver LEIA-ME.md principal, seção v27)

Pedido do usuário em 28/11/2026: guardar estes dois documentos para a v27 e não gerar o código por enquanto.

- `01-KNOWLEDGE-NETWORK.txt` — AUREN 3D Knowledge Network (busca externa, licenças, importador, analisador, adaptador, multi-source, cache, print optimizer; 7 fases).
- `02-FUSION-ENGINE.txt` — módulo adicional AUREN 3D Fusion Engine (fusão, adaptação, geração; testes de união, encaixe, montagem, colisão, exportação).

Também já combinado para a v27 (conversa anterior): orquestrador de motores, validador de malha, editor de malha por voz, exportação OBJ/GLB. Conector opcional de servidor 3D no PC: DESCARTADO pelo usuário.

## Decisões do usuário (28/11/2026, 16:41)

- **Chaves de API (Thingiverse, Sketchfab, MyMiniFactory etc.):** ficam no próprio AUREN, como a chave do Groq. O usuário digita nas configurações do app; ficam guardadas só no celular, nunca dentro do APK nem no código. O assistente nunca pede, recebe nem processa as chaves reais. Testes usam respostas simuladas e avisam que são simuladas.
- **Three.js:** onde o spec citar Three.js, usar o motor WebGL próprio do AUREN (HGE/visualizador atual). Não adicionar Three.js.
- **Escopo:** gerar TUDO na v27 (Knowledge Network, as 7 fases, e o Fusion Engine), quando o usuário mandar gerar.
- **Status:** NÃO gerar ainda. Apenas guardar as informações.

## Decisão (28/11/2026, 16:42)

- **Sem PC para gerar 3D:** não usar computador/servidor com GPU para gerar arquivos 3D. Nada de modelo aberto (TripoSR, TRELLIS etc.) rodando no PC. A geração fica no AUREN: motor procedural + Groq + modelos importados das bibliotecas.

## Proposta do usuário (28/11/2026, 16:45) — Motor orgânico (CONFIRMADO para a v27)

- Segundo motor, orgânico, ao lado do mecânico (CAD/Manifold): SDF, voxel, marching cubes, subdivision surface, remeshing, esculpir proceduralmente.
- Os dois motores entram no Fusion Engine (peça mecânica + orgânica no mesmo produto).
- Notas técnicas: rodar em worker, resolução adaptativa (limite de memória no Android), peças mecânicas ficam em malha exata e se unem às orgânicas via Manifold (não converter engrenagem para SDF); remeshing/decimação antes de imprimir; Groq descreve a escultura como árvore de primitivas SDF.
- Confirmado em 28/11/2026, 16:46: entra na v27. Status: NÃO gerar ainda. Ordem sugerida: SDF + marching cubes + união suave → escultor por voz + remeshing → ligação com o Fusion Engine (escopo do escultor por voz no 1º pacote ainda em aberto).
- Decidido em 28/11/2026, 16:47: o escultor por voz entra NO PRIMEIRO PACOTE da v27 (junto com SDF + marching cubes + união suave + remeshing). Status continua: NÃO gerar ainda.

## Desempenho na v27 (28/11/2026, 17:00) — NÃO gerar ainda

Entram na v27: (2) cálculo pesado em workers (cidade, .ply, SDF, marching cubes); (4) memória e módulos: carregar sob demanda, liberar ao fechar, limite de triângulos com aviso; (6) WASM para marching cubes e malhas.
Também pedido: desativar sensores quando não usados, SEM quebrar funções. Desenho seguro combinado: gerenciador central de sensores com "pedir/liberar" (contagem de usos), religa automático e transparente ao chamar qualquer função, desligamento só após tempo ocioso, fallback se o sensor falhar, chave de desligar o recurso nas configurações, e testes de religar para cada função que usa sensor.
Fora desta lista (não pedidos): medidor de desempenho e render adaptativo (itens 1 e 3).

## Itens adicionais confirmados (28/11/2026, 17:13) — NÃO gerar ainda

- **Controle da K1 Max pela rede (Moonraker):** progresso, temperatura, pausar, cancelar, enviar arquivo. CONDICIONAL: confirmar primeiro, na K1 Max do usuário, que a interface existe e está acessível na rede local; só então implementar. Não prometer antes.
- **Saída estruturada do Groq (JSON com formato fixo):** para Discovery, Multi-Source e Fusion. Validar o JSON antes de usar; se vier inválido, uma nova tentativa e depois mensagem clara.
- **Voz do Groq em fluxo (começar a falar antes de a resposta terminar):** olhar primeiro como a voz está ligada hoje no código; só então decidir o desenho.
- **Testes automáticos de regressão no GitHub Actions:** a cada build, rodar a bateria no simulador (inclui os testes de v25/v26) e avisar se algo quebrou.
- **Backup e restauração em arquivo:** memória, tarefas, mapas, projetos. Automático SEMANAL e sob pedido por voz ("faça um backup"). Pontos de desenho: salvar em pasta que sobreviva à desinstalação (pasta escolhida pelo usuário ou Documentos/Downloads), não só na pasta interna do app; não incluir chaves de API no backup (ou criptografar); manter só os últimos N backups; rodar na abertura do app se a semana venceu, e avaliar tarefa em segundo plano (WorkManager) para rodar mesmo sem abrir; restauração com confirmação.
- Não incluídos (não pedidos): chaves no Keystore, Cardboard, voz neural offline, atalhos/widgets.

## Ajuste (28/11/2026, 17:16)
- **Backup:** SEM tarefa em segundo plano (trabalho demais). Fica só: automático semanal ao abrir o app se a semana venceu + sob pedido por voz. Demais cuidados (pasta que sobrevive à desinstalação, chaves fora do backup, últimos N backups, restauração com confirmação) continuam.
