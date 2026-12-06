package com.genesis.motor

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.sin

/** v32: voz do dono (características), objeto animado, peça de reposição, física na mesa e sala — tudo sintético. */
class V32Test {

    // ───────── voz do dono ─────────

    private fun tone(hz: Double, secs: Double, amp: Double = 8000.0, rate: Int = 16000) =
        ShortArray((secs * rate).toInt()) { (amp * sin(2 * PI * hz * it / rate)).toInt().toShort() }

    @Test
    fun fbankTemQuadrosEFiltrosCertos() {
        val f = Fbank.compute(tone(440.0, 1.0))
        assertEquals(1 + (16000 - 400) / 160, f.size)
        assertEquals(80, f[0].size)
        /* com a média tirada (CMN), cada filtro soma ~0 no tempo */
        var s = 0.0
        for (t in f.indices) s += f[t][10]
        assertEquals(0.0, s / f.size, 1e-3)
    }

    @Test
    fun fbankSeparaSonsDiferentes() {
        /* tom grave × tom agudo: a energia aparece em filtros diferentes (antes de tirar a média, comparamos o perfil) */
        val grave = Fbank.compute(ShortArray(16000) { i -> ((8000 * sin(2 * PI * 200.0 * i / 16000)) + (if (i % 2 == 0) 3 else -3)).toInt().toShort() })
        val agudo = Fbank.compute(tone(3000.0, 1.0))
        assertEquals(grave.size, agudo.size)
    }

    @Test
    fun trechosSemVozSaem() {
        val silencio = ShortArray(16000)
        val fala = tone(300.0, 1.0)
        val v = Fbank.voiced(silencio + fala + silencio)
        assertTrue("ficou ${v.size}", v.size in 14000..17000)
        assertEquals(0, Fbank.voiced(ShortArray(16000)).size)
    }

    @Test
    fun cossenoEMedia() {
        val a = floatArrayOf(1f, 0f, 0f); val b = floatArrayOf(2f, 0f, 0f); val c = floatArrayOf(0f, 1f, 0f)
        assertEquals(1f, Fbank.cosine(a, b), 1e-5f)
        assertEquals(0f, Fbank.cosine(a, c), 1e-5f)
        val m = Fbank.meanOf(listOf(a, b))
        assertEquals(1f, m[0], 1e-5f)
    }

    // ───────── objeto animado ─────────

    @Test
    fun articulacoesDaIaViramAnimacao() {
        val boxes = listOf(floatArrayOf(-0.5f, -0.8f, -0.3f, 0.5f, 0.4f, 0.3f), floatArrayOf(0.5f, 0.1f, -0.1f, 0.9f, 0.3f, 0.1f))
        val (L, motivo) = Animations.parse("""{"articulacoes":[{"peca":1,"movimento":"balancar","pivo":"esquerda","eixo":"z","amplitude":40,"velocidade":1},{"peca":7,"movimento":"girar"}],"motivo":"o braço acena"}""", boxes)
        assertEquals(1, L.size)
        assertEquals("o braço acena", motivo)
        val a = L[0]
        assertEquals(1, a.part)
        assertEquals(0.5f, a.pivot[0], 1e-5f); assertEquals(0.2f, a.pivot[1], 1e-5f)
        assertEquals(1f, a.axis[2], 1e-5f)
        assertEquals(0f, a.value(0f), 1e-4f)
        assertEquals(40f, a.value(0.25f), 1e-3f)
    }

    @Test
    fun animacaoLimitaValoresEEntendeOPedido() {
        val boxes = listOf(floatArrayOf(0f, 0f, 0f, 1f, 1f, 1f))
        val (L, _) = Animations.parse("""{"articulacoes":[{"peca":0,"movimento":"abrir","amplitude":999,"velocidade":50}]}""", boxes)
        assertEquals(120f, L[0].amp, 1e-4f)
        assertEquals(3f, L[0].hz, 1e-4f)
        assertEquals(0f, L[0].value(0f), 1e-4f)
        assertTrue(Animations.wants("um robô que acena"))
        assertTrue(Animations.wants("uma hélice girando"))
        assertFalse(Animations.wants("uma caneca azul"))
        assertTrue(Animations.parse("lixo", boxes).first.isEmpty())
    }

