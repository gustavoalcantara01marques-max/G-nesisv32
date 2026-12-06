package com.genesis.motor

import android.app.Activity
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.graphics.BitmapFactory
import android.os.Environment
import android.os.Handler
import android.os.Looper
import android.provider.MediaStore
import android.util.Base64
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.io.OutputStream
import java.nio.ByteBuffer
import java.nio.ByteOrder
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sqrt

/** Recebe o código JavaScript que o motor manda para a página do Gênesis (eventos de progresso e de fim). */
fun interface JsSink {
    fun run(code: String)
}

/**
 * Gênesis v29: a ponte entre o assistente (página, voz e configurações) e o motor de modelos 3D e hologramas
 * (Engine: Groq → FLUX.1 schnell na Cloudflare → conferência U²-Net → SF3D na nuvem → núcleo C++). Tudo aqui pode ser pedido por voz; as telas do
 * motor (Estúdio, escaneamento, galeria) continuam disponíveis para quem preferir tocar.
 */
object Genesis : Engine.Listener {
    private lateinit var app: Context
    @Volatile private var sink: JsSink? = null
    private val ui = Handler(Looper.getMainLooper())
    @Volatile private var lastPush = 0L
    @Volatile private var pushQueued = false
    @Volatile var recording = false
        private set
    @Volatile var recPct = 0
        private set

    /** Ajustes que a seção "Modelos 3D e hologramas" pode mudar (chave → tipo). As chaves secretas ficam de fora. */
    val PREF_TYPES: Map<String, Char> = mapOf(
        "precision" to 's', "processor" to 's', "res" to 'i', "removeBg" to 'b', "keepLoaded" to 'b', "keepLargest" to 'b',
        "simplify" to 'b', "translate" to 'b', "autoRepair" to 'b', "autoQc" to 'b', "smartRounds" to 'i', "candidates" to 'i',
        "threads" to 'i', "thermalLimit" to 'b', "textures" to 'b', "texSize" to 'i', "planner" to 'b', "autoRefine" to 'b',
        "refineGeometry" to 'b', "refineDetail" to 'b', "detailDensity" to 'i', "detailRaiseRes" to 'b', "photoCheck" to 'b',
        "mmap" to 'b', "saveTriplane" to 'b', "edgeSmooth" to 'i',
        "cloudUrl" to 's', "cloudRemesh" to 's', "cloudTex" to 'i', "cloudFg" to 'f', "cloudVerts" to 'i', "cloudBg" to 'i',
        "cloudTries" to 'i', "cloudRetries" to 'i', "cloudTimeout" to 'i', "cloudPrepare" to 'b', "cloudSmooth" to 'i',
        "cloudKeepOriginal" to 'b', "partCount" to 'i', "partMode" to 'i', "partMin" to 'f', "stlHeight" to 'f',
        "groqText" to 's', "groqVision" to 's', "arScale" to 'f', "arHolo" to 'b', "arSpin" to 'b', "videoSecs" to 'i',
        "cfAccount" to 's', "cfSteps" to 'i', "cfImages" to 'i', "arOcclusion" to 'b', "mvOn" to 'b', "mvPreview" to 'b',
    )

    @JvmStatic
    fun init(ctx: Context, js: JsSink) {
        app = ctx.applicationContext
        sink = js
        Engine.init(app)
        HoloRenderer.onError = { Engine.log(it) }
        Engine.removeListener(this)
        Engine.addListener(this)
    }

    @JvmStatic
    fun ready() = ::app.isInitialized

    // ───────────────────────── eventos para a página ─────────────────────────

    private fun js(code: String) {
        try { sink?.run(code) } catch (_: Throwable) { }
    }

    private fun event(o: JSONObject) = js("window.__g29ev&&__g29ev(" + o.toString() + ")")

    /** Estado atual, no máximo a cada 1,5 s (a página mostra no HUD e responde "como está o modelo?"). */
    private fun pushState() {
        val now = System.currentTimeMillis()
        if (now - lastPush >= 1500) {
            lastPush = now
            event(JSONObject().put("t", "state").put("s", status()))
        } else if (!pushQueued) {
            pushQueued = true
            ui.postDelayed({ pushQueued = false; lastPush = 0L; pushState() }, 1500 - (now - lastPush))
        }
    }

    override fun onLog(line: String) {
        if (line.startsWith("ERRO") || line.startsWith("⚠")) event(JSONObject().put("t", "log").put("line", line))
    }

    override fun onProgress(p: Float) = pushState()

    override fun onState() = pushState()

    override fun onJobDone(title: String, outcome: String) {
        event(JSONObject().put("t", "done").put("title", title).put("outcome", outcome).put("s", status()))
    }

