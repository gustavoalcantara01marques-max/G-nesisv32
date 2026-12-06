package com.genesis.motor

import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.sin

/**
 * v32: OBJETO ANIMADO ("um robô que acena", "uma caixa cuja tampa abre"). Kotlin puro (testado no computador).
 * Cada articulação: uma peça do modelo gira (ou desliza) em volta de um pivô na borda dela, num eixo, com amplitude
 * e velocidade. A IA escolhe peça, lado do pivô, eixo e movimento a partir dos nomes das peças; o celular calcula o
 * pivô pela caixa da peça. Articulações simples (não é animação de esqueleto como a de filmes).
 */
class PartAnim(
    val part: Int,
    val pivot: FloatArray,
    val axis: FloatArray,
    /** graus (balançar/abrir) ou unidades do modelo (deslizar) */
    val amp: Float,
    /** ciclos por segundo */
    val hz: Float,
    /** balancar, girar, abrir, deslizar */
    val kind: String,
    val phase: Float = 0f,
) {
    val slide get() = kind == "deslizar"

    /** Ângulo (graus) ou deslocamento no tempo t (s). */
    fun value(t: Float): Float {
        val w = 2f * PI.toFloat() * hz * t + phase
        return when (kind) {
            "girar" -> (t * hz * 360f) % 360f
            "abrir", "deslizar" -> amp * 0.5f * (1f - cos(w))
            else -> amp * sin(w)
        }
    }
}

object Animations {
    const val SYSTEM = """Você anima objetos 3D simples por articulações. Recebe o pedido e a lista de peças do modelo (índice e nome).
Escolha as peças que se mexem e como. Para cada uma:
- "peca": índice da peça;
- "movimento": "balancar" (vai e volta, ex.: braço acenando, rabo), "girar" (volta inteira, ex.: hélice, roda),
  "abrir" (abre e fecha, ex.: tampa, porta) ou "deslizar" (vai e volta em linha reta, ex.: gaveta);
- "pivo": onde fica a dobradiça na peça: "base", "topo", "esquerda", "direita", "frente", "tras" ou "centro";
- "eixo": "x" (lado a lado), "y" (vertical) ou "z" (frente-trás);
- "amplitude": graus (5 a 120) ou, para deslizar, fração do tamanho da peça (0.1 a 1);
- "velocidade": ciclos por segundo (0.2 a 3).
Use no máximo 4 articulações. Se nenhuma peça combina com o pedido, devolva "articulacoes": [] e explique em "motivo".
Responda SOMENTE com JSON: {"articulacoes":[{"peca":0,"movimento":"balancar","pivo":"base","eixo":"z","amplitude":40,"velocidade":1}],"motivo":"frase curta em português"}"""

    fun user(request: String, names: List<String>) = buildString {
        append("Pedido: ").append(request).append("\nPeças:\n")
        names.forEachIndexed { i, n -> append(i).append(": ").append(n).append('\n') }
    }

    private fun axisOf(s: String?) = when (s?.trim()?.lowercase()) {
        "x" -> floatArrayOf(1f, 0f, 0f); "z" -> floatArrayOf(0f, 0f, 1f); else -> floatArrayOf(0f, 1f, 0f)
    }

    /** Pivô na caixa da peça (min x,y,z, max x,y,z). */
    fun pivotOf(box: FloatArray, side: String?): FloatArray {
        val cx = (box[0] + box[3]) / 2; val cy = (box[1] + box[4]) / 2; val cz = (box[2] + box[5]) / 2
        return when (side?.trim()?.lowercase()) {
            "base" -> floatArrayOf(cx, box[1], cz)
            "topo" -> floatArrayOf(cx, box[4], cz)
            "esquerda" -> floatArrayOf(box[0], cy, cz)
            "direita" -> floatArrayOf(box[3], cy, cz)
            "frente" -> floatArrayOf(cx, cy, box[5])
            "tras" -> floatArrayOf(cx, cy, box[2])
            else -> floatArrayOf(cx, cy, cz)
        }
    }

    /** Lê a resposta da IA; boxes[i] = caixa da peça i. Ignora o que não faz sentido (peça inexistente etc.). */
    fun parse(text: String, boxes: List<FloatArray>): Pair<List<PartAnim>, String> {
        val j = MiniJson.firstObject(text) ?: return Pair(emptyList(), "a IA não respondeu em JSON")
        val motivo = (j["motivo"] as? String).orEmpty()
        val arr = (j["articulacoes"] ?: j["joints"]) as? List<*> ?: return Pair(emptyList(), motivo.ifBlank { "sem articulações" })
        val out = ArrayList<PartAnim>()
        for (a in arr) {
            val o = a as? Map<*, *> ?: continue
            val i = (o["peca"] as? Number)?.toInt() ?: continue
            if (i !in boxes.indices) continue
            val kind = when ((o["movimento"] as? String)?.lowercase()) { "girar" -> "girar"; "abrir" -> "abrir"; "deslizar" -> "deslizar"; else -> "balancar" }
            val box = boxes[i]
            var amp = (o["amplitude"] as? Number)?.toFloat() ?: 30f
            amp = if (kind == "deslizar") {
                val size = maxOf(box[3] - box[0], box[4] - box[1], box[5] - box[2])
                amp.coerceIn(0.05f, 1f) * size
            } else amp.coerceIn(5f, 120f)
            val hz = ((o["velocidade"] as? Number)?.toFloat() ?: 1f).coerceIn(0.1f, 3f)
            out.add(PartAnim(i, pivotOf(box, o["pivo"] as? String), axisOf(o["eixo"] as? String), amp, hz, kind, phase = out.size * 0.7f))
            if (out.size >= 4) break
        }
        return Pair(out, motivo)
    }

    /** Caixa (min/max) dos vértices. */
    fun boxOf(pos: FloatArray): FloatArray {
        val b = floatArrayOf(Float.MAX_VALUE, Float.MAX_VALUE, Float.MAX_VALUE, -Float.MAX_VALUE, -Float.MAX_VALUE, -Float.MAX_VALUE)
        var i = 0
        while (i < pos.size) {
            for (k in 0..2) { if (pos[i + k] < b[k]) b[k] = pos[i + k]; if (pos[i + k] > b[3 + k]) b[3 + k] = pos[i + k] }
            i += 3
        }
        return b
    }

    /** Pedidos que pedem movimento ("que acena", "que gira", "abrindo"…). */
    private val WANTS = Regex("\\b(que|qu[ei]) (acen\\w*|gir\\w*|abr\\w*|fech\\w*|balan\\w*|mex\\w*|dan[cç]\\w*|and\\w*|pul\\w*|vo[ae]\\w*|bat\\w*|rod\\w*|desliz\\w*)\\b|\\b(animad\\w*|acenando|girando|abrindo|balan[cç]ando|mexendo|dan[cç]ando)\\b")
    fun wants(text: String) = WANTS.containsMatchIn(text.lowercase())
}
