package com.genesis.motor

import android.content.Context
import org.json.JSONObject
import java.util.Locale
import kotlin.math.abs
import kotlin.math.exp
import kotlin.math.max
import kotlin.math.min

/** A tela de RA quer saber quando uma peça foi tocada (nome para mostrar e falar). */
fun interface ArPickListener {
    fun picked(index: Int, name: String)
}

/**
 * O visual do Gênesis dentro da realidade aumentada do app (camada ArLayer atrás do HUD, com ARCore): o pedestal com os anéis
 * de luz, o feixe do projetor, as partículas e o modelo (normal ou holograma, montado ou explodido) presos na mesa.
 * v11: tocar numa peça (nome falado, “junte com a 2”, “esconda essa”), medidas reais (“deixe com 10 cm”, com régua),
 * vários modelos na mesa (“ponha a caneca ao lado do vaso”), oclusão pela profundidade e posicionamento automático.
 * A tela de RA cuida da câmera, das superfícies, do toque, da âncora e da gravação; aqui ficam o desenho e os comandos.
 */
object GenesisAr : Engine.Listener {
    @JvmStatic @Volatile var on = false
        private set
    @JvmStatic @Volatile var hologram = true
    @JvmStatic @Volatile var exploded = false
    @JvmStatic @Volatile var pyramid = false
    @JvmStatic @Volatile var spin = true
    /** Metros por unidade da cena (o pedestal tem ~2,6 unidades de largura: 0,1 = ~26 cm). */
    @JvmStatic @Volatile var baseScale = 0.1f
    @JvmStatic @Volatile var replaceReq = false
    @JvmStatic @Volatile var closeReq = false
    /** Põe o pedestal sozinho na primeira mesa encontrada (fluxo “crie … e mostre na mesa”). */
    @JvmStatic @Volatile var autoPlace = false
    /** Esconde o holograma atrás de objetos reais (profundidade do ARCore). */
    @JvmStatic @Volatile var occlusion = true
    /** Peça escolhida pelo toque (-1 = nenhuma). */
    @JvmStatic @Volatile var selected = -1
    /** Altura real pedida (“deixe com 10 cm”), em metros; 0 = livre. */
    @JvmStatic @Volatile var realHeightM = 0f
        private set
    /** v32: altura real que o PRÓXIMO modelo deve ter (peça de reposição medida); aplicada quando ele aparece. */
    @JvmStatic @Volatile var pendingRealM = 0f
    /** Pedido para a tela de RA zerar a pinça (depois de uma medida real). */
    @JvmStatic @Volatile var scaleResetReq = false
    /** Gravação da RA: pedidos para a tela (que é quem grava, na linha do OpenGL). */
    @JvmStatic @Volatile var recordReq = 0  // 1 = começar, -1 = parar
    @JvmStatic @Volatile var recording = false
    @JvmStatic @Volatile var recordSecs = 30

    @Volatile private var hidden: Set<Int> = emptySet()
    /* v32: física na mesa */
    @Volatile private var phys: PhysicsSim? = null
    @Volatile private var physHalfW = 0f
    @Volatile private var lastScale = 0.1f

    /**
     * Física: "soltar" (cai de 30 cm), "derrubar" (tomba), "empurrar" (leve), "parar"; "peso:<kg>" (aguenta?).
     * Devolve "ok", "sem", ou o JSON do peso.
     */
    @JvmStatic
    fun physics(cmd: String): String {
        val mesh = shownMesh ?: Engine.mesh ?: return "sem"
        val b = Animations.boxOf(mesh.positions)
        val hModel = (b[4] - b[1]).coerceAtLeast(1e-4f)
        val wModel = max(b[3] - b[0], b[5] - b[2])
        if (cmd.startsWith("peso:")) {
            val kg = cmd.substringAfter(':').toFloatOrNull() ?: return "sem"
            val v = NativeMesh.voxelize(mesh.positions, mesh.indices, 64) ?: return "sem"
            val inside = BooleanArray(v.size) { v[it] > 0f }
            val cells = PhysicsSim.minLayerArea(inside, 64)
            val realMm = (if (realHeightM > 0f) realHeightM * 1000f else Settings.prefs(Engine.app).getFloat("stlHeight", 100f))
            val cellMm = realMm / (hModel * 63f / 2f)
            val area = cells * cellMm * cellMm
            val (ok, stress, allowed) = PhysicsSim.holds(area, kg)
            return org.json.JSONObject().put("ok", ok).put("areaMm2", area.toDouble()).put("tensao", stress.toDouble())
                .put("limite", allowed.toDouble()).put("alturaMm", realMm.toDouble()).toString()
        }
        if (!on) return "fechado"
        val sceneH = renderer.sceneHeight.coerceAtLeast(1e-4f)
        physHalfW = sceneH * (wModel / hModel) / 2f
        val sc = lastScale
        val sim = phys ?: PhysicsSim(physHalfW * sc, sceneH * sc)
        when (cmd) {
            "soltar" -> sim.drop()
            "derrubar" -> sim.knock()
            "empurrar" -> sim.nudge()
            "parar" -> { phys = null; return "ok" }
            else -> return "?"
        }
        phys = sim
        return "ok:" + String.format(java.util.Locale.US, "%.0f", sim.tipAngle)
    }