    // ───────────────────────── v32: objeto animado e peça de reposição ─────────────────────────

    /** As peças (nomes) para a IA escolher as articulações. */
    fun animParts(): String {
        val p = Engine.parts ?: return "[]"
        return JSONArray(p.map { it.name }).toString()
    }

    /** Aplica as articulações que a IA escolheu (texto JSON). Devolve {"ok","n","motivo"}. */
    fun animate(spec: String): String {
        val p = Engine.parts
        if (p == null || p.size < 2) return JSONObject().put("ok", false).put("err", "pecas").toString()
        val (list, motivo) = Animations.parse(spec, p.map { Animations.boxOf(it.mesh.positions) })
        GenesisAr.anim = list
        if (list.isNotEmpty()) Engine.log("animação: " + list.joinToString("; ") { "${p[it.part].name} (${it.kind}, ${it.amp.toInt()})" })
        return JSONObject().put("ok", list.isNotEmpty()).put("n", list.size).put("motivo", motivo)
            .put("pecas", JSONArray(list.map { p[it.part].name })).toString()
    }

    fun stopAnim(): String { GenesisAr.anim = emptyList(); return "ok" }

    /** Esboço (PNG base64 do traço) + descrição opcional → 3D por várias vistas. */
    fun genSketch(b64: String, desc: String): String {
        val bmp = decodeImage(b64) ?: return "imagem"
        return if (Engine.generateFromSketch(bmp, desc, desc.ifBlank { "esboço" }.take(40))) "ok" else "fila"
    }

    /** Peça de reposição: o JSON da IA (medidas em mm) → volume. Devolve {"ok","resumo","alturaMm","conf"}. */
    fun genPart(spec: String, label: String): String {
        val sp = SparePart.parse(spec) ?: return JSONObject().put("ok", false).put("err", "formas").toString()
        val (ops, h) = SparePart.toOps(sp)
        val ok = Engine.generateFromCad(ops, label.ifBlank { sp.nome }, h)
        return JSONObject().put("ok", true).put("fila", !ok).put("resumo", SparePart.summary(sp)).put("alturaMm", h.toDouble())
            .put("conf", sp.conf).put("ref", sp.ref).put("obs", sp.obs).toString()
    }

    // ───────────────────────── v31: prévia da frente (“ficou assim, continuo?”) ─────────────────────────

    @Volatile private var previewReply: String? = null
    @Volatile var previewWaiting = false
        private set

    /**
     * Mostra a frente gerada no HUD e espera a resposta por voz (até 3 min): "sim", "outra" ou "cancelar".
     * Sem a página (só o Estúdio aberto), não pergunta: devolve "sim".
     */
    fun previewAsk(img: android.graphics.Bitmap, title: String, round: Int, cancelled: () -> Boolean): String {
        if (sink == null) return "sim"
        previewReply = null
        previewWaiting = true
        try {
            val s = min(1f, 640f / max(img.width, img.height))
            val b = if (s < 1f) android.graphics.Bitmap.createScaledBitmap(img, max(1, (img.width * s).toInt()), max(1, (img.height * s).toInt()), true) else img
            val o = java.io.ByteArrayOutputStream()
            b.compress(android.graphics.Bitmap.CompressFormat.JPEG, 85, o)
            event(JSONObject().put("t", "preview").put("title", title).put("round", round)
                .put("img", "data:image/jpeg;base64," + Base64.encodeToString(o.toByteArray(), Base64.NO_WRAP)))
            Engine.log("prévia da frente no HUD: esperando “sim”, “outra” ou “cancele” por voz")
            val end = System.currentTimeMillis() + 180_000
            while (System.currentTimeMillis() < end) {
                if (cancelled()) throw java.util.concurrent.CancellationException("cancelado")
                previewReply?.let { return it }
                Thread.sleep(200)
            }
            return "tempo"
        } finally {
            previewWaiting = false
            event(JSONObject().put("t", "preview-end"))
        }
    }

    /** Resposta da voz para a prévia. */
    @JvmStatic
    fun previewAnswer(a: String): String {
        if (!previewWaiting) return "nada"
        previewReply = when (a) { "sim", "outra", "cancelar" -> a; else -> return "?" }
        return "ok"
    }

    // ───────────────────────── estado ─────────────────────────

