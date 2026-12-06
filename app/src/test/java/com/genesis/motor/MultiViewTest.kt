package com.genesis.motor

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import kotlin.math.abs

/** v31: várias vistas do mesmo objeto — tudo com dados sintéticos (nenhuma rede, nenhuma imagem real). */
class MultiViewTest {

    // ───────── vistas ─────────

    @Test
    fun semIaFicamAsSeisVistasPadrao() {
        assertEquals(listOf("frente", "tras", "esquerda", "direita", "cima", "baixo"), Views.plan(null))
    }

    @Test
    fun iaPodeAcrescentarDiagonaisMasNuncaTirarAsObrigatorias() {
        val p = Views.plan(listOf("front", "frente-esquerda", "Top", "tras-direita", "lixo", 3))
        assertEquals(listOf("frente", "tras", "esquerda", "direita", "frente-esquerda", "tras-direita", "cima", "baixo"), p)
    }

    @Test
    fun nomesEmPortuguesEInglesSaoAceitos() {
        assertEquals("tras", Views.normKey("Trás"))
        assertEquals("esquerda", Views.normKey("lateral esquerda"))
        assertEquals("direita", Views.normKey("right side"))
        assertEquals("frente-direita", Views.normKey("front right"))
        assertEquals("baixo", Views.normKey("bottom"))
        assertNull(Views.normKey("diagonal maluca"))
    }

    @Test
    fun eixosDasVistasSaoCoerentes() {
        val f = Views.ALL["frente"]!!; val e = Views.ALL["esquerda"]!!; val d = Views.ALL["direita"]!!; val c = Views.ALL["cima"]!!
        /* de frente, a direita da imagem é +X */
        assertEquals(1f, f.u(1f, 0f, 0f), 1e-5f)
        /* da esquerda (câmera em -X), a frente do objeto (+Z) fica à direita da imagem */
        assertEquals(1f, e.u(0f, 0f, 1f), 1e-5f)
        /* da direita (câmera em +X), a frente fica à esquerda */
        assertEquals(-1f, d.u(0f, 0f, 1f), 1e-5f)
        /* de cima, a frente fica embaixo na imagem (v negativo) */
        assertEquals(-1f, c.v(0f, 0f, 1f), 1e-5f)
    }

    @Test
    fun promptDasVistasPedeOMesmoObjeto() {
        val p = FluxPrompts.viewPrompt("a red ceramic mug with a thick handle", Views.ALL["esquerda"]!!)
        assertTrue(p.contains("exact same object as in the reference image"))
        assertTrue(p.contains("left side"))
        assertTrue(p.contains("front of the object now points to the right"))
        assertTrue(p.contains("a red ceramic mug"))
        assertTrue(p.contains("plain pure white background"))
    }

    @Test
    fun planoDaIaEhLidoEConferido() {
        val t = "<think>…</think>{\"prompt\":\"a wooden hexagonal box\",\"partes_obrigatorias\":[\"lid\",\"hinge\"],\"vistas\":[\"frente\",\"frente-direita\",\"cima\"]}"
        val p = FluxPrompts.parseMv(t)
        assertNotNull(p)
        assertEquals("a wooden hexagonal box", p!!.desc)
        assertEquals(listOf("lid", "hinge"), p.parts)
        assertTrue("frente-direita" in p.views && "baixo" in p.views && "tras" in p.views)
        assertNull(FluxPrompts.parseMv("{\"vistas\":[\"frente\"]}"))
        assertTrue(FluxPrompts.mvFront(p).contains("straight from the front"))
    }

    // ───────── malha e imagens sintéticas ─────────

    /** Caixa (pontos na superfície) com largura em X, altura em Y e profundidade em Z. */
    private fun box(w: Float, h: Float, d: Float, n: Int = 14): FloatArray {
        val pts = ArrayList<Float>()
        for (i in 0..n) for (j in 0..n) for (k in 0..n) {
            if (i != 0 && i != n && j != 0 && j != n && k != 0 && k != n) continue
            pts.add(-w / 2 + w * i / n); pts.add(-h / 2 + h * j / n); pts.add(-d / 2 + d * k / n)
        }
        return pts.toFloatArray()
    }

    /** Imagem 100×100 com o objeto onde inside(fx, fy) (frações da imagem); cor uniforme. */
    private fun view(key: String, color: Int = 0xFFFF0000.toInt(), inside: (Float, Float) -> Boolean): ViewImage {
        val W = 100; val H = 100; val M = 50
        val argb = IntArray(W * H) { 0xFFFFFFFF.toInt() }
        val mask = FloatArray(M * M)
        for (y in 0 until H) for (x in 0 until W) if (inside((x + 0.5f) / W, (y + 0.5f) / H)) argb[y * W + x] = color
        for (y in 0 until M) for (x in 0 until M) if (inside((x + 0.5f) / M, (y + 0.5f) / M)) mask[y * M + x] = 1f
        return ViewImage(Views.ALL[key]!!, W, H, argb, mask, M, M)
    }

    /** Retângulo de objeto (fw × fh em frações), centrado. */
    private fun rectView(key: String, fw: Float, fh: Float, color: Int = 0xFFFF0000.toInt()) =
        view(key, color) { fx, fy -> abs(fx - 0.5f) <= fw / 2 && abs(fy - 0.5f) <= fh / 2 }

