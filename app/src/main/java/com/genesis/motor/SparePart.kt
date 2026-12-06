package com.genesis.motor

import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.atan2
import kotlin.math.cos
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sin
import kotlin.math.sqrt

/**
 * v32: PEÇA DE REPOSIÇÃO a partir de uma foto. A IA de visão mede a peça usando uma referência que aparece na foto
 * (moeda, cartão, régua) e descreve a peça como formas simples em MILÍMETROS (caixa, cilindro, furos…).
 * Aqui (Kotlin puro, testado no computador) isso vira as operações de volume do motor, no espaço [-1,1]³,
 * e a altura real em mm para o STL sair do tamanho certo para a K1 Max.
 */
object SparePart {
    const val SYSTEM = """Você é um projetista de peças de reposição para impressão 3D. Olhe a foto da peça (quebrada ou não) e
meça usando a REFERÊNCIA que aparece na foto: moeda de 1 real = 27 mm de diâmetro, moeda de 50 centavos = 23 mm,
moeda de 25 centavos = 25 mm, cartão de crédito = 85,6 × 54 mm, régua (leia os números), folha A4 = 210 × 297 mm.
Sem referência, estime e diga "confianca":"baixa".
Descreva a peça INTEIRA (como ela era antes de quebrar) com formas simples em milímetros, centro do objeto em [0,0,0],
y para cima:
- "add" soma material, "subtract" tira (furos, rasgos, encaixes);
- "shape": "box" (tamanho = [largura, altura, profundidade]), "cylinder" (tamanho = [diâmetro, altura, 0], eixo vertical
  antes da rotação), "sphere" (tamanho = [diâmetro]), "cone" (tamanho = [diâmetro da base, altura, diâmetro do topo]),
  "torus" (tamanho = [diâmetro do anel, diâmetro do tubo]), "capsule" (tamanho = [diâmetro, altura total]);
- "centro_mm": [x, y, z]; "rotacao": graus [rx, ry, rz] (ex.: furo horizontal = cilindro com rotacao [90,0,0]).
No máximo 14 formas. Furos de parafuso: use o diâmetro do parafuso + 0,3 mm de folga.
Responda SOMENTE com JSON:
{"nome":"...","referencia":"o que usou para medir","confianca":"alta|media|baixa",
 "largura_mm":0,"altura_mm":0,"profundidade_mm":0,
 "formas":[{"op":"add","shape":"box","centro_mm":[0,0,0],"tamanho_mm":[40,20,10],"rotacao":[0,0,0]}],
 "observacoes":"frase curta em português (o que conferir antes de imprimir)"}"""

    class Spec(val nome: String, val ref: String, val conf: String, val w: Float, val h: Float, val d: Float,
               val forms: List<Form>, val obs: String)

    class Form(val add: Boolean, val shape: String, val c: FloatArray, val size: FloatArray, val rot: FloatArray)

    private fun nums(a: Any?, n: Int, def: Float = 0f): FloatArray {
        val l = a as? List<*> ?: return FloatArray(n) { def }
        return FloatArray(n) { (l.getOrNull(it) as? Number)?.toFloat() ?: def }
    }

    fun parse(text: String): Spec? {
        val j = MiniJson.firstObject(text) ?: return null
        val forms = ((j["formas"] ?: j["shapes"]) as? List<*>).orEmpty().mapNotNull { f ->
            val o = f as? Map<*, *> ?: return@mapNotNull null
            val shape = (o["shape"] as? String)?.lowercase()?.trim()?.takeIf { it in setOf("box", "cylinder", "sphere", "cone", "torus", "capsule", "ellipsoid") }
                ?: return@mapNotNull null
            val size = nums(o["tamanho_mm"] ?: o["size_mm"], 3)
            if (size[0] <= 0f) return@mapNotNull null
            Form((o["op"] as? String)?.lowercase() != "subtract", shape, nums(o["centro_mm"] ?: o["center_mm"], 3), size, nums(o["rotacao"] ?: o["rotation"], 3))
        }.take(14)
        if (forms.none { it.add }) return null
        val b = bounds(forms)
        fun dim(k: String, i: Int) = (j[k] as? Number)?.toFloat()?.takeIf { it > 0f } ?: (b[3 + i] - b[i])
        return Spec((j["nome"] as? String).orEmpty().ifBlank { "peça" }, (j["referencia"] as? String).orEmpty(),
            (j["confianca"] as? String).orEmpty().ifBlank { "media" }, dim("largura_mm", 0), dim("altura_mm", 1), dim("profundidade_mm", 2),
            forms, (j["observacoes"] as? String).orEmpty())
    }

