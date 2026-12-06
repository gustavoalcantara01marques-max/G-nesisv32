package com.genesis.motor

import java.io.IOException
import java.net.HttpURLConnection
import java.net.SocketTimeoutException
import java.net.URL
import java.net.UnknownHostException
import java.util.Base64

/** Erro da Cloudflare já em português. tipo: "rede", "token", "conta", "cota", "pedido", "servidor". */
class FluxException(msg: String, val kind: String, val transient: Boolean) : Exception(msg)

/**
 * Texto → imagem com o FLUX.1 [schnell] na Cloudflare Workers AI (substitui o SDXS, que rodava no celular).
 * POST {base}/accounts/{conta}/ai/run/@cf/black-forest-labs/flux-1-schnell
 * Authorization: Bearer {token} · corpo {"prompt", "steps" (4 a 8), "seed"} · resposta {"result":{"image": base64}}.
 * Erros temporários (429 de limite por minuto, 5xx, rede) tentam de novo sozinhos; token errado, conta errada e a
 * cota diária esgotada não (avisam o motivo). Kotlin puro: testado contra um servidor falso (FluxClientTest).
 */
class FluxClient(
    private val account: String,
    private val token: String,
    private val log: (String) -> Unit,
    private val retries: Int = 3,
    private val base: String = BASE,
    private val sleep: (Long) -> Unit = { Thread.sleep(it) },
    private val cancelled: () -> Boolean = { false },
    private val timeoutMs: Int = 90_000,
) {
    companion object {
        const val BASE = "https://api.cloudflare.com/client/v4"
        const val MODEL = "@cf/black-forest-labs/flux-1-schnell"
        /** v31: FLUX.2 [klein] 4B: aceita imagens de referência (as outras vistas do mesmo objeto). */
        const val KLEIN = "@cf/black-forest-labs/flux-2-klein-4b"
        const val MAX_PROMPT = 2048

        /** Traduz a resposta de erro da Cloudflare (código HTTP + corpo JSON) para português, com o motivo. */
        fun explain(code: Int, body: String): FluxException {
            val msgs = ArrayList<String>()
            val codes = ArrayList<Int>()
            try {
                @Suppress("UNCHECKED_CAST")
                val j = MiniJson.parse(body) as? Map<String, Any?>
                (j?.get("errors") as? List<*>)?.forEach { e ->
                    (e as? Map<*, *>)?.let { m ->
                        (m["message"] as? String)?.let { msgs.add(it) }
                        (m["code"] as? Double)?.let { codes.add(it.toInt()) }
                    }
                }
            } catch (_: JsonError) {
            }
            val raw = (msgs.joinToString("; ").ifBlank { body.take(160) }).trim()
            val low = raw.lowercase()
            val why = if (raw.isNotBlank()) " (Cloudflare: $raw)" else ""
            return when {
                low.contains("neuron") || low.contains("daily") || low.contains("allocation") || low.contains("quota") || 3036 in codes ->
                    FluxException("a cota diária grátis da Cloudflare (Workers AI) acabou; ela volta à meia-noite UTC (21h em Brasília)$why", "cota", false)
                code == 401 || code == 403 || 10000 in codes || 9109 in codes || low.contains("authentication") || low.contains("unauthorized") ->
                    FluxException("token da Cloudflare recusado: confira se é um token de API com permissão “Workers AI” e se foi copiado inteiro$why", "token", false)
                code == 404 || 7003 in codes || low.contains("could not route") || low.contains("account") && low.contains("not") ->
                    FluxException("ID da conta da Cloudflare não encontrado: copie o “Account ID” do painel da Cloudflare$why", "conta", false)
                code == 429 ->
                    FluxException("a Cloudflare pediu para esperar (muitas imagens em pouco tempo, 429)$why", "servidor", true)
                code >= 500 ->
                    FluxException("a Cloudflare está com problema agora (erro $code)$why", "servidor", true)
                code == 400 || code == 413 ->
                    FluxException("a Cloudflare recusou o pedido da imagem (erro $code)$why", "pedido", false)
                else -> FluxException("a Cloudflare respondeu com erro $code$why", "servidor", code >= 500)
            }
        }
    }

    init {
        if (account.isBlank() || token.isBlank())
            throw FluxException("falta configurar a Cloudflare: coloque o ID da conta e o token em Nuvem › Cloudflare (texto → imagem)", "token", false)
    }

    /** Gera a imagem e devolve os bytes (JPEG/PNG). steps: 4 a 8. */
    fun generate(prompt: String, steps: Int, seed: Long): ByteArray {
        val st = steps.coerceIn(4, 8)
        val body = "{\"prompt\":" + MiniJson.quote(prompt.take(MAX_PROMPT)) + ",\"steps\":" + st + ",\"seed\":" + (seed and 0x7fffffff) + "}"
        return retrying { once(body) }
    }

    /**
     * v31: outra vista do MESMO objeto, com o FLUX.2 [klein] usando a imagem da frente como referência
     * (multipart: prompt, seed, width, height e input_image_0 menor que 512 px).
     */
    fun generateRef(prompt: String, ref: ByteArray, seed: Long, size: Int = 1024): ByteArray =
        retrying { onceRef(prompt.take(MAX_PROMPT), ref, seed and 0x7fffffff, size.coerceIn(256, 1920)) }

    private fun retrying(call: () -> ByteArray): ByteArray {
        var attempt = 0
        while (true) {
            if (cancelled()) throw java.util.concurrent.CancellationException("cancelado")
            val err: FluxException = try {
                return call()
            } catch (e: FluxException) {
                e
            } catch (e: UnknownHostException) {
                FluxException("sem internet (não achei api.cloudflare.com)", "rede", true)
            } catch (e: SocketTimeoutException) {
                FluxException("a Cloudflare demorou demais para responder", "rede", true)
            } catch (e: IOException) {
                FluxException("falha de conexão com a Cloudflare: ${e.message ?: e.javaClass.simpleName}", "rede", true)
            }
            if (!err.transient || attempt >= retries) throw err
            attempt++
            val wait = 4000L * attempt
            log("Cloudflare: ${err.message}; tentando de novo em ${wait / 1000} s ($attempt de $retries)")
            sleep(wait)
        }
    }

    /** Teste do botão “Testar Cloudflare”: uma imagem pequena de 4 passos. Devolve o tamanho em bytes. */
    fun test(): Int = generate("a small red cube on a plain white background", 4, 1).size

    private fun onceRef(prompt: String, ref: ByteArray, seed: Long, size: Int): ByteArray {
        val boundary = "----genesis" + System.nanoTime()
        val c = URL("$base/accounts/${account.trim()}/ai/run/$KLEIN").openConnection() as HttpURLConnection
        try {
            c.requestMethod = "POST"
            c.connectTimeout = 20_000
            c.readTimeout = timeoutMs
            c.doOutput = true
            c.setRequestProperty("Authorization", "Bearer ${token.trim()}")
            c.setRequestProperty("Content-Type", "multipart/form-data; boundary=$boundary")
            c.setRequestProperty("User-Agent", "Genesis-Android")
            c.outputStream.use { os ->
                fun field(name: String, value: String) {
                    os.write("--$boundary\r\nContent-Disposition: form-data; name=\"$name\"\r\n\r\n".toByteArray(Charsets.UTF_8))
                    os.write(value.toByteArray(Charsets.UTF_8))
                    os.write("\r\n".toByteArray())
                }
                field("prompt", prompt)
                field("seed", seed.toString())
                field("width", size.toString())
                field("height", size.toString())
                os.write("--$boundary\r\nContent-Disposition: form-data; name=\"input_image_0\"; filename=\"frente.png\"\r\nContent-Type: image/png\r\n\r\n".toByteArray())
                os.write(ref)
                os.write("\r\n--$boundary--\r\n".toByteArray())
            }
            val code = c.responseCode
            val text = (if (code in 200..299) c.inputStream else c.errorStream)?.use { String(it.readBytes(), Charsets.UTF_8) } ?: ""
            if (code !in 200..299) throw explain(code, text)
            return decode(text)
        } finally {
            c.disconnect()
        }
    }

    private fun once(body: String): ByteArray {
        val c = URL("$base/accounts/${account.trim()}/ai/run/$MODEL").openConnection() as HttpURLConnection
        try {
            c.requestMethod = "POST"
            c.connectTimeout = 20_000
            c.readTimeout = timeoutMs
            c.doOutput = true
            c.setRequestProperty("Authorization", "Bearer ${token.trim()}")
            c.setRequestProperty("Content-Type", "application/json")
            c.setRequestProperty("User-Agent", "Genesis-Android")
            c.outputStream.use { it.write(body.toByteArray(Charsets.UTF_8)) }
            val code = c.responseCode
            val text = (if (code in 200..299) c.inputStream else c.errorStream)?.use { String(it.readBytes(), Charsets.UTF_8) } ?: ""
            if (code !in 200..299) throw explain(code, text)
            return decode(text)
        } finally {
            c.disconnect()
        }
    }

    /** Lê {"success":true,"result":{"image":"base64"}} (aceita também {"image":...} direto). */
    fun decode(text: String): ByteArray {
        @Suppress("UNCHECKED_CAST")
        val j = try { MiniJson.parse(text) as? Map<String, Any?> } catch (e: JsonError) { null }
            ?: throw FluxException("a Cloudflare respondeu algo que não é JSON: ${text.take(120)}", "servidor", true)
        if (j["success"] == false) throw explain(200, text)
        val r = (j["result"] as? Map<*, *>) ?: j
        val b64 = (r["image"] as? String)?.substringAfter("base64,")
            ?: throw FluxException("a Cloudflare respondeu sem a imagem", "servidor", true)
        val bytes = try { Base64.getMimeDecoder().decode(b64) } catch (e: IllegalArgumentException) {
            throw FluxException("a imagem da Cloudflare veio corrompida (base64 inválido)", "servidor", true)
        }
        if (bytes.size < 100) throw FluxException("a imagem da Cloudflare veio vazia", "servidor", true)
        return bytes
    }
}
