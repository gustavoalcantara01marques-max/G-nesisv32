package com.genesis.motor

import android.graphics.Bitmap
import org.json.JSONArray
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.io.IOException
import java.io.InputStream
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.util.Locale
import java.util.Random
import java.util.concurrent.CancellationException
import kotlin.math.max
import kotlin.math.min

/**
 * v31: 3D a partir de VÁRIAS vistas (frente, trás, esquerda, direita) com o Hunyuan3D-2mv, no Space oficial da
 * Tencent no Hugging Face (GPU grátis por cota — com o token do Hugging Face a cota é maior). Usa a mesma API de fila
 * do Gradio que o SF3D. Devolve o GLB (só a forma, sem textura: as cores vêm das próprias vistas, no celular).
 * Erros saem em português; o Engine decide se cai para o SF3D com a frente.
 */
class CloudHunyuan(
    private val token: String,
    private val log: (String) -> Unit,
    private val progress: (Float) -> Unit,
    private val cancelled: () -> Boolean,
    private val root: String = OFFICIAL,
    private val timeoutMin: Int = 10,
) {
    companion object {
        const val OFFICIAL = "https://tencent-hunyuan3d-2mv.hf.space"
        private const val UA = "Genesis-Android"
        private const val MAX_SIDE = 1024

        /** Mensagem de erro do Space → português (cota da GPU grátis é o caso mais comum). */
        fun friendlyServer(msg: String): String {
            val l = msg.lowercase(Locale.ROOT)
            return when {
                l.contains("quota") || l.contains("gpu task") && l.contains("exceed") ->
                    "a cota grátis de GPU do Hugging Face acabou por agora (coloque o seu token do Hugging Face em Configurações › Modelos 3D, ou tente mais tarde)"
                l.contains("no gpu") || l.contains("zerogpu") && l.contains("unavailable") -> "o Hugging Face está sem GPU livre agora; tente daqui a pouco"
                l.contains("sleep") || l.contains("building") || l.contains("paused") -> "o Space do Hunyuan está dormindo ou iniciando; tente de novo em 1 ou 2 minutos"
                else -> msg.take(200)
            }
        }
    }

    private var prefix = ""
    private val session = java.lang.Long.toHexString(Random().nextLong()).padStart(16, '0').take(11)
    @Volatile private var live: HttpURLConnection? = null
    private var t0 = System.currentTimeMillis()

    private class Fn(val index: Int, val trigger: Int?)

    /** Gera a forma 3D: views tem "frente" (obrigatória) e opcionalmente "tras", "esquerda", "direita". */
    fun generate(views: Map<String, Bitmap>): ByteArray {
        val front = views["frente"] ?: throw CloudException("falta a imagem da frente para o Hunyuan3D-2mv")
        val watcher = Thread {
            while (true) {
                try { Thread.sleep(250) } catch (_: InterruptedException) { break }
                if (cancelled()) { try { live?.disconnect() } catch (_: Exception) { }; break }
            }
        }.apply { isDaemon = true; start() }
        try {
            t0 = System.currentTimeMillis()
            log("Hunyuan3D-2mv: conectando a $root")
            progress(0.02f)
            val config = getJson("/config")
            prefix = config.optString("api_prefix", "").trimEnd('/')
            val fn = findFn(config) ?: throw CloudException("o Space do Hunyuan3D-2mv mudou: não achei a função de gerar a forma (13 entradas)")
            val files = LinkedHashMap<String, JSONObject?>()
            for (k in Views.HUNYUAN) {
                val b = if (k == "frente") front else views[k]
                files[k] = b?.let {
                    val png = encode(it)
                    val path = upload(png, "$k.png")
                    log(String.format(Locale.US, "Hunyuan3D-2mv: vista %s enviada (%.0f KB)", Views.ALL[k]?.nome ?: k, png.size / 1024f))
                    JSONObject().put("path", path).put("orig_name", "$k.png").put("mime_type", "image/png").put("size", png.size)
                        .put("meta", JSONObject().put("_type", "gradio.FileData"))
                }
            }
            progress(0.1f)
            val seed = Random().nextInt(10_000_000)
            /* entradas: legenda, imagem única, frente, trás, esquerda, direita, passos, guia, semente, octree, remover fundo, blocos, semente aleatória */
            val data = JSONArray().put(JSONObject.NULL).put(JSONObject.NULL)
                .put(files["frente"] ?: JSONObject.NULL).put(files["tras"] ?: JSONObject.NULL)
                .put(files["esquerda"] ?: JSONObject.NULL).put(files["direita"] ?: JSONObject.NULL)
                .put(30).put(5.0).put(seed).put(256).put(true).put(8000).put(false)
            log("Hunyuan3D-2mv: gerando a forma na GPU (30 passos, octree 256, ${files.values.count { it != null }} vistas)")
            val out = call(fn, data, 0.1f, 0.85f)
            val url = findGlb(out) ?: throw CloudException("o Hunyuan3D-2mv terminou sem devolver o GLB")
            log("Hunyuan3D-2mv: baixando o modelo")
            val glb = download(url)
            if (glb.size < 20 || ByteBuffer.wrap(glb).order(ByteOrder.LITTLE_ENDIAN).int != 0x46546C67) throw CloudException("o arquivo do Hunyuan não é um GLB")
            log(String.format(Locale.US, "Hunyuan3D-2mv: GLB de %.1f MB em %.0f s", glb.size / 1e6, (System.currentTimeMillis() - t0) / 1000f))
            progress(1f)
            return glb
        } catch (e: CancellationException) {
            throw e
        } catch (e: CloudException) {
            if (cancelled()) throw CancellationException("cancelado")
            throw e
        } catch (e: IOException) {
            if (cancelled()) throw CancellationException("cancelado")
            throw CloudException(when (e) {
                is java.net.UnknownHostException -> "sem internet (não achei o Hugging Face)"
                is java.net.SocketTimeoutException -> "o Hugging Face demorou demais para responder"
                else -> "falha de conexão com o Hugging Face: ${e.message}"
            }, e, transient = true)
        } finally {
            watcher.interrupt()
        }
    }

    private fun check() {
        if (cancelled()) throw CancellationException("cancelado")
        if (System.currentTimeMillis() - t0 > timeoutMin * 60_000L) throw CloudException("o Hunyuan passou de $timeoutMin minutos; desisti", transient = true)
    }

    /** A função de gerar a forma: api_name shape_generation, ou a que tem 13 entradas e 4 saídas. */
    private fun findFn(config: JSONObject): Fn? {
        val deps = config.optJSONArray("dependencies") ?: return null
        var byShape: Fn? = null
        for (i in 0 until deps.length()) {
            val d = deps.optJSONObject(i) ?: continue
            val inputs = d.optJSONArray("inputs")?.length() ?: 0
            val outputs = d.optJSONArray("outputs")?.length() ?: 0
            val index = if (d.has("id")) d.optInt("id", i) else i
            val trig = d.optJSONArray("targets")?.optJSONArray(0)?.optInt(0, -1)?.takeIf { it >= 0 }
            val n = d.optString("api_name", "")
            if (n == "shape_generation" || n == "/shape_generation") return Fn(index, trig)
            if (byShape == null && inputs == 13 && outputs == 4) byShape = Fn(index, trig)
        }
        return byShape
    }

    private fun encode(src: Bitmap): ByteArray {
        val s = min(1f, MAX_SIDE.toFloat() / max(src.width, src.height))
        val b = if (s < 1f) Bitmap.createScaledBitmap(src, max(1, (src.width * s).toInt()), max(1, (src.height * s).toInt()), true) else src
        val out = ByteArrayOutputStream()
        b.compress(Bitmap.CompressFormat.PNG, 100, out)
        return out.toByteArray()
    }

    // ───────────────────────── HTTP (mesmo protocolo de fila do Gradio do SF3D) ─────────────────────────

    private fun open(path: String, method: String = "GET"): HttpURLConnection {
        check()
        val u = if (path.startsWith("http")) path else root + path
        val c = URL(u).openConnection() as HttpURLConnection
        c.requestMethod = method
        c.connectTimeout = 20_000
        c.readTimeout = 90_000
        c.setRequestProperty("User-Agent", UA)
        if (token.isNotBlank()) c.setRequestProperty("Authorization", "Bearer ${token.trim()}")
        live = c
        return c
    }

    private fun readAll(s: InputStream): ByteArray = s.use { it.readBytes() }

    private fun body(c: HttpURLConnection, what: String): ByteArray {
        val code = c.responseCode
        if (code !in 200..299) {
            val err = try { c.errorStream?.let { String(readAll(it)).take(200) } } catch (_: Exception) { null }
            throw CloudException(when (code) {
                401, 403 -> "o Hugging Face recusou o acesso ($code): confira o token"
                404 -> "$what não encontrado (404): o Space do Hunyuan mudou ou saiu do ar"
                429 -> "muitas requisições ao Hugging Face (429): tente mais tarde"
                502, 503, 504 -> "o Space do Hunyuan está fora do ar ou dormindo ($code)"
                else -> "$what falhou ($code)" + if (err.isNullOrBlank()) "" else ": $err"
            }, transient = code == 429 || code >= 500)
        }
        return readAll(c.inputStream)
    }

    private fun getJson(path: String): JSONObject {
        val c = open(path)
        try {
            val text = String(body(c, "configuração"))
            return try { JSONObject(text) } catch (e: Exception) {
                throw CloudException("o Space do Hunyuan não respondeu como um app Gradio (pode estar iniciando)", transient = true)
            }
        } finally { c.disconnect() }
    }

    private fun upload(data: ByteArray, name: String): String {
        val boundary = "----genesis" + System.nanoTime()
        val c = open("$prefix/upload", "POST")
        c.doOutput = true
        c.setRequestProperty("Content-Type", "multipart/form-data; boundary=$boundary")
        try {
            c.outputStream.use { os ->
                os.write(("--$boundary\r\nContent-Disposition: form-data; name=\"files\"; filename=\"$name\"\r\nContent-Type: image/png\r\n\r\n").toByteArray())
                os.write(data)
                os.write("\r\n--$boundary--\r\n".toByteArray())
            }
            val arr = JSONArray(String(body(c, "envio da imagem")))
            return arr.optString(0).takeIf { it.isNotBlank() } ?: throw CloudException("o Hugging Face não guardou a imagem")
        } finally { c.disconnect() }
    }

    private fun call(fn: Fn, data: JSONArray, p0: Float, p1: Float): JSONArray {
        val c = open("$prefix/queue/join", "POST")
        c.doOutput = true
        c.setRequestProperty("Content-Type", "application/json")
        val req = JSONObject().put("data", data).put("event_data", JSONObject.NULL).put("fn_index", fn.index).put("session_hash", session)
        if (fn.trigger != null) req.put("trigger_id", fn.trigger)
        val eventId = try {
            c.outputStream.use { it.write(req.toString().toByteArray()) }
            JSONObject(String(body(c, "fila"))).optString("event_id")
        } finally { c.disconnect() }
        if (eventId.isBlank()) throw CloudException("o Hunyuan não aceitou o pedido na fila")
        val s = open("$prefix/queue/data?session_hash=" + URLEncoder.encode(session, "UTF-8"))
        s.setRequestProperty("Accept", "text/event-stream")
        try {
            if (s.responseCode !in 200..299) body(s, "fila")
            var lastRank = -1
            s.inputStream.bufferedReader().use { r ->
                while (true) {
                    check()
                    val line = r.readLine() ?: throw CloudException("a conexão com o Hugging Face caiu antes do fim", transient = true)
                    if (!line.startsWith("data:")) continue
                    val m = try { JSONObject(line.substring(5).trim()) } catch (_: Exception) { continue }
                    val ev = m.optString("event_id", "")
                    if (ev.isNotEmpty() && ev != eventId) continue
                    when (m.optString("msg")) {
                        "estimation" -> {
                            val rank = m.optInt("rank", -1)
                            if (rank != lastRank && rank >= 0) { lastRank = rank; log("Hunyuan3D-2mv: na fila, posição ${rank + 1}") }
                        }
                        "process_starts" -> progress(p0 + 0.1f * (p1 - p0))
                        "progress" -> progress(p0 + 0.5f * (p1 - p0))
                        "queue_full" -> throw CloudException("a fila do Hunyuan está cheia", transient = true)
                        "unexpected_error" -> throw CloudException("erro no Hunyuan: " + friendlyServer(m.optString("message", "?")))
                        "process_completed" -> {
                            progress(p1)
                            val out = m.optJSONObject("output") ?: JSONObject()
                            if (!m.optBoolean("success", true) || out.has("error") && !out.isNull("error")) {
                                val msg = out.optString("error", "").ifBlank { m.optString("title", "") }
                                throw CloudException("o Hunyuan deu erro" + if (msg.isNotBlank() && msg != "null") ": " + friendlyServer(msg) else "")
                            }
                            return out.optJSONArray("data") ?: JSONArray()
                        }
                        "close_stream" -> throw CloudException("o Hunyuan fechou a fila sem resultado")
                    }
                }
            }
        } finally { s.disconnect() }
    }

    private fun findGlb(v: Any?): String? {
        when (v) {
            is JSONObject -> {
                val path = v.optString("path", "")
                val url = v.optString("url", "")
                if (path.endsWith(".glb", true) || url.endsWith(".glb", true)) {
                    return when {
                        url.startsWith("http") -> url
                        url.startsWith("/") -> root + url
                        else -> "$root$prefix/file=$path"
                    }
                }
                val keys = v.keys()
                while (keys.hasNext()) findGlb(v.opt(keys.next()))?.let { return it }
            }
            is JSONArray -> for (i in 0 until v.length()) findGlb(v.opt(i))?.let { return it }
        }
        return null
    }

    private fun download(url: String): ByteArray {
        val c = open(url)
        try {
            if (c.responseCode !in 200..299) body(c, "download do modelo")
            val out = ByteArrayOutputStream(1 shl 20)
            c.inputStream.use { ins ->
                val buf = ByteArray(64 * 1024)
                var got = 0L
                while (true) {
                    check()
                    val n = ins.read(buf)
                    if (n < 0) break
                    out.write(buf, 0, n)
                    got += n
                    if (got > 300_000_000L) throw CloudException("o modelo recebido é grande demais")
                }
            }
            return out.toByteArray()
        } finally { c.disconnect() }
    }
}