    /** Meia-extensão (mm) de uma forma em cada eixo, já girada (caixa que envolve). */
    private fun halfExtent(f: Form): FloatArray {
        val s = f.size
        val local = when (f.shape) {
            "box", "ellipsoid" -> floatArrayOf(s[0] / 2, max(s[1], 0.1f) / 2, max(s[2], 0.1f) / 2)
            "cylinder", "capsule" -> floatArrayOf(s[0] / 2, max(s[1], 0.1f) / 2, s[0] / 2)
            "cone" -> { val r = max(s[0], s[2]) / 2; floatArrayOf(r, max(s[1], 0.1f) / 2, r) }
            "torus" -> { val r = (s[0] + s[1]) / 2; floatArrayOf(r, s[1] / 2, r) }
            else -> floatArrayOf(s[0] / 2, s[0] / 2, s[0] / 2)
        }
        val m = rot(f.rot)
        return FloatArray(3) { i -> abs(m[i * 3]) * local[0] + abs(m[i * 3 + 1]) * local[1] + abs(m[i * 3 + 2]) * local[2] }
    }

    private fun rot(deg: FloatArray): FloatArray {
        val (x, y, z) = Triple(deg[0] * PI / 180, deg[1] * PI / 180, deg[2] * PI / 180)
        val cx = cos(x); val sx = sin(x); val cy = cos(y); val sy = sin(y); val cz = cos(z); val sz = sin(z)
        /* R = Rz · Ry · Rx */
        return floatArrayOf(
            (cz * cy).toFloat(), (cz * sy * sx - sz * cx).toFloat(), (cz * sy * cx + sz * sx).toFloat(),
            (sz * cy).toFloat(), (sz * sy * sx + cz * cx).toFloat(), (sz * sy * cx - cz * sx).toFloat(),
            (-sy).toFloat(), (cy * sx).toFloat(), (cy * cx).toFloat())
    }

    /** Caixa (mm) do que é somado: min x,y,z, max x,y,z. */
    fun bounds(forms: List<Form>): FloatArray {
        val b = floatArrayOf(Float.MAX_VALUE, Float.MAX_VALUE, Float.MAX_VALUE, -Float.MAX_VALUE, -Float.MAX_VALUE, -Float.MAX_VALUE)
        for (f in forms) if (f.add) {
            val e = halfExtent(f)
            for (k in 0..2) { b[k] = min(b[k], f.c[k] - e[k]); b[3 + k] = max(b[3 + k], f.c[k] + e[k]) }
        }
        return b
    }

    /**
     * As operações do motor (JSON "actions" do formato de sempre) no espaço [-1,1]³: o maior lado vai de -0,85 a 0,85.
     * Devolve o texto JSON da lista e a altura real (mm) para a exportação.
     */
    fun toOps(s: Spec): Pair<String, Float> {
        val b = bounds(s.forms)
        val cx = (b[0] + b[3]) / 2; val cy = (b[1] + b[4]) / 2; val cz = (b[2] + b[5]) / 2
        val maxDim = max(b[3] - b[0], max(b[4] - b[1], b[5] - b[2])).coerceAtLeast(0.5f)
        val k = 1.7f / maxDim
        val sb = StringBuilder("[")
        /* primeiro o que soma, depois o que tira (furos atravessam tudo) */
        for ((i, f) in (s.forms.filter { it.add } + s.forms.filter { !it.add }).withIndex()) {
            if (i > 0) sb.append(',')
            val c = floatArrayOf((f.c[0] - cx) * k, (f.c[1] - cy) * k, (f.c[2] - cz) * k)
            val z = f.size
            val size = when (f.shape) {
                "box", "ellipsoid" -> floatArrayOf(z[0] / 2 * k, max(z[1], 0.1f) / 2 * k, max(z[2], 0.1f) / 2 * k)
                "cylinder" -> floatArrayOf(z[0] / 2 * k, max(z[1], 0.1f) / 2 * k, 0f)
                "capsule" -> floatArrayOf(z[0] / 2 * k, max(0.01f, (max(z[1], z[0]) - z[0]) / 2) * k, 0f)
                "cone" -> floatArrayOf(z[0] / 2 * k, max(z[1], 0.1f) / 2 * k, z[2] / 2 * k)
                "torus" -> floatArrayOf(z[0] / 2 * k, z[1] / 2 * k, 0f)
                else -> floatArrayOf(z[0] / 2 * k, z[0] / 2 * k, z[0] / 2 * k)
            }
            fun arr(a: FloatArray) = a.joinToString(",", "[", "]") { String.format(java.util.Locale.US, "%.4f", it) }
            sb.append("{\"op\":\"").append(if (f.add) "add" else "subtract").append("\",\"shape\":\"").append(f.shape)
                .append("\",\"center\":").append(arr(c)).append(",\"size\":").append(arr(size)).append(",\"rotation\":").append(arr(f.rot)).append('}')
        }
        sb.append(']')
        return Pair(sb.toString(), b[4] - b[1])
    }