    @Test
    fun descobreParaOndeAFrenteEstaVirada() {
        /* objeto largo (X = 1,6) e raso (Z = 0,4): de frente aparece largo; de lado, estreito */
        val pos = box(1.6f, 0.8f, 0.4f)
        val front = rectView("frente", 0.8f, 0.4f)
        val side = rectView("esquerda", 0.2f, 0.4f)
        assertEquals(0, ViewProject.alignYaw(pos, listOf(front, side)).first)
        /* a mesma malha girada 90°: a frente agora está em X; o alinhamento devolve o giro que corrige */
        val turned = ViewProject.rotateY(pos, 1)
        val (q, score) = ViewProject.alignYaw(turned, listOf(front, side))
        assertTrue("giro $q", q == 1 || q == 3)
        assertTrue("nota $score", score > 0.6f)
    }

    @Test
    fun girarQuatroVezesVoltaAoComeco() {
        val p = floatArrayOf(1f, 2f, 3f, -4f, 5f, 6f)
        val r = ViewProject.rotateY(ViewProject.rotateY(ViewProject.rotateY(ViewProject.rotateY(p, 1), 1), 1), 1)
        for (i in p.indices) assertEquals(p[i], r[i], 1e-6f)
    }

    @Test
    fun coresVemDaVistaQueOlhaParaAFace() {
        val pos = floatArrayOf(0f, 0f, 0.2f, 0f, 0f, -0.2f, 0f, 0.5f, 0f, 0.7f, 0f, 0f)
        val nor = floatArrayOf(0f, 0f, 1f, 0f, 0f, -1f, 0f, 1f, 0f, 0f, 0f, 0f)
        val front = rectView("frente", 0.8f, 0.6f, 0xFFFF0000.toInt())
        val back = rectView("tras", 0.8f, 0.6f, 0xFF0000FF.toInt())
        val top = rectView("cima", 0.8f, 0.6f, 0xFF00FF00.toInt())
        val c = ViewProject.colors(pos, nor, listOf(front, back, top))
        assertEquals(1f, c[0], 0.01f); assertEquals(0f, c[2], 0.01f)          // virado para a frente: vermelho
        assertEquals(1f, c[5], 0.01f); assertEquals(0f, c[3], 0.01f)          // para trás: azul
        assertEquals(1f, c[7], 0.01f)                                          // para cima: verde
        assertEquals(0.78f, c[9], 0.01f)                                       // sem normal: cinza
    }

    private fun solidField(res: Int, inside: (Float, Float, Float) -> Boolean): FloatArray {
        val f = FloatArray(res * res * res) { -1f }
        val s = 2f / (res - 1)
        for (i in 0 until res) for (j in 0 until res) for (k in 0 until res)
            if (inside(-1f + i * s, -1f + j * s, -1f + k * s)) f[(i * res + j) * res + k] = 1f
        return f
    }

    @Test
    fun cimaTiraOQueSobraForaDaSilhueta() {
        /* volume: caixa 1,6 × 0,8 × 1,2 (cantos retos); vista de cima: o objeto é oval (como uma travessa) */
        val res = 40
        val field = solidField(res) { x, y, z -> abs(x) <= 0.8f && abs(y) <= 0.4f && abs(z) <= 0.6f }
        val pos = box(1.6f, 0.8f, 1.2f)
        val top = view("cima") { fx, fy -> val dx = (fx - 0.5f) / 0.4f; val dy = (fy - 0.5f) / 0.3f; dx * dx + dy * dy <= 1f }
        val r = ViewProject.carve(field, res, pos, top)
        assertTrue(r.why, r.applied)
        assertTrue("tirou ${r.removed}", r.removed > 0.05f * r.inside)
        assertTrue(r.removed < 0.25f * r.inside)
        /* o canto da caixa saiu; o centro ficou */
        val s = 2f / (res - 1)
        fun at(x: Float, y: Float, z: Float) = field[(Math.round((x + 1f) / s) * res + Math.round((y + 1f) / s)) * res + Math.round((z + 1f) / s)]
        assertTrue(at(0.78f, 0f, 0.58f) < 0f)
        assertTrue(at(0f, 0f, 0f) > 0f)
    }

    @Test
    fun vistaQueNaoCombinaNaoMexeNoVolume() {
        val res = 30
        val field = solidField(res) { x, y, z -> abs(x) <= 0.8f && abs(y) <= 0.4f && abs(z) <= 0.6f }
        val copy = field.copyOf()
        val pos = box(1.6f, 0.8f, 1.2f)
        /* de cima o objeto aparece como uma tira fininha: não combina (ou tiraria demais) */
        val bad = rectView("cima", 0.9f, 0.08f)
        val r = ViewProject.carve(field, res, pos, bad)
        assertFalse(r.applied)
        assertTrue(field.contentEquals(copy))
    }

    @Test
    fun imagemSemObjetoNaoEhUsada() {
        val empty = ViewImage(Views.ALL["baixo"]!!, 10, 10, IntArray(100), FloatArray(25), 5, 5)
        assertNull(empty.box)
        val field = FloatArray(8 * 8 * 8) { 1f }
        assertFalse(ViewProject.carve(field, 8, box(1f, 1f, 1f), empty).applied)
    }
}