    /** v32: articulações animadas do modelo principal. */
    @JvmStatic @Volatile var anim: List<PartAnim> = emptyList()
    @Volatile private var pickX = -1f
    @Volatile private var pickY = -1f
    @Volatile private var pickListener: ArPickListener? = null

    private val renderer = HoloRenderer()
    private val st = FrameState()
    private var t0 = System.nanoTime()
    private var lastNs = 0L
    private var explodeCur = 0f
    private var energy = 0f
    private var modeTo = 1
    private var modeFrom = 1
    private var modeCut = 1f
    private var reveal = 1f
    private var yaw = 205f
    @Volatile private var yawVel = 0f
    @Volatile private var shownMesh: MeshData? = null
    @Volatile private var shownParts: List<PartMesh>? = null
    @Volatile private var newMesh = false
    @Volatile private var wantExplode = false
    @Volatile private var glReady = false
    /** régua: base e topo do modelo no mundo (x,y,z de cada ponta), válida se rulerOk */
    @JvmStatic val ruler = FloatArray(6)
    @JvmStatic @Volatile var rulerOk = false
        private set

    // ───────── vários modelos na mesa ─────────
    private class Extra(val label: String, val set: ModelSet, val sceneHeight: Float) {
        var renderer: HoloRenderer? = null
        var dx = 0f
        val st = FrameState()
    }
    private val companions = java.util.concurrent.CopyOnWriteArrayList<Extra>()

    @JvmStatic
    fun loadPrefs(ctx: Context) {
        val p = Settings.prefs(ctx)
        baseScale = p.getFloat("arScale", 0.1f).coerceIn(0.02f, 1f)
        hologram = p.getBoolean("arHolo", true)
        spin = p.getBoolean("arSpin", true)
        occlusion = p.getBoolean("arOcclusion", true)
        recordSecs = p.getInt("videoSecs", 8).let { if (it < 10) 30 else it }.coerceIn(10, 120)
    }

    @JvmStatic
    fun begin(ctx: Context) {
        Engine.init(ctx)
        loadPrefs(ctx)
        on = true
        closeReq = false
        replaceReq = false
        pyramid = false
        selected = -1
        hidden = emptySet()
        phys = null
        Engine.removeListener(this)
        Engine.addListener(this)
        shownMesh = null
        shownParts = null
        sync()
    }

    @JvmStatic
    fun end() {
        on = false
        phys = null
        anim = emptyList()
        pyramid = false
        glReady = false
        autoPlace = false
        recordReq = 0
        pickListener = null
        for (c in companions) c.renderer = null
        Engine.removeListener(this)
    }

    @JvmStatic
    fun glInit() {
        renderer.init()
        glReady = true
        shownMesh = null
        shownParts = null
        for (c in companions) c.renderer = null
        sync()
    }

    @JvmStatic
    fun setPickListener(l: ArPickListener?) { pickListener = l }

    override fun onLog(line: String) {}
    override fun onProgress(p: Float) {}
    override fun onState() = sync()

