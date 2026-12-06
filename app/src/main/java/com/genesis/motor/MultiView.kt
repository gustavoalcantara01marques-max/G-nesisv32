package com.genesis.motor

import kotlin.math.max
import kotlin.math.sqrt

/**
 * v31: geração 3D por VÁRIAS VISTAS do mesmo objeto (frente, trás, cada lateral, cima e baixo).
 * Kotlin puro (sem Android), testado no computador (MultiViewTest).
 *
 * Sistema do objeto: a FRENTE olha para +Z, o CIMA é +Y, a direita do objeto é -X (a direita de quem olha a frente é +X).
 * Cada vista diz de onde a câmera olha (dir, saindo do objeto para a câmera) e os eixos da imagem (right, up).
 */
class ViewDef(val key: String, val nome: String, val en: String, val dir: FloatArray, val right: FloatArray, val up: FloatArray) {
    /** Coordenadas da imagem (u para a direita, v para cima) de um ponto do objeto. */
    fun u(x: Float, y: Float, z: Float) = right[0] * x + right[1] * y + right[2] * z
    fun v(x: Float, y: Float, z: Float) = up[0] * x + up[1] * y + up[2] * z
}

object Views {
    private fun n(x: Float, y: Float, z: Float): FloatArray { val l = sqrt(x * x + y * y + z * z); return floatArrayOf(x / l, y / l, z / l) }
    private val Y = floatArrayOf(0f, 1f, 0f)
    private fun cross(a: FloatArray, b: FloatArray) = floatArrayOf(a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0])
    /** vista em volta do objeto (câmera na altura dele): up = +Y, right = up × dir */
    private fun around(key: String, nome: String, en: String, d: FloatArray) = ViewDef(key, nome, en, d, cross(Y, d), Y)

    val ALL: Map<String, ViewDef> = linkedMapOf(
        "frente" to around("frente", "frente", "front", n(0f, 0f, 1f)),
        "tras" to around("tras", "trás", "back", n(0f, 0f, -1f)),
        /* esquerda = o lado esquerdo do objeto visto de frente por quem olha: câmera em -X (a frente fica à direita da imagem) */
        "esquerda" to around("esquerda", "lateral esquerda", "left side", n(-1f, 0f, 0f)),
        "direita" to around("direita", "lateral direita", "right side", n(1f, 0f, 0f)),
        "frente-esquerda" to around("frente-esquerda", "diagonal frente-esquerda", "front-left diagonal", n(-1f, 0f, 1f)),
        "frente-direita" to around("frente-direita", "diagonal frente-direita", "front-right diagonal", n(1f, 0f, 1f)),
        "tras-esquerda" to around("tras-esquerda", "diagonal trás-esquerda", "back-left diagonal", n(-1f, 0f, -1f)),
        "tras-direita" to around("tras-direita", "diagonal trás-direita", "back-right diagonal", n(1f, 0f, -1f)),
        /* cima: olhando de cima para baixo, a frente do objeto fica embaixo na imagem */
        "cima" to ViewDef("cima", "cima", "top", floatArrayOf(0f, 1f, 0f), floatArrayOf(1f, 0f, 0f), floatArrayOf(0f, 0f, -1f)),
        /* baixo: olhando de baixo para cima, a frente do objeto fica em cima na imagem */
        "baixo" to ViewDef("baixo", "baixo", "bottom", floatArrayOf(0f, -1f, 0f), floatArrayOf(1f, 0f, 0f), floatArrayOf(0f, 0f, 1f)),
    )

    /** Sem o Groq: frente, trás, as duas laterais, cima e baixo. */
    val DEFAULT = listOf("frente", "tras", "esquerda", "direita", "cima", "baixo")

    /** As 4 vistas que o Hunyuan3D-2mv recebe. */
    val HUNYUAN = listOf("frente", "tras", "esquerda", "direita")

    private val ALIASES = mapOf(
        "front" to "frente", "frontal" to "frente", "back" to "tras", "rear" to "tras", "traseira" to "tras", "atras" to "tras",
        "left" to "esquerda", "left side" to "esquerda", "lateral esquerda" to "esquerda", "lado esquerdo" to "esquerda",
        "right" to "direita", "right side" to "direita", "lateral direita" to "direita", "lado direito" to "direita",
        "top" to "cima", "superior" to "cima", "de cima" to "cima", "bottom" to "baixo", "inferior" to "baixo", "de baixo" to "baixo",
        "front-left" to "frente-esquerda", "front left" to "frente-esquerda", "front-right" to "frente-direita", "front right" to "frente-direita",
        "back-left" to "tras-esquerda", "back left" to "tras-esquerda", "back-right" to "tras-direita", "back right" to "tras-direita",
    )

    fun normKey(s: String): String? {
        val k = java.text.Normalizer.normalize(s.trim().lowercase(), java.text.Normalizer.Form.NFD).replace(Regex("\\p{M}"), "")
            .replace('_', '-').replace(Regex("\\s+"), " ")
        if (k in ALL) return k
        ALIASES[k]?.let { return it }
        val dash = k.replace(' ', '-')
        if (dash in ALL) return dash
        return ALIASES[dash]
    }

    /**
     * As vistas que a IA pediu (nomes em português ou inglês). Sempre ficam: frente, as duas laterais, cima e baixo
     * (o pedido do usuário); trás entra sempre também (o Hunyuan precisa). Diagonais só se a IA pedir (objeto com mais lados).
     */
    fun plan(asked: List<*>?): List<String> {
        val want = LinkedHashSet<String>()
        asked?.forEach { a -> (a as? String)?.let { normKey(it) }?.let { want.add(it) } }
        want.addAll(DEFAULT)
        return ALL.keys.filter { it in want }
    }
}