    @JvmStatic
    fun status(): JSONObject {
        val o = JSONObject()
        if (!ready()) return o.put("ready", false)
        val m = Engine.mesh
        val parts = Engine.parts
        val log = Engine.logSnapshot()
        o.put("ready", true)
        o.put("busy", Engine.busy)
        o.put("title", Engine.title)
        o.put("progress", Engine.progress.toDouble())
        o.put("stage", Engine.STAGE_NAMES.getOrElse(Engine.stage) { "" })
        o.put("remaining", Engine.remainingText() ?: "")
        o.put("queue", Engine.queueSize)
        o.put("queueTitles", JSONArray(Engine.queueTitles()))
        o.put("paused", Engine.busy && (Engine.paused || Engine.pauseReason != null))
        o.put("pauseReason", Engine.pauseReason ?: "")
        o.put("hasMesh", m != null)
        o.put("tris", m?.triangleCount ?: 0)
        o.put("textured", m?.hasTexture == true)
        o.put("parts", parts?.size ?: -1)
        o.put("partNames", JSONArray(parts?.map { it.name } ?: emptyList<String>()))
        o.put("separating", Engine.separating)
        o.put("via", Engine.via)
        o.put("lastOutcome", Engine.lastOutcome ?: "")
        o.put("label", Engine.modelLabel)
        o.put("canUndo", Engine.canUndo)
        o.put("canRedo", Engine.canRedo)
        o.put("canEditVolume", Engine.canEditVolume)
        o.put("recording", recording)
        o.put("recPct", recPct)
        o.put("groq", Settings.groq(app).enabled)
        o.put("flux", FluxSettings.load(app).ready)
        o.put("ar", GenesisAr.on)
        o.put("preview", previewWaiting)
        o.put("arState", GenesisAr.stateJson())
        o.put("log", JSONArray(log.takeLast(4)))
        return o
    }

    @JvmStatic
    fun logTail(n: Int): String = Engine.logSnapshot().takeLast(n.coerceIn(1, 60)).joinToString("\n")

    // ───────────────────────── gerar ─────────────────────────

    @JvmStatic
    fun genText(text: String, byParts: Boolean): String {
        val t = text.trim()
        if (t.length < 2) return "vazio"
        return if (Engine.generateFromText(t, byParts)) "ok" else "fila"
    }

    private fun decodeImage(b64: String) = try {
        val clean = b64.substringAfter("base64,", b64)
        val bytes = Base64.decode(clean, Base64.DEFAULT)
        val o = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        BitmapFactory.decodeByteArray(bytes, 0, bytes.size, o)
        var sample = 1
        while (max(o.outWidth, o.outHeight) / sample > 1536) sample *= 2
        BitmapFactory.decodeByteArray(bytes, 0, bytes.size, BitmapFactory.Options().apply { inSampleSize = sample })
    } catch (_: Throwable) {
        null
    }

    /** Foto (da câmera do assistente ou um arquivo) → modelo 3D. hologram = recriar o objeto com a IA primeiro. */
    @JvmStatic
    fun genImage(b64: String, label: String, hologram: Boolean): String {
        val bmp = decodeImage(b64) ?: return "imagem"
        val l = label.ifBlank { if (hologram) "holograma" else "imagem" }
        val ok = if (hologram) Engine.generateFromHologram(bmp, l) else Engine.generateFromImage(bmp, l)
        return if (ok) "ok" else "fila"
    }

    @JvmStatic fun pause(): String { if (!Engine.busy) return "parado"; Engine.pause(); return "ok" }
    @JvmStatic fun unpause(): String { if (!Engine.busy) return "parado"; Engine.unpause(); return "ok" }
    @JvmStatic fun cancel(): String { if (!Engine.busy) return "parado"; Engine.cancel(); return "ok" }
    @JvmStatic fun clearQueue(): String { val n = Engine.queueSize; Engine.clearQueue(); return n.toString() }

    // ───────────────────────── editar ─────────────────────────

    @JvmStatic
    fun parts(force: Boolean): String {
        if (Engine.mesh == null) return "sem"
        Engine.parts?.let { if (!force) return "pronto:${it.size}" }
        return if (Engine.separateParts(force)) "ok" else "ocupado"
    }

    @JvmStatic fun mergeParts(a: Int, b: Int): String = if (Engine.mergeParts(a, b)) "ok" else "nao"
    @JvmStatic fun splitPart(i: Int): String = if (Engine.splitPart(i)) "ok" else "nao"

    @JvmStatic
    fun refine(geometry: Boolean, detail: Boolean, raiseRes: Boolean): String {
        if (Engine.mesh == null) return "sem"
        return if (Engine.refineAi(geometry, detail, raiseRes)) "ok" else "ocupado"
    }

    @JvmStatic
    fun fix(): String {
        if (Engine.mesh == null) return "sem"
        if (!Engine.canEditVolume) return "sem-volume"
        return if (Engine.aiFix()) "ok" else "ocupado"
    }