    private fun sync() {
        val m = Engine.mesh
        val parts = Engine.parts
        if (m !== shownMesh || parts !== shownParts) {
            newMesh = m !== shownMesh
            shownMesh = m
            shownParts = parts
            renderer.setModel(m?.let { ModelSet(it, parts.orEmpty()) })
            if (newMesh) { exploded = false; selected = -1; hidden = emptySet(); realHeightM = 0f; val p = pendingRealM; if (p > 0f) { pendingRealM = 0f; setRealHeight(p) } }
            else if (parts == null || selected >= parts.size) { selected = -1; hidden = emptySet() }
        }
        if (wantExplode && parts != null && !Engine.separating) {
            wantExplode = false
            exploded = parts.size >= 2
        }
    }

    @JvmStatic fun hasModel() = Engine.mesh != null
    @JvmStatic fun busy() = Engine.busy

    @JvmStatic
    fun title(): String {
        val l = Engine.modelLabel.ifBlank { Engine.request ?: "" }
        return when {
            Engine.busy -> Engine.title
            l.isNotBlank() -> l
            Engine.mesh != null -> "Modelo 3D"
            else -> "Sem modelo ainda"
        } + if (companions.isNotEmpty()) " + " + companions.joinToString(", ") { it.label } else ""
    }

    @JvmStatic
    fun statusLine(): String? {
        if (recording) return "⏺ Gravando a realidade aumentada… diga “pare de gravar”"
        if (Engine.busy) {
            val pr = Engine.pauseReason
            return if (pr != null) "${Engine.title} · $pr" else
                "${Engine.title} · ${(Engine.progress * 100).toInt()}%" + (Engine.remainingText()?.let { " · $it" } ?: "")
        }
        if (Engine.separating) return "Separando as peças…"
        if (Genesis.recording) return "Gravando o vídeo do holograma… ${Genesis.recPct}%"
        return null
    }

    @JvmStatic
    fun stateJson(): JSONObject = JSONObject().put("on", on).put("holo", hologram).put("exploded", exploded)
        .put("pyramid", pyramid).put("spin", spin).put("scale", baseScale.toDouble()).put("selected", selected)
        .put("selectedName", partName(selected)).put("hidden", hidden.size).put("realCm", (realHeightM * 100).toDouble())
        .put("heightCm", modelHeightCm(1f).toDouble()).put("recording", recording).put("occlusion", occlusion)
        .put("companions", org.json.JSONArray(companions.map { it.label }))

    @JvmStatic
    fun partName(i: Int): String = Engine.parts?.getOrNull(i)?.name ?: ""

    @JvmStatic
    fun turn(deg: Float) {
        yaw += deg
        yawVel = 0f
    }

    /** Altura do modelo na mesa (sem o pedestal), em cm. */
    @JvmStatic
    fun modelHeightCm(userScale: Float): Float = renderer.sceneHeight * baseScale * userScale * 100f

    /** “Deixe com 10 cm de altura”: muda a escala para o modelo (sem o pedestal) ter essa altura. */
    @JvmStatic
    fun setRealHeight(meters: Float): String {
        if (Engine.mesh == null) return "sem"
        val h = renderer.sceneHeight
        if (h <= 1e-4f) return "sem"
        val m = meters.coerceIn(0.01f, 3f)
        baseScale = (m / h).coerceIn(0.002f, 5f)
        realHeightM = m
        scaleResetReq = true
        return "ok"
    }

    /** O toque caiu no modelo? A tela chama com os pixels; a escolha acontece no próximo quadro. */
    @JvmStatic
    fun requestPick(x: Float, y: Float) { pickX = x; pickY = y }