/** Uma imagem de uma vista, já com a máscara do objeto (0..1, grade mw × mh cobrindo a imagem inteira). */
class ViewImage(val def: ViewDef, val w: Int, val h: Int, val argb: IntArray, val mask: FloatArray, val mw: Int, val mh: Int) {
    /** Caixa do objeto na máscara (em frações 0..1 da imagem): x0, y0, x1, y1; null se vazia. */
    val box: FloatArray? by lazy {
        var x0 = mw; var y0 = mh; var x1 = -1; var y1 = -1
        for (y in 0 until mh) for (x in 0 until mw) if (mask[y * mw + x] >= 0.5f) {
            if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y
        }
        if (x1 < 0) null else floatArrayOf(x0 / mw.toFloat(), y0 / mh.toFloat(), (x1 + 1) / mw.toFloat(), (y1 + 1) / mh.toFloat())
    }

    fun inMask(fx: Float, fy: Float, grow: Int = 0): Boolean {
        val cx = (fx * mw).toInt(); val cy = (fy * mh).toInt()
        for (dy in -grow..grow) for (dx in -grow..grow) {
            val x = cx + dx; val y = cy + dy
            if (x in 0 until mw && y in 0 until mh && mask[y * mw + x] >= 0.5f) return true
        }
        return false
    }

    /** Cor (r, g, b em 0..1) no ponto (frações da imagem). */
    fun color(fx: Float, fy: Float): FloatArray {
        val x = (fx * w).toInt().coerceIn(0, w - 1); val y = (fy * h).toInt().coerceIn(0, h - 1)
        val c = argb[y * w + x]
        return floatArrayOf(((c shr 16) and 255) / 255f, ((c shr 8) and 255) / 255f, (c and 255) / 255f)
    }
}

/** Liga a malha às imagens: a caixa da malha vista de cada lado ↔ a caixa do objeto na imagem. */
object ViewProject {
    /** Extensão (umin, umax, vmin, vmax) dos vértices vistos por esta vista. */
    fun extent(pos: FloatArray, v: ViewDef): FloatArray {
        var u0 = Float.MAX_VALUE; var u1 = -Float.MAX_VALUE; var v0 = Float.MAX_VALUE; var v1 = -Float.MAX_VALUE
        var i = 0
        while (i < pos.size) {
            val u = v.u(pos[i], pos[i + 1], pos[i + 2]); val w = v.v(pos[i], pos[i + 1], pos[i + 2])
            if (u < u0) u0 = u; if (u > u1) u1 = u; if (w < v0) v0 = w; if (w > v1) v1 = w
            i += 3
        }
        return floatArrayOf(u0, u1, v0, v1)
    }

    /** Ponto do objeto → frações (x, y) da imagem (y para baixo). */
    fun toImage(x: Float, y: Float, z: Float, img: ViewImage, ext: FloatArray, out: FloatArray): Boolean {
        val b = img.box ?: return false
        val du = max(1e-6f, ext[1] - ext[0]); val dv = max(1e-6f, ext[3] - ext[2])
        val u = img.def.u(x, y, z); val w = img.def.v(x, y, z)
        out[0] = b[0] + (u - ext[0]) / du * (b[2] - b[0])
        out[1] = b[3] - (w - ext[2]) / dv * (b[3] - b[1])
        return true
    }