    /** v11: edição por voz com a IA (Groq → operações no volume). */
    @JvmStatic
    fun edit(text: String): String {
        if (Engine.mesh == null) return "sem"
        if (!Settings.groq(app).enabled) return "sem-groq"
        if (Engine.busy) return "ocupado"
        return if (Engine.aiEdit(text.trim().take(300))) "ok" else "ocupado"
    }

    @JvmStatic fun smooth(): String = if (Engine.mesh == null) "sem" else if (Engine.refineMesh()) "ok" else "ocupado"
    @JvmStatic fun undo(): String = if (Engine.undo()) "ok" else "nao"
    @JvmStatic fun redo(): String = if (Engine.redo()) "ok" else "nao"

    // ───────────────────────── galeria ─────────────────────────

    @JvmStatic
    fun gallery(): String {
        val a = JSONArray()
        Engine.gallery.list().forEachIndexed { i, e ->
            a.put(JSONObject().put("i", i).put("title", e.title).put("label", e.label).put("time", e.time)
                .put("parts", e.hasParts).put("project", e.hasProject))
        }
        return a.toString()
    }

    @JvmStatic
    fun openGallery(i: Int): String {
        val l = Engine.gallery.list()
        if (i < 0 || i >= l.size) return "nao"
        if (Engine.busy) return "ocupado"
        Engine.openFromGallery(l[i])
        return l[i].label
    }

    // ───────────────────────── importar (biblioteca 3D) ─────────────────────────

    /** Arquivo baixado da biblioteca (GLB, STL ou OBJ) vira o modelo atual do Gênesis. */
    @JvmStatic
    fun importModel(name: String, b64: String): String {
        if (Engine.busy) return "ocupado"
        return try {
            val bytes = Base64.decode(b64, Base64.DEFAULT)
            val n = name.lowercase()
            val mesh = when {
                n.endsWith(".glb") || (bytes.size > 4 && bytes[0] == 'g'.code.toByte() && bytes[1] == 'l'.code.toByte()) ->
                    GlbReader.read(bytes).mesh
                n.endsWith(".obj") -> MeshImport.obj(String(bytes, Charsets.UTF_8))
                else -> MeshImport.stl(bytes)
            }
            if (mesh.triangleCount == 0) return "vazio"
            Engine.showMesh(mesh, null, null)
            Thread({
                try { Engine.gallery.save(mesh, null, name.substringBeforeLast('.').take(60), null) } catch (_: Throwable) { }
            }, "genesis-importar").start()
            Engine.log("importado: $name (${mesh.triangleCount} triângulos)")
            "ok:${mesh.triangleCount}"
        } catch (t: Throwable) {
            "erro:${t.message ?: t.javaClass.simpleName}"
        }
    }

    // ───────────────────────── exportar ─────────────────────────