    /**
     * Comandos (voz ou botões). Devolve uma frase curta do que aconteceu.
     */
    @JvmStatic
    fun cmd(c: String, v: Float): String {
        when (c) {
            "explodir" -> {
                if (Engine.mesh == null) return "sem"
                val p = Engine.parts
                return when {
                    p == null -> { wantExplode = true; Engine.separateParts(false); "separando" }
                    p.size < 2 -> "uma"
                    else -> { exploded = true; "ok:${p.size}" }
                }
            }
            "montar" -> { exploded = false; wantExplode = false }
            "holograma" -> hologram = true
            "normal" -> hologram = false
            "piramide" -> pyramid = true
            "sair-piramide" -> pyramid = false
            "girar" -> { spin = true; if (v != 0f) turn(v) }
            "parar" -> { spin = false; yawVel = 0f }
            "virar" -> turn(if (v != 0f) v else 90f)
            "reposicionar" -> replaceReq = true
            "maior" -> { baseScale = (baseScale * (if (v > 0f) v else 1.5f)).coerceIn(0.002f, 5f); realHeightM = 0f }
            "menor" -> { baseScale = (baseScale / (if (v > 0f) v else 1.5f)).coerceIn(0.002f, 5f); realHeightM = 0f }
            "tamanho" -> if (v > 0f) { baseScale = v.coerceIn(0.002f, 5f); realHeightM = 0f }
            "altura" -> return setRealHeight(v)
            "fechar" -> closeReq = true
            "oclusao" -> occlusion = v != 0f
            "selecionar" -> {
                val n = Engine.parts?.size ?: 0
                val i = v.toInt()
                if (i < 0 || i >= n) return "nao"
                selected = i
                return "ok:" + partName(i)
            }
            "esconder" -> {
                val i = if (v >= 0f) v.toInt() else selected
                val n = Engine.parts?.size ?: 0
                if (i < 0 || i >= n) return "nao"
                if (hidden.size + 1 >= n) return "ultima"
                hidden = hidden + i
                if (selected == i) selected = -1
                return "ok:" + partName(i)
            }
            "mostrar-pecas" -> { val k = hidden.size; hidden = emptySet(); return "ok:$k" }
            "desmarcar" -> selected = -1
            "gravar" -> { if (recording) return "ja"; recordReq = 1 }
            "parar-gravacao" -> { if (!recording) return "nao"; recordReq = -1 }
            "limpar-mesa" -> { val k = companions.size; companions.clear(); return "ok:$k" }
            "posicionar-auto" -> { autoPlace = true; if (!on) return "fechada" }
            else -> return "?"
        }
        return "ok"
    }

    /** Põe outro modelo da galeria ao lado do atual (carrega fora da linha do OpenGL). */
    @JvmStatic
    fun addCompanion(label: String, mesh: MeshData, parts: List<PartMesh>?): String {
        if (companions.size >= 4) return "cheio"
        val set = ModelSet(mesh, emptyList())
        var lo = Float.MAX_VALUE; var hi = -Float.MAX_VALUE
        var xlo = Float.MAX_VALUE; var xhi = -Float.MAX_VALUE
        for (k in 0 until mesh.vertexCount) {
            val y = mesh.positions[3 * k + 1]; lo = min(lo, y); hi = max(hi, y)
            val x = mesh.positions[3 * k]; xlo = min(xlo, x); xhi = max(xhi, x)
        }
        companions.add(Extra(label, set, hi - lo))
        return "ok"
    }

    @JvmStatic
    fun removeCompanion(query: String): String {
        val q = query.lowercase(Locale.ROOT)
        val c = companions.firstOrNull { it.label.lowercase(Locale.ROOT).contains(q) || q.contains(it.label.lowercase(Locale.ROOT)) } ?: return "nao"
        companions.remove(c)
        return "ok:" + c.label
    }

    @JvmStatic fun companionLabels(): List<String> = companions.map { it.label }