    fun summary(s: Spec): String = String.format(java.util.Locale("pt", "BR"), "%s de %.0f × %.0f × %.0f mm", s.nome, s.w, s.h, s.d)
}

/**
 * v32: FÍSICA NA MESA (Kotlin puro). O modelo é tratado como um bloco rígido com a caixa dele:
 * "solte" cai de 30 cm e quica; "derrube" tomba sobre a borda até deitar; "empurre de leve" balança e volta se não
 * passar do ponto de tombar. Não é simulação de engenharia: é para ver na mesa de verdade como a peça se comporta.
 */
class PhysicsSim(private val halfW: Float, private val height: Float) {
    var y = 0f; private set
    var vy = 0f; private set
    /** ângulo de tombo (graus) em volta da borda da base */
    var tilt = 0f; private set
    private var w = 0f
    var active = false; private set
    private var mode = ""

    /** ângulo a partir do qual o bloco tomba sozinho (graus) */
    val tipAngle get() = Math.toDegrees(atan2(halfW.toDouble(), (height / 2).toDouble())).toFloat()

    fun drop(fromM: Float = 0.3f) { y = fromM; vy = 0f; tilt = 0f; w = 0f; mode = "cair"; active = true }
    fun knock() { y = 0f; vy = 0f; tilt = 0f; w = 140f; mode = "tombar"; active = true }
    fun nudge() { y = 0f; vy = 0f; tilt = 0f; w = 60f; mode = "tombar"; active = true }
    fun reset() { y = 0f; vy = 0f; tilt = 0f; w = 0f; mode = ""; active = false }

    /** Avança dt segundos. */
    fun step(dt: Float) {
        if (!active) return
        val g = 9.81f
        when (mode) {
            "cair" -> {
                vy -= g * dt; y += vy * dt
                if (y <= 0f) { y = 0f; vy = -vy * 0.35f; if (vy < 0.15f) { vy = 0f; active = false } }
            }
            "tombar" -> {
                /* bloco girando na borda: aceleração angular pela gravidade no centro de massa */
                val r = sqrt(halfW * halfW + height * height / 4)
                val inertia = (4 * halfW * halfW + height * height) / 3f
                val beta = Math.toRadians((tipAngle - tilt).toDouble())
                val alpha = -(g * r * sin(beta) / inertia).toFloat() * (180f / PI.toFloat())
                w += alpha * dt
                w *= 0.995f
                tilt += w * dt
                if (tilt >= 90f) { tilt = 90f; w = -w * 0.2f; if (abs(w) < 8f) { w = 0f; active = false } }
                if (tilt <= 0f) { tilt = 0f; w = -w * 0.3f; if (abs(w) < 6f) { w = 0f; active = false } }
            }
        }
    }

    companion object {
        /**
         * "Aguenta X kg em cima?" Estimativa SÓ de compressão: força ÷ menor área de seção horizontal.
         * Resistência de trabalho do PLA impresso (entre camadas) ~ 20 MPa; fator de segurança 4.
         */
        fun holds(minAreaMm2: Float, kg: Float, workMpa: Float = 20f, safety: Float = 4f): Triple<Boolean, Float, Float> {
            val stress = kg * 9.81f / max(minAreaMm2, 0.01f)
            val allowed = workMpa / safety
            return Triple(stress <= allowed, stress, allowed)
        }

        /** Menor área (em células) entre as camadas de um volume ocupado (ignora 6% de cima e de baixo). */
        fun minLayerArea(inside: BooleanArray, res: Int): Int {
            val counts = IntArray(res)
            for (i in 0 until res) for (j in 0 until res) for (k in 0 until res) if (inside[(i * res + j) * res + k]) counts[j]++
            val filled = counts.indices.filter { counts[it] > 0 }
            if (filled.isEmpty()) return 0
            val lo = filled.first(); val hi = filled.last()
            val cut = ((hi - lo) * 0.06f).toInt()
            return (lo + cut..hi - cut).minOf { counts[it] }
        }
    }
}