    private fun saveDownload(name: String, mime: String, write: (OutputStream) -> Unit) {
        val values = ContentValues().apply {
            put(MediaStore.MediaColumns.DISPLAY_NAME, name)
            put(MediaStore.MediaColumns.MIME_TYPE, mime)
            put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/Genesis")
        }
        val r = app.contentResolver
        val uri = r.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values) ?: error("não foi possível criar $name")
        r.openOutputStream(uri)!!.use(write)
    }

    /** kind: glb, obj ou stl. mm: altura do STL. separate: um arquivo por peça (se já separou). Roda em segundo plano. */
    @JvmStatic
    fun export(kind: String, mm: Float, separate: Boolean): String {
        val m = Engine.mesh ?: return "sem"
        val parts = Engine.parts?.takeIf { it.size >= 2 && separate }
        val k = kind.lowercase().ifBlank { "glb" }
        // v11: sem medida falada, vale a altura real escolhida na RA (“deixe com 10 cm”), senão a das configurações
        val real = GenesisAr.realHeightM * 1000f
        val height = (if (mm > 0) mm else if (real > 0f) real else Settings.prefs(app).getFloat("stlHeight", 100f)).coerceIn(5f, 2000f)
        Thread({
            val base = "genesis_${System.currentTimeMillis()}"
            try {
                val files = ArrayList<String>()
                when (k) {
                    "stl" -> if (parts == null) {
                        saveDownload("$base.stl", "application/sla") { MeshData.writeStlMeshes(listOf(m), it, height) }
                        files.add("$base.stl")
                    } else {
                        var minY = Float.MAX_VALUE; var maxY = -Float.MAX_VALUE
                        for (p in parts) for (v in 0 until p.mesh.vertexCount) { val y = p.mesh.positions[3 * v + 1]; minY = min(minY, y); maxY = max(maxY, y) }
                        parts.forEachIndexed { i, p ->
                            var a = Float.MAX_VALUE; var b = -Float.MAX_VALUE
                            for (v in 0 until p.mesh.vertexCount) { val y = p.mesh.positions[3 * v + 1]; a = min(a, y); b = max(b, y) }
                            val partMm = height * (b - a) / (maxY - minY).coerceAtLeast(1e-6f)
                            val nm = p.name.replace(Regex("[^\\p{L}\\p{N}]+"), "_").trim('_').ifBlank { "peca" }
                            saveDownload("${base}_${i + 1}_$nm.stl", "application/sla") { MeshData.writeStlMeshes(listOf(p.mesh), it, partMm) }
                            files.add("${base}_${i + 1}_$nm.stl")
                        }
                    }
                    "obj" -> {
                        val meshes = parts?.map { it.name to it.mesh } ?: listOf("Genesis" to m)
                        if (parts == null && m.hasTexture) {
                            saveDownload("$base.obj", "application/octet-stream") { MeshData.writeObjMeshes(meshes, it, EXPORT_SCALE, "$base.mtl") }
                            saveDownload("$base.mtl", "application/octet-stream") { MeshData.writeMtl(it, "$base.png") }
                            saveDownload("$base.png", "image/png") { o -> o.write(m.texturePng()!!) }
                        } else saveDownload("$base.obj", "application/octet-stream") { MeshData.writeObjMeshes(meshes, it, EXPORT_SCALE) }
                        files.add("$base.obj")
                    }
                    else -> {
                        val meshes = parts?.map { it.name to it.mesh } ?: listOf("Genesis" to m)
                        saveDownload("$base.glb", "model/gltf-binary") { MeshData.writeGlbMeshes(meshes, it, EXPORT_SCALE) }
                        files.add("$base.glb")
                    }
                }
                Engine.log("salvo em Download/Genesis: " + files.joinToString(", "))
                event(JSONObject().put("t", "export").put("ok", true).put("kind", k).put("files", JSONArray(files)).put("mm", height.toDouble()))
            } catch (t: Throwable) {
                Engine.log("ERRO ao exportar: ${t.message}")
                event(JSONObject().put("t", "export").put("ok", false).put("kind", k).put("err", t.message ?: ""))
            }
        }, "genesis-exportar").start()
        return "ok"
    }

    // ───────────────────────── vídeo do holograma ─────────────────────────

    @JvmStatic
    fun video(pyramid: Boolean, seconds: Int): String {
        val m = Engine.mesh ?: return "sem"
        if (recording) return "gravando"
        val exploded = GenesisAr.exploded && (Engine.parts?.size ?: 0) >= 2
        val set = ModelSet(m, if (exploded) Engine.parts.orEmpty() else emptyList())
        val st = FrameState().apply {
            yaw = 205f; pitch = 12f; zoom = 1f
            modeFrom = if (GenesisAr.hologram) 1 else 0; modeTo = modeFrom; modeCut = 1f
            reveal = 1f; explode = if (exploded) 1f else 0f
            this.pyramid = pyramid
        }
        val secs = (if (seconds > 0) seconds else Settings.prefs(app).getInt("videoSecs", 8)).coerceIn(4, 20)
        recording = true
        recPct = 0
        pushState()
        Thread({
            try {
                val f = File(app.cacheDir, "genesis_video.mp4")
                HoloVideo.record(set, st, f, secs) { p ->
                    val pct = (p * 100).toInt()
                    if (pct / 10 != recPct / 10) { recPct = pct; pushState() } else recPct = pct
                }
                val name = "genesis_${System.currentTimeMillis()}.mp4"
                val values = ContentValues().apply {
                    put(MediaStore.MediaColumns.DISPLAY_NAME, name)
                    put(MediaStore.MediaColumns.MIME_TYPE, "video/mp4")
                    put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_MOVIES + "/Genesis")
                }
                val r = app.contentResolver
                val uri = r.insert(MediaStore.Video.Media.EXTERNAL_CONTENT_URI, values) ?: error("não foi possível criar o vídeo")
                r.openOutputStream(uri)!!.use { out -> f.inputStream().use { it.copyTo(out) } }
                f.delete()
                Engine.log("vídeo salvo em Filmes/Genesis: $name")
                event(JSONObject().put("t", "video").put("ok", true).put("name", name).put("pyramid", pyramid))
            } catch (t: Throwable) {
                Engine.log("ERRO no vídeo: ${t.javaClass.simpleName}: ${t.message}")
                event(JSONObject().put("t", "video").put("ok", false).put("err", t.message ?: ""))
            } finally {
                recording = false
                pushState()
            }
        }, "genesis-video").start()
        return "ok"
    }

    // ───────────────────────── vários modelos na mesa (RA) ─────────────────────────

    private fun normTxt(t: String) = java.text.Normalizer.normalize(t.lowercase(java.util.Locale.ROOT), java.text.Normalizer.Form.NFD)
        .replace(Regex("\\p{M}+"), "").replace(Regex("[^a-z0-9 ]+"), " ").trim()

    /** “Ponha a caneca ao lado”: acha na galeria pelo nome e põe ao lado do modelo atual. */
    @JvmStatic
    fun arAdd(query: String): String {
        val q = normTxt(query).split(' ').filter { it.length > 2 && it !in setOf("uma", "dos", "das", "que", "com") }
        if (q.isEmpty()) return "nao"
        val cur = normTxt(Engine.modelLabel)
        if (q.all { cur.contains(it) }) return "atual"
        val list = Engine.gallery.list().sortedByDescending { it.time }
        val e = list.firstOrNull { en -> val l = normTxt(en.label); q.all { l.contains(it) } }
            ?: list.firstOrNull { en -> val l = normTxt(en.label); q.any { l.contains(it) } } ?: return "nao"
        return try {
            val l = Engine.gallery.load(e)
            val r = GenesisAr.addCompanion(e.label, l.mesh, l.parts)
            if (r == "ok") "ok:" + e.label else r
        } catch (t: Throwable) {
            Engine.log("ERRO ao abrir \"${e.label}\" da galeria: ${t.message}")
            "erro"
        }
    }

    @JvmStatic fun arRemove(query: String): String = GenesisAr.removeCompanion(normTxt(query))

    // ───────────────────────── telas ─────────────────────────

    /** Abre o Estúdio 3D (tela de toque do motor). abrir: "", "galeria", "escanear", "imagem", "criar", "fila", "registro", "diagnostico". */
    @JvmStatic
    fun studio(from: Activity, abrir: String) {
        from.startActivity(Intent(from, EstudioActivity::class.java).putExtra(EstudioActivity.EXTRA_OPEN, abrir)
            .addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP))
    }

    // ───────────────────────── configurações (seção "Modelos 3D e hologramas") ─────────────────────────

    @JvmStatic
    fun prefs(): String {
        val p = Settings.prefs(app)
        val o = JSONObject()
        val all = p.all
        for ((k, t) in PREF_TYPES) {
            val v = all[k] ?: continue
            when (t) {
                'b' -> o.put(k, v as? Boolean ?: false)
                'i' -> o.put(k, (v as? Number)?.toInt() ?: 0)
                'f' -> o.put(k, (v as? Number)?.toDouble() ?: 0.0)
                else -> o.put(k, v.toString())
            }
        }
        // valores efetivos (com os padrões do motor)
        val g = Settings.options(app)
        o.put("_eff", JSONObject().put("precision", g.precision.key).put("processor", g.processor.name).put("res", g.res)
            .put("threads", g.threads).put("texSize", g.texSize).put("candidates", g.candidates).put("smartRounds", g.smartRounds)
            .put("detailDensity", g.detailDensity).put("edgeSmooth", g.edgeSmooth))
        val c = CloudSettings.load(app)
        o.put("_cloud", JSONObject().put("url", c.baseUrl).put("official", c.baseUrl == CloudSf3d.OFFICIAL)
            .put("remesh", c.remesh).put("tex", c.texSize).put("fg", c.fgRatio.toDouble()).put("verts", c.vertexCount)
            .put("bg", c.bgMode).put("tries", c.tries).put("retries", c.retries).put("timeout", c.timeoutMin)
            .put("prepare", c.prepare).put("smooth", c.smooth).put("keepOriginal", c.keepOriginal))
        val gq = Settings.groq(app)
        val fx = FluxSettings.load(app)
        o.put("_flux", JSONObject().put("account", fx.account).put("steps", fx.steps).put("images", fx.images).put("ready", fx.ready))
        o.put("_secrets", JSONObject().put("groqKey", gq.key.isNotBlank()).put("cloudToken", c.token.isNotBlank()).put("cfToken", fx.token.isNotBlank()))
        o.put("_official", CloudSf3d.OFFICIAL)
        return o.toString()
    }

    @JvmStatic
    fun setPref(key: String, value: String): Boolean {
        val t = PREF_TYPES[key] ?: return false
        val e = Settings.prefs(app).edit()
        try {
            when (t) {
                'b' -> e.putBoolean(key, value == "true" || value == "1")
                'i' -> e.putInt(key, value.toDouble().toInt())
                'f' -> e.putFloat(key, value.toFloat())
                else -> if (value.isBlank()) e.remove(key) else e.putString(key, value.trim().take(300))
            }
            if (key == "processor") e.putBoolean("nnapi", value == "NNAPI")
        } catch (_: Throwable) {
            return false
        }
        e.apply()
        if (key.startsWith("ar")) GenesisAr.loadPrefs(app)
        return true
    }

    /** A chave do Groq vem das configurações do assistente (a mesma de sempre); fica só neste aparelho. */
    @JvmStatic
    fun setGroq(key: String, textModel: String, visionModel: String) {
        val old = Settings.groq(app)
        Settings.saveGroq(app, GroqSettings(key, textModel.ifBlank { old.textModel }, visionModel.ifBlank { old.visionModel }))
    }

    @JvmStatic
    fun setCloudToken(token: String) {
        Settings.prefs(app).edit().putString("cloudToken", token.trim()).apply()
    }

    @JvmStatic
    fun resetNnapi() = Settings.resetNnapi(app)

    /** Token da Cloudflare (Workers AI): fica só neste aparelho. */
    @JvmStatic
    fun setCfToken(token: String) {
        Settings.prefs(app).edit().putString("cfToken", token.trim()).apply()
    }

    /** Botão “Testar Cloudflare” das configurações: gera uma imagem pequena e avisa por __g29ev. */
    @JvmStatic
    fun testCloudflare(): String {
        val f = FluxSettings.load(app)
        if (!f.ready) return "falta"
        Thread({
            val ev = JSONObject().put("t", "cftest")
            try {
                val t0 = System.nanoTime()
                val n = FluxClient(f.account, f.token, { Engine.log(it) }, retries = 1).test()
                val secs = (System.nanoTime() - t0) / 1e9
                Engine.log(String.format(java.util.Locale.US, "Cloudflare ok: imagem de teste (%d KB) em %.1f s", n / 1024, secs))
                ev.put("ok", true).put("secs", secs)
            } catch (e: FluxException) {
                Engine.log("ERRO no teste da Cloudflare: ${e.message}")
                ev.put("ok", false).put("err", e.message ?: "").put("kind", e.kind)
            } catch (e: Throwable) {
                Engine.log("ERRO no teste da Cloudflare: ${e.message}")
                ev.put("ok", false).put("err", e.message ?: e.javaClass.simpleName)
            }
            event(ev)
        }, "genesis-teste-cloudflare").start()
        return "ok"
    }

    /** O modelo exportado vai de -1 a 1 (×0,15 = ~30 cm), igual ao Estúdio. */
    private const val EXPORT_SCALE = 0.15f
}