    /** Desenha um quadro (linha do OpenGL da tela de RA). world: âncora + giro do usuário, sem escala. */
    @JvmStatic
    fun draw(w: Int, h: Int, view: FloatArray, proj: FloatArray, world: FloatArray, userScale: Float) {
        if (!glReady) return
        val now = System.nanoTime()
        if (lastNs == 0L) lastNs = now
        val dt = ((now - lastNs) / 1e9f).coerceIn(0f, 0.1f)
        lastNs = now
        if (newMesh) { newMesh = false; reveal = 0f }
        val gen = Engine.busy && Engine.title != "Testando precisões"
        energy += ((if (gen) 1f else 0f) - energy) * min(1f, dt * 2.5f)
        val want = if (gen || hologram) 1 else 0
        if (want != modeTo) { modeFrom = modeTo; modeTo = want; modeCut = 0f }
        if (modeCut < 1f) modeCut = min(1f, modeCut + dt / 0.9f)
        if (reveal < 1f) reveal = min(1f, reveal + dt / 1.4f)
        val target = if (exploded) 1f else 0f
        explodeCur += (target - explodeCur) * min(1f, dt * 5f)
        if (abs(target - explodeCur) < 0.002f) explodeCur = target
        if (spin && selected < 0) yaw += dt * (if (gen) 26f else 12f)
        yaw += yawVel * dt
        yawVel *= exp(-dt * 3f)
        st.time = (now - t0) / 1e9f
        st.yaw = yaw
        st.pitch = 12f
        st.zoom = 1f
        st.modeFrom = modeFrom
        st.modeTo = modeTo
        st.modeCut = modeCut
        st.reveal = reveal
        st.explode = explodeCur
        st.selected = selected
        st.hidden = hidden
        st.anim = if (shownParts != null) anim else emptyList()
        st.energy = energy
        st.showCore = gen && Engine.mesh == null
        st.pyramid = pyramid
        st.compare = -1f
        st.focusX = 0f; st.focusY = 0f; st.focusW = 1f; st.focusH = 1f
        val s = baseScale * userScale
        lastScale = s
        val m = FloatArray(16)
        android.opengl.Matrix.scaleM(m, 0, world, 0, s, s, s)
        // a cena do Gênesis tem o piso em y = -0,36: sobe para o pedestal ficar apoiado na mesa
        android.opengl.Matrix.translateM(m, 0, 0f, -HoloRenderer.FLOOR_Y, 0f)
        /* v32: física na mesa (cair, tombar) */
        phys?.let { p ->
            p.step(dt)
            android.opengl.Matrix.translateM(m, 0, 0f, p.y / s, 0f)
            if (p.tilt != 0f) {
                val hw = physHalfW
                android.opengl.Matrix.translateM(m, 0, hw, 0f, 0f)
                android.opengl.Matrix.rotateM(m, 0, -p.tilt, 0f, 0f, 1f)
                android.opengl.Matrix.translateM(m, 0, -hw, 0f, 0f)
            }
        }
        renderer.drawAr(w, h, view, proj, m, st)
        // régua (base e topo do modelo, ao lado do pedestal)
        val span = if (pyramid) null else renderer.modelSpan()
        if (span != null && Engine.mesh != null) {
            val a = FloatArray(4); val b = FloatArray(4)
            android.opengl.Matrix.multiplyMV(a, 0, m, 0, floatArrayOf(1.55f, span[0], 0f, 1f), 0)
            android.opengl.Matrix.multiplyMV(b, 0, m, 0, floatArrayOf(1.55f, span[1], 0f, 1f), 0)
            ruler[0] = a[0]; ruler[1] = a[1]; ruler[2] = a[2]; ruler[3] = b[0]; ruler[4] = b[1]; ruler[5] = b[2]
            rulerOk = true
        } else rulerOk = false
        // toque numa peça
        if (pickX >= 0f) {
            val px = pickX; val py = pickY
            pickX = -1f
            val i = renderer.pickAr(px, py, st)
            if (i >= 0) {
                selected = i
                pickListener?.picked(i, partName(i))
            } else if ((Engine.parts?.size ?: 0) < 2 && Engine.mesh != null) {
                pickListener?.picked(-2, "")
            }
        }
        // outros modelos ao lado (mesmo estilo, sem peças)
        if (!pyramid && companions.isNotEmpty()) {
            var x = 1.45f
            for (c in companions) {
                val r = c.renderer ?: HoloRenderer().also { it.init(); it.setModel(c.set); c.renderer = it }
                c.st.copyFrom(st)
                c.st.selected = -1; c.st.hidden = emptySet(); c.st.explode = 0f; c.st.showCore = false; c.st.energy = 0f
                c.st.reveal = 1f
                val cm = FloatArray(16)
                // cada pedestal tem ~2,9 unidades de largura: o próximo fica ao lado, na mesma escala
                x += 1.45f
                android.opengl.Matrix.translateM(cm, 0, m.copyOf(), 0, x, 0f, 0f)
                x += 1.45f
                r.drawAr(w, h, view, proj, cm, c.st)
            }
        }
    }

    /** Altura aproximada (cm) do conjunto na mesa, com o pedestal (compatibilidade). */
    @JvmStatic
    fun heightCm(userScale: Float): Int = ((renderer.sceneHeight + 0.6f) * baseScale * userScale * 100f).toInt()
}
