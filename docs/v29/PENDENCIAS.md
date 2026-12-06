# Gênesis v29 — o que conferir no celular

Testado aqui: núcleo C++ do motor (g++, 4 suítes), página inteira no navegador simulado (123 testes, com o motor
nativo **simulado** por `tests/web/gnmock.js`), testes sem tela (23), Java compilado contra stubs, e o código Kotlin
novo (Genesis.kt, GenesisAr.kt, GenesisJs.kt) conferido pelo compilador Kotlin contra stubs. **Não** testado: o APK
de verdade, o ARCore com o holograma, o SDXS, o SF3D e o desempenho.

## Primeira build
- [ ] "Gerar APK do Gênesis" compila (Kotlin 1.9.24 + CMake 3.22.1 + NDK 27). Se o Gradle reclamar do Kotlin, o erro
      aparece no topo da página da build.
- [ ] O resumo da build mostra "Motor Gênesis no APK ✓".

## No celular
- [ ] Instala ao lado do AUREN (pacote com.genesis.assistente) e abre sem memória nem chaves.
- [ ] Configurações › Inteligência: colocar a chave do Groq. Configurações › Modelos 3D e hologramas mostra "Groq: chave configurada".
- [ ] “Crie um modelo 3D de uma caneca” → baixa o SDXS na 1ª vez (~600 MB) → SF3D na nuvem → avisa por voz quando fica pronto.
- [ ] “Transforme essa foto em 3D” (câmera do HUD ou foto) e “escanear um objeto”.
- [ ] “Mostre o holograma”: a RA abre, toque na mesa, o pedestal com anéis aparece preso. Pinça muda o tamanho, dois dedos giram.
- [ ] Na RA: “Gênesis, explodir” (com a palavra treinada) ou 🎤 Perguntar → “explodir”, “modo normal”, “pirâmide holográfica”.
- [ ] “Grave um vídeo do holograma” → Filmes/Genesis. “Exporte em STL de 8 centímetros” → Download/Genesis.
- [ ] Biblioteca: “pesquise modelos 3D de vaso”, “importe o 1” → abre no motor Gênesis.
- [ ] K1 Max: “como está a impressão?” continua igual.

## Avisos
- O SF3D roda num Space público do Hugging Face: pode ter fila, dormir ou mudar. Dá para usar uma cópia sua.
- Repositório público é necessário para o celular baixar o SDXS das Releases.
- A licença do SF3D (Stability AI Community License) vale para o uso dos modelos gerados.