/** Leitura simples de STL (binário ou texto) e OBJ, para os modelos que vêm da biblioteca 3D. */
object MeshImport {
    private const val MAX_TRIS = 400_000

    fun stl(b: ByteArray): MeshData {
        val head = String(b, 0, min(b.size, 512), Charsets.US_ASCII).trimStart()
        val bin = b.size >= 84 && run {
            val n = ByteBuffer.wrap(b, 80, 4).order(ByteOrder.LITTLE_ENDIAN).int.toLong() and 0xffffffffL
            84 + n * 50 == b.size.toLong()
        }
        val tri = ArrayList<FloatArray>()
        if (bin || !head.startsWith("solid")) {
            val bb = ByteBuffer.wrap(b).order(ByteOrder.LITTLE_ENDIAN)
            val n = min((bb.getInt(80).toLong() and 0xffffffffL).toInt(), MAX_TRIS)
            for (t in 0 until n) {
                val o = 84 + t * 50 + 12
                if (o + 36 > b.size) break
                tri.add(FloatArray(9) { bb.getFloat(o + it * 4) })
            }
        } else {
            val v = ArrayList<Float>()
            for (line in String(b, Charsets.US_ASCII).lineSequence()) {
                val s = line.trim()
                if (s.startsWith("vertex")) {
                    val p = s.split(Regex("\\s+"))
                    if (p.size >= 4) { v.add(p[1].toFloat()); v.add(p[2].toFloat()); v.add(p[3].toFloat()) }
                    if (v.size == 9) { tri.add(v.toFloatArray()); v.clear(); if (tri.size >= MAX_TRIS) break }
                } else if (s.startsWith("endloop")) v.clear()
            }
        }
        return build(tri, zUp = true)
    }