    /** Silhueta da malha (pontos projetados) numa grade g × g, normalizada pela caixa e mantendo a proporção. */
    fun meshSilhouette(pos: FloatArray, v: ViewDef, g: Int): BooleanArray {
        val e = extent(pos, v)
        val s = max(e[1] - e[0], e[3] - e[2]).coerceAtLeast(1e-6f)
        val ox = (s - (e[1] - e[0])) / 2f; val oy = (s - (e[3] - e[2])) / 2f
        val out = BooleanArray(g * g)
        var i = 0
        while (i < pos.size) {
            val u = v.u(pos[i], pos[i + 1], pos[i + 2]); val w = v.v(pos[i], pos[i + 1], pos[i + 2])
            val gx = ((u - e[0] + ox) / s * (g - 1)).toInt().coerceIn(0, g - 1)
            val gy = (g - 1 - ((w - e[2] + oy) / s * (g - 1)).toInt()).coerceIn(0, g - 1)
            out[gy * g + gx] = true
            i += 3
        }
        return close(out, g)
    }

    /** Silhueta da máscara da imagem na mesma grade (pela caixa, mantendo a proporção). */
    fun maskSilhouette(img: ViewImage, g: Int): BooleanArray {
        val out = BooleanArray(g * g)
        val b = img.box ?: return out
        val bw = (b[2] - b[0]) * img.w; val bh = (b[3] - b[1]) * img.h
        val s = max(bw, bh).coerceAtLeast(1f)
        val ox = (s - bw) / 2f; val oy = (s - bh) / 2f
        for (gy in 0 until g) for (gx in 0 until g) {
            val px = b[0] * img.w - ox + (gx + 0.5f) / g * s
            val py = b[1] * img.h - oy + (gy + 0.5f) / g * s
            if (px < 0 || py < 0 || px >= img.w || py >= img.h) continue
            out[gy * g + gx] = img.inMask(px / img.w, py / img.h)
        }
        return out
    }

    /** Fecha buracos pequenos (os vértices são pontos soltos): dilata e depois erode 1 célula. */
    private fun close(a: BooleanArray, g: Int): BooleanArray {
        val d = BooleanArray(g * g)
        for (y in 0 until g) for (x in 0 until g) {
            var any = false
            for (dy in -1..1) for (dx in -1..1) { val xx = x + dx; val yy = y + dy; if (xx in 0 until g && yy in 0 until g && a[yy * g + xx]) any = true }
            d[y * g + x] = any
        }
        val e = BooleanArray(g * g)
        for (y in 0 until g) for (x in 0 until g) {
            var all = true
            for (dy in -1..1) for (dx in -1..1) { val xx = x + dx; val yy = y + dy; if (xx in 0 until g && yy in 0 until g && !d[yy * g + xx]) all = false }
            e[y * g + x] = all
        }
        return e
    }

    fun iou(a: BooleanArray, b: BooleanArray): Float {
        var i = 0; var u = 0
        for (k in a.indices) { if (a[k] && b[k]) i++; if (a[k] || b[k]) u++ }
        return if (u == 0) 0f else i.toFloat() / u
    }

    /** Gira os pontos (x, y, z intercalados) em volta de Y por um múltiplo de 90°. */
    fun rotateY(a: FloatArray, quarter: Int): FloatArray {
        val q = ((quarter % 4) + 4) % 4
        if (q == 0) return a
        val o = FloatArray(a.size)
        var i = 0
        while (i < a.size) {
            val x = a[i]; val z = a[i + 2]
            when (q) {
                1 -> { o[i] = z; o[i + 2] = -x }
                2 -> { o[i] = -x; o[i + 2] = -z }
                else -> { o[i] = -z; o[i + 2] = x }
            }
            o[i + 1] = a[i + 1]
            i += 3
        }
        return o
    }

    /**
     * Para qual lado a frente da malha está virada? Compara a silhueta da imagem da frente (e da lateral, se houver)
     * com a malha girada 0°, 90°, 180° e 270°. Devolve o número de quartos de volta e a nota (IoU médio).
     */
    fun alignYaw(pos: FloatArray, views: List<ViewImage>, g: Int = 48): Pair<Int, Float> {
        val use = views.filter { it.def.key in setOf("frente", "esquerda", "direita", "tras") && it.box != null }
        if (use.isEmpty()) return Pair(0, 0f)
        val masks = use.map { maskSilhouette(it, g) }
        var best = 0; var bestS = -1f
        for (q in 0..3) {
            val p = rotateY(pos, q)
            var s = 0f
            for ((k, img) in use.withIndex()) s += iou(meshSilhouette(p, img.def, g), masks[k])
            s /= use.size
            /* empate (objeto simétrico): fica o giro 0 (a frente do Hunyuan já é +Z) */
            if (s > bestS + 0.02f) { bestS = s; best = q }
        }
        return Pair(best, bestS)
    }