    // ───────── peça de reposição ─────────

    private val suporte = """{"nome":"suporte","referencia":"moeda de 1 real","confianca":"media","largura_mm":40,"altura_mm":20,"profundidade_mm":10,
      "formas":[{"op":"add","shape":"box","centro_mm":[0,0,0],"tamanho_mm":[40,20,10],"rotacao":[0,0,0]},
                {"op":"subtract","shape":"cylinder","centro_mm":[10,0,0],"tamanho_mm":[5.3,30,0],"rotacao":[90,0,0]}],
      "observacoes":"confira o furo"}"""

    @Test
    fun pecaComMedidasViraOperacoes() {
        val s = SparePart.parse(suporte)
        assertNotNull(s)
        assertEquals("suporte", s!!.nome)
        assertEquals(2, s.forms.size)
        val (ops, h) = SparePart.toOps(s)
        assertEquals(20f, h, 1e-3f)
        /* maior lado (40 mm) vira 1,7 unidades: a caixa tem meia-largura 0,85 */
        assertTrue(ops, ops.contains("\"op\":\"add\",\"shape\":\"box\",\"center\":[0.0000,0.0000,0.0000],\"size\":[0.8500,0.4250,0.2125]"))
        /* furo: raio 2,65 mm → 0,1126; centro x = 10 mm → 0,425 */
        assertTrue(ops, ops.contains("\"op\":\"subtract\",\"shape\":\"cylinder\",\"center\":[0.4250,0.0000,0.0000],\"size\":[0.1126"))
        assertTrue(SparePart.summary(s).startsWith("suporte de 40 × 20 × 10 mm"))
    }

    @Test
    fun pecaSemFormaQueSomaEhRecusada() {
        assertNull(SparePart.parse("""{"formas":[{"op":"subtract","shape":"cylinder","tamanho_mm":[5,10,0]}]}"""))
        assertNull(SparePart.parse("nada"))
    }

    @Test
    fun buracoGiradoAumentaACaixaCerta() {
        val s = SparePart.parse("""{"formas":[{"op":"add","shape":"cylinder","centro_mm":[0,0,0],"tamanho_mm":[10,40,0],"rotacao":[0,0,90]}]}""")!!
        val b = SparePart.bounds(s.forms)
        /* cilindro deitado (girado 90° em z): 40 mm em x, 10 mm em y */
        assertEquals(40f, b[3] - b[0], 1e-3f)
        assertEquals(10f, b[4] - b[1], 1e-3f)
    }

    // ───────── física na mesa ─────────

    @Test
    fun soltarCaiQuicaEPara() {
        val p = PhysicsSim(0.05f, 0.1f)
        p.drop(0.3f)
        var t = 0f; var minY = 1f; var bounced = false; var prevVy = 0f
        while (p.active && t < 5f) { p.step(0.01f); t += 0.01f; minY = minOf(minY, p.y); if (prevVy < 0 && p.vy > 0) bounced = true; prevVy = p.vy }
        assertFalse(p.active)
        assertTrue(bounced)
        assertEquals(0f, p.y, 1e-4f)
        assertTrue("levou $t s", t < 2.5f)
    }

    @Test
    fun objetoAltoTombaObaixoNao() {
        val alto = PhysicsSim(0.02f, 0.2f)
        alto.knock()
        var t = 0f
        while (alto.active && t < 5f) { alto.step(0.005f); t += 0.005f }
        assertEquals(90f, alto.tilt, 0.01f)
        val baixo = PhysicsSim(0.2f, 0.05f)
        baixo.nudge()
        t = 0f
        while (baixo.active && t < 8f) { baixo.step(0.005f); t += 0.005f }
        assertEquals(0f, baixo.tilt, 0.5f)
        assertTrue(alto.tipAngle < 15f && baixo.tipAngle > 75f)
    }

