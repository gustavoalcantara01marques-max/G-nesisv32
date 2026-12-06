package com.genesis.motor

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** Conferência de bordas, área e objetos com máscaras sintéticas. */
class ImageCheckTest {
    private val n = 200

    private fun mask(vararg rects: IntArray): FloatArray {
        val m = FloatArray(n * n)
        for (r in rects) for (y in r[1] until r[3]) for (x in r[0] until r[2]) m[y * n + x] = 0.97f
        return m
    }

    private fun rect(x0: Int, y0: Int, x1: Int, y1: Int) = intArrayOf(x0, y0, x1, y1)

    @Test
    fun objetoInteiroAprovado() {
        val v = ImageCheck.check(mask(rect(25, 25, 175, 175)), n, n)
        assertTrue(v.summary(), v.ok)
        assertEquals(1, v.blobs)
        assertTrue(v.score >= 80f)
    }

    @Test
    fun cortadoEmCadaBorda() {
        val casos = mapOf(
            "esquerda" to rect(0, 40, 140, 160),
            "direita" to rect(60, 40, 200, 160),
            "de cima" to rect(40, 0, 160, 140),
            "de baixo" to rect(40, 60, 160, 200),
        )
        for ((lado, r) in casos) {
            val v = ImageCheck.check(mask(r), n, n)
            assertFalse(lado, v.ok)
            assertTrue(v.reasons.toString(), v.reasons.any { it.contains("cortado") && it.contains(lado) })
        }
    }

    @Test
    fun margemDe2PorCentoReprova() {
        // 4 px de 200 = 2% (< 3%)
        val v = ImageCheck.check(mask(rect(4, 30, 170, 170)), n, n)
        assertFalse(v.ok)
        val w = ImageCheck.check(mask(rect(7, 30, 170, 170)), n, n)
        assertTrue(w.summary(), w.ok)
    }

    @Test
    fun pequenoDemais() {
        val v = ImageCheck.check(mask(rect(80, 80, 120, 120)), n, n)
        assertFalse(v.ok)
        assertTrue(v.reasons.any { it.contains("pequeno demais") })
    }

    @Test
    fun grandeDemais() {
        val m = FloatArray(n * n) { 0.9f }
        for (i in 0 until n) { m[i] = 0f; m[(n - 1) * n + i] = 0f; m[i * n] = 0f; m[i * n + n - 1] = 0f }
        val v = ImageCheck.check(m, n, n)
        assertFalse(v.ok)
        assertTrue(v.reasons.any { it.contains("grande demais") })
    }

    @Test
    fun doisObjetosGrandes() {
        val v = ImageCheck.check(mask(rect(20, 60, 90, 140), rect(110, 60, 180, 140)), n, n)
        assertFalse(v.ok)
        assertEquals(2, v.blobs)
    }

    @Test
    fun ruidoPequenoNaoContaComoOutroObjeto() {
        val v = ImageCheck.check(mask(rect(30, 30, 170, 170), rect(185, 100, 187, 102)), n, n)
        assertEquals(1, v.blobs)
    }

    @Test
    fun imagemVazia() {
        val v = ImageCheck.check(FloatArray(n * n), n, n)
        assertFalse(v.ok)
    }

    @Test
    fun escolhaSemGroqPrefereAprovadaComTamanhoCerto() {
        val a = ImageCheck.check(mask(rect(60, 60, 140, 140)), n, n)     // aprovada, 40%
        val b = ImageCheck.check(mask(rect(20, 20, 180, 180)), n, n)     // aprovada, 80%
        val c = ImageCheck.check(mask(rect(0, 10, 190, 190)), n, n)      // cortada
        assertEquals(1, ImageCheck.bestIndex(listOf(a, b, c)))
        // só reprovadas: a menos ruim
        val d = ImageCheck.check(mask(rect(0, 30, 150, 170)), n, n)
        val e = ImageCheck.check(mask(rect(90, 90, 100, 100)), n, n)
        assertEquals(0, ImageCheck.bestIndex(listOf(d, e)))
    }
}