    fun obj(text: String): MeshData {
        val vs = ArrayList<FloatArray>()
        val tri = ArrayList<FloatArray>()
        for (line in text.lineSequence()) {
            val s = line.trim()
            if (s.startsWith("v ")) {
                val p = s.split(Regex("\\s+"))
                if (p.size >= 4) vs.add(floatArrayOf(p[1].toFloat(), p[2].toFloat(), p[3].toFloat()))
            } else if (s.startsWith("f ")) {
                val idx = s.split(Regex("\\s+")).drop(1).mapNotNull { tok ->
                    val i = tok.substringBefore('/').toIntOrNull() ?: return@mapNotNull null
                    if (i < 0) vs.size + i else i - 1
                }.filter { it in vs.indices }
                for (k in 1 until idx.size - 1) {
                    val a = vs[idx[0]]; val b = vs[idx[k]]; val c = vs[idx[k + 1]]
                    tri.add(floatArrayOf(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]))
                }
                if (tri.size >= MAX_TRIS) break
            }
        }
        return build(tri, zUp = false)
    }

    /** Solda os vértices iguais, põe Y para cima (STL vem com Z para cima), centraliza em -1..1 e calcula as normais. */
    private fun build(tri: List<FloatArray>, zUp: Boolean): MeshData {
        val map = HashMap<Long, Int>()
        val pos = ArrayList<Float>()
        val idx = IntArray(tri.size * 3)
        var lo = floatArrayOf(Float.MAX_VALUE, Float.MAX_VALUE, Float.MAX_VALUE)
        var hi = floatArrayOf(-Float.MAX_VALUE, -Float.MAX_VALUE, -Float.MAX_VALUE)
        for (t in tri) for (k in 0 until 3) for (j in 0 until 3) { val v = t[k * 3 + j]; lo[j] = min(lo[j], v); hi[j] = max(hi[j], v) }
        if (tri.isEmpty()) { lo = floatArrayOf(0f, 0f, 0f); hi = floatArrayOf(1f, 1f, 1f) }
        val ext = max(hi[0] - lo[0], max(hi[1] - lo[1], hi[2] - lo[2])).coerceAtLeast(1e-6f)
        val q = 1e5f / ext
        for ((ti, t) in tri.withIndex()) for (k in 0 until 3) {
            var x = t[k * 3]; var y = t[k * 3 + 1]; var z = t[k * 3 + 2]
            if (zUp) { val ny = z; z = -y; y = ny }
            val key = ((x * q).toLong() * 73856093L) xor ((y * q).toLong() * 19349663L) xor ((z * q).toLong() * 83492791L)
            val id = map.getOrPut(key) { pos.add(x); pos.add(y); pos.add(z); pos.size / 3 - 1 }
            idx[ti * 3 + k] = id
        }
        val p = pos.toFloatArray()
        // centraliza e escala para -1..1
        val n = p.size / 3
        val a = floatArrayOf(Float.MAX_VALUE, Float.MAX_VALUE, Float.MAX_VALUE)
        val b = floatArrayOf(-Float.MAX_VALUE, -Float.MAX_VALUE, -Float.MAX_VALUE)
        for (v in 0 until n) for (j in 0 until 3) { a[j] = min(a[j], p[v * 3 + j]); b[j] = max(b[j], p[v * 3 + j]) }
        val s = 2f / max(b[0] - a[0], max(b[1] - a[1], b[2] - a[2])).coerceAtLeast(1e-6f)
        for (v in 0 until n) for (j in 0 until 3) p[v * 3 + j] = (p[v * 3 + j] - (a[j] + b[j]) / 2f) * s
        val nor = FloatArray(p.size)
        for (t in 0 until idx.size / 3) {
            val i0 = idx[t * 3] * 3; val i1 = idx[t * 3 + 1] * 3; val i2 = idx[t * 3 + 2] * 3
            val ux = p[i1] - p[i0]; val uy = p[i1 + 1] - p[i0 + 1]; val uz = p[i1 + 2] - p[i0 + 2]
            val vx = p[i2] - p[i0]; val vy = p[i2 + 1] - p[i0 + 1]; val vz = p[i2 + 2] - p[i0 + 2]
            val cx = uy * vz - uz * vy; val cy = uz * vx - ux * vz; val cz = ux * vy - uy * vx
            for (i in intArrayOf(i0, i1, i2)) { nor[i] += cx; nor[i + 1] += cy; nor[i + 2] += cz }
        }
        for (v in 0 until n) {
            val l = sqrt(nor[v * 3] * nor[v * 3] + nor[v * 3 + 1] * nor[v * 3 + 1] + nor[v * 3 + 2] * nor[v * 3 + 2]).coerceAtLeast(1e-12f)
            nor[v * 3] /= l; nor[v * 3 + 1] /= l; nor[v * 3 + 2] /= l
        }
        val col = FloatArray(p.size) { 0.74f }
        return MeshData(p, nor, col, idx)
    }
}