    /**
     * Cor de cada vértice pelas imagens: cada vista pinta as faces viradas para ela (peso pelo cosseno ao quadrado)
     * e só onde o ponto cai dentro do objeto na imagem. Sem vista nenhuma: cinza claro.
     */
    fun colors(pos: FloatArray, nor: FloatArray, views: List<ViewImage>): FloatArray {
        val exts = views.map { extent(pos, it.def) }
        val out = FloatArray(pos.size)
        val p = FloatArray(2)
        var i = 0
        while (i < pos.size) {
            var r = 0f; var gg = 0f; var b = 0f; var wsum = 0f
            for ((k, img) in views.withIndex()) {
                val d = img.def.dir
                val c = nor[i] * d[0] + nor[i + 1] * d[1] + nor[i + 2] * d[2]
                if (c <= 0.05f) continue
                if (!toImage(pos[i], pos[i + 1], pos[i + 2], img, exts[k], p)) continue
                /* a borda da silhueta mistura objeto e fundo: puxa a amostra 3% para dentro da caixa */
                val bx = img.box!!
                val ex = 0.03f * (bx[2] - bx[0]); val ey = 0.03f * (bx[3] - bx[1])
                p[0] = p[0].coerceIn(bx[0] + ex, bx[2] - ex); p[1] = p[1].coerceIn(bx[1] + ey, bx[3] - ey)
                if (p[0] < 0f || p[1] < 0f || p[0] >= 1f || p[1] >= 1f || !img.inMask(p[0], p[1], 1)) continue
                val col = img.color(p[0], p[1])
                val w = c * c
                r += col[0] * w; gg += col[1] * w; b += col[2] * w; wsum += w
            }
            if (wsum > 0f) { out[i] = r / wsum; out[i + 1] = gg / wsum; out[i + 2] = b / wsum }
            else { out[i] = 0.78f; out[i + 1] = 0.78f; out[i + 2] = 0.8f }
            i += 3
        }
        return out
    }

    class Carve(val removed: Int, val inside: Int, val iou: Float, val applied: Boolean, val why: String)

    /**
     * Corrige o volume pela silhueta de uma vista (cima ou baixo): o que fica FORA do objeto nessa imagem é tirado.
     * Só aplica se a imagem combina com a malha (IoU ≥ minIou) e se tiraria no máximo maxFrac do volume;
     * senão não mexe (e diz o motivo). field: res³, índice (i·res + j)·res + k, valor > 0 dentro.
     */
    fun carve(field: FloatArray, res: Int, meshPos: FloatArray, img: ViewImage, minIou: Float = 0.55f, maxFrac: Float = 0.25f, g: Int = 48): Carve {
        if (img.box == null) return Carve(0, 0, 0f, false, "a imagem de ${img.def.nome} não tem objeto")
        val score = iou(meshSilhouette(meshPos, img.def, g), maskSilhouette(img, g))
        if (score < minIou) return Carve(0, 0, score, false, String.format(java.util.Locale.US, "a vista de %s não combina com o modelo (%.0f%%)", img.def.nome, score * 100))
        val ext = extent(meshPos, img.def)
        val p = FloatArray(2)
        val kill = ArrayList<Int>()
        var inside = 0
        val step = 2f / (res - 1)
        for (i in 0 until res) for (j in 0 until res) for (k in 0 until res) {
            val q = (i * res + j) * res + k
            if (field[q] <= 0f) continue
            inside++
            val x = -1f + i * step; val y = -1f + j * step; val z = -1f + k * step
            toImage(x, y, z, img, ext, p)
            if (p[0] < -0.02f || p[1] < -0.02f || p[0] > 1.02f || p[1] > 1.02f || !img.inMask(p[0].coerceIn(0f, 0.999f), p[1].coerceIn(0f, 0.999f), 2)) kill.add(q)
        }
        if (inside == 0) return Carve(0, 0, score, false, "volume vazio")
        if (kill.size > maxFrac * inside) return Carve(kill.size, inside, score, false,
            String.format(java.util.Locale.US, "a vista de %s tiraria %.0f%% do volume (demais); não mexi", img.def.nome, 100f * kill.size / inside))
        for (q in kill) field[q] = -1f
        return Carve(kill.size, inside, score, true, "")
    }
}