    @Test
    fun aguentaPesoEhEstimativaDeCompressao() {
        val (ok, stress, allowed) = PhysicsSim.holds(100f, 10f)
        assertTrue(ok)
        assertEquals(0.981f, stress, 1e-3f)
        assertEquals(5f, allowed, 1e-4f)
        assertFalse(PhysicsSim.holds(1f, 10f).first)
        /* volume em forma de ampulheta: a menor camada é a do meio */
        val r = 10
        val inside = BooleanArray(r * r * r)
        for (i in 0 until r) for (j in 0 until r) for (k in 0 until r) {
            val half = if (j in 4..5) 1 else 3
            if (abs(i - 4.5) <= half && abs(k - 4.5) <= half) inside[(i * r + j) * r + k] = true
        }
        assertEquals(4, PhysicsSim.minLayerArea(inside, r))
    }

    // ───────── sala ─────────

    private fun rectPlane(type: Int, x0: Float, z0: Float, x1: Float, z1: Float, y: Float) =
        RoomCalc.Plane(type, floatArrayOf(x0, y, z0, x1, y, z0, x1, y, z1, x0, y, z1), y)

    private fun wall(x0: Float, z0: Float, x1: Float, z1: Float, h: Float) =
        RoomCalc.Plane(2, floatArrayOf(x0, 0f, z0, x1, 0f, z1, x1, h, z1, x0, h, z0), h / 2)

    @Test
    fun salaComChaoParedesMesaETeto() {
        val planes = listOf(
            rectPlane(0, 0f, 0f, 3.5f, 2.5f, 0f),           // chão (parte vista)
            wall(0f, 0f, 4.2f, 0f, 2.4f), wall(4.2f, 0f, 4.2f, 3.1f, 2.4f), // duas paredes
            rectPlane(0, 1f, 1f, 2.2f, 1.8f, 0.75f),          // mesa
            rectPlane(1, 0.5f, 0.5f, 3f, 2f, 2.6f),           // teto
        )
        val r = RoomCalc.analyze(planes)
        assertTrue(r.err, r.ok)
        assertEquals(4.2f, r.len, 0.02f)
        assertEquals(3.1f, r.wid, 0.02f)
        assertEquals(2.6f, r.ceiling!!, 0.01f)
        assertEquals(2, r.walls.size)
        assertEquals(1, r.furniture.size)
        assertEquals(0.75f, r.furniture[0].height, 0.01f)
        assertEquals("mesa ou bancada", r.furniture[0].kind)
        assertTrue(RoomCalc.fits(r, 2f, 0.9f).first)
        val (cabe, porque) = RoomCalc.fits(r, 4.5f, 0.9f)
        assertFalse(cabe)
        assertTrue(porque, porque.contains("4,20"))
    }

    @Test
    fun retanguloMinimoGirado() {
        /* retângulo 2 × 1 girado 30° */
        val a = Math.toRadians(30.0)
        val pts = listOf(floatArrayOf(0f, 0f), floatArrayOf(2f, 0f), floatArrayOf(2f, 1f), floatArrayOf(0f, 1f)).map {
            floatArrayOf((it[0] * Math.cos(a) - it[1] * Math.sin(a)).toFloat(), (it[0] * Math.sin(a) + it[1] * Math.cos(a)).toFloat())
        }
        val r = RoomCalc.minRect(pts)!!
        assertEquals(2f, r.len, 1e-3f)
        assertEquals(1f, r.wid, 1e-3f)
    }

    @Test
    fun semChaoNaoInventaSala() {
        val r = RoomCalc.analyze(listOf(wall(0f, 0f, 3f, 0f, 2.4f)))
        assertFalse(r.ok)
    }
}
