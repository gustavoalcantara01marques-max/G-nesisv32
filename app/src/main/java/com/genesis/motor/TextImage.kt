package com.genesis.motor

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import java.util.Locale

/** Ajustes da Cloudflare (ficam só neste aparelho, como a chave do Groq). */
data class FluxSettings(val account: String, val token: String, val steps: Int, val images: Int) {
    val ready get() = account.isNotBlank() && token.isNotBlank()

    companion object {
        fun load(ctx: Context): FluxSettings {
            val p = Settings.prefs(ctx)
            return FluxSettings(
                p.getString("cfAccount", "")?.trim().orEmpty(),
                p.getString("cfToken", "")?.trim().orEmpty(),
                p.getInt("cfSteps", 4).coerceIn(4, 8),
                p.getInt("cfImages", 3).coerceIn(2, 4),
            )
        }

        fun save(ctx: Context, f: FluxSettings) {
            Settings.prefs(ctx).edit().putString("cfAccount", f.account.trim()).putString("cfToken", f.token.trim())
                .putInt("cfSteps", f.steps.coerceIn(4, 8)).putInt("cfImages", f.images.coerceIn(2, 4)).apply()
        }
    }
}

/**
 * Texto → imagem para o 3D (v11 do motor): FLUX.1 [schnell] na Cloudflare.
 *  1. o pedido vira prompt pensado para o 3D (IA de texto do Groq, ou tradução + complemento fixo);
 *  2. gera de 2 a 4 imagens com seeds diferentes;
 *  3. confere cada uma (U²-Net: cortada, pequena/grande demais, vários objetos) e refaz a reprovada até 3 vezes;
 *  4. a IA de visão escolhe a melhor entre as aprovadas (ou a conferência escolhe, sem o Groq).
 * Nada é simulado: se a Cloudflare falhar, o erro (em português) para a geração e aparece no Registro.
 */
class TextImage(
    private val ctx: Context,
    private val mask: (Bitmap) -> FloatArray?,
    private val log: (String) -> Unit,
    private val cancelled: () -> Boolean,
) {
    class Result(val image: Bitmap, val prompt: String, val verdict: ImageVerdict?)

    private class Cand(val img: Bitmap, val seed: Long, val v: ImageVerdict?)

    private fun client(f: FluxSettings) = FluxClient(f.account, f.token, log, retries = 3, cancelled = cancelled)

    /** O pedido do usuário → prompt do FLUX (com a IA, se houver chave do Groq). */
    fun promptFor(request: String, groq: GroqClient?, translate: Boolean): FluxPrompt {
        if (groq != null) {
            try {
                val j = groq.chatJson(FluxPrompts.SYSTEM, FluxPrompts.user(request), temperature = 0.4)
                val fp = FluxPrompts.parse(j.toString())
                if (fp != null) {
                    log("IA: prompt da imagem (vista ${fp.view})" + if (fp.parts.isNotEmpty()) "; partes que precisam aparecer: " + fp.parts.joinToString(", ") else "")
                    return fp
                }
                log("ERRO: a IA respondeu o prompt sem o campo \"prompt\"; usando o pedido traduzido")
            } catch (e: java.util.concurrent.CancellationException) {
                throw e
            } catch (e: Exception) {
                log("ERRO: a IA de texto (Groq) não preparou o prompt: ${e.message}; usando o pedido traduzido")
            }
        }
        val en = if (translate) PromptTranslator.toEnglish(request) { log(it) } else request
        return FluxPrompt(en, emptyList(), "three-quarter front-left")
    }

    /** Uma imagem conferida (até 3 tentativas), para peças e hologramas. */
    fun single(prompt: String, progress: (Float) -> Unit): Result {
        val f = FluxSettings.load(ctx)
        val c = client(f)
        val full = FluxPrompts.build(prompt)
        log("prompt da imagem: $full")
        val tries = ArrayList<Cand>()
        for (t in 0 until 3) {
            val cand = generateOne(c, f, full, t)
            tries.add(cand)
            progress((t + 1) / 3f)
            if (cand.v == null || cand.v.ok) return Result(cand.img, full, cand.v)
        }
        val best = tries.maxBy { it.v?.score ?: 0f }
        log("⚠ as 3 imagens foram reprovadas na conferência; usando a menos ruim (${best.v?.summary()})")
        return Result(best.img, full, best.v)
    }

    /** O fluxo completo: N imagens aprovadas → a melhor. */
    fun best(request: String, fp: FluxPrompt, groq: GroqClient?, progress: (Float) -> Unit): Result {
        val full = FluxPrompts.compose(fp)
        return bestOf(request, full, fp.parts, groq, FluxPrompts.PICK_SYSTEM, progress)
    }

    // ───────────── v31: várias vistas do mesmo objeto ─────────────

    /** O pedido → descrição do objeto, partes e quais vistas gerar (com o Groq; sem ele, as 6 vistas padrão). */
    fun planViews(request: String, groq: GroqClient?, translate: Boolean): MvPlan {
        if (groq != null) {
            try {
                val j = groq.chatJson(FluxPrompts.MV_SYSTEM, FluxPrompts.user(request), temperature = 0.4)
                val p = FluxPrompts.parseMv(j.toString())
                if (p != null) {
                    log("IA: vistas planejadas: " + p.views.joinToString(", ") { Views.ALL[it]?.nome ?: it } +
                        if (p.parts.isNotEmpty()) "; partes: " + p.parts.joinToString(", ") else "")
                    return p
                }
                log("ERRO: a IA respondeu o plano das vistas sem o campo \"prompt\"; usando o pedido traduzido e as 6 vistas padrão")
            } catch (e: java.util.concurrent.CancellationException) {
                throw e
            } catch (e: Exception) {
                log("ERRO: a IA de texto (Groq) não planejou as vistas: ${e.message}; usando o pedido traduzido e as 6 vistas padrão")
            }
        }
        val en = if (translate) PromptTranslator.toEnglish(request) { log(it) } else request
        return MvPlan(en, emptyList(), Views.DEFAULT)
    }

    /** A FRENTE: 2 a 4 imagens conferidas e a melhor (escolhida pela IA de visão ou pela conferência). */
    fun front(request: String, plan: MvPlan, groq: GroqClient?, progress: (Float) -> Unit): Result =
        bestOf(request, FluxPrompts.mvFront(plan), plan.parts, groq, FluxPrompts.MV_PICK_SYSTEM, progress)

    /**
     * As outras vistas com o FLUX.2 [klein], usando a frente como referência (o mesmo objeto).
     * Cada uma é conferida (U²-Net) e refeita até 3 vezes. Se o klein não estiver disponível na conta, usa o
     * FLUX.1 schnell sem referência e AVISA (as vistas podem não combinar 100%).
     */
    fun otherViews(plan: MvPlan, front: Bitmap, progress: (Float) -> Unit): Map<String, Result> {
        val f = FluxSettings.load(ctx)
        val c = client(f)
        val ref = refPng(front)
        val keys = plan.views.filter { it != "frente" }
        val out = LinkedHashMap<String, Result>()
        var kleinOk = true
        for ((n, key) in keys.withIndex()) {
            val def = Views.ALL[key] ?: continue
            val prompt = FluxPrompts.viewPrompt(plan.desc, def)
            val tries = ArrayList<Cand>()
            for (t in 0 until 3) {
                if (cancelled()) throw java.util.concurrent.CancellationException("cancelado")
                val seed = (System.nanoTime() / 1000 + (n * 3 + t) * 7919L) and 0x7fffffff
                val t0 = System.nanoTime()
                val bytes = try {
                    if (kleinOk) c.generateRef(prompt, ref, seed) else c.generate(prompt, f.steps, seed)
                } catch (e: FluxException) {
                    if (kleinOk && e.kind == "pedido") {
                        kleinOk = false
                        log("⚠ o FLUX.2 [klein] (vistas com referência) não respondeu nesta conta: ${e.message}. Uso o FLUX.1 schnell sem referência; as vistas podem não combinar 100%.")
                        c.generate(prompt, f.steps, seed)
                    } else throw IllegalStateException("Cloudflare (vista ${def.nome}): ${e.message}", e)
                }
                val img = BitmapFactory.decodeByteArray(bytes, 0, bytes.size)
                    ?: throw IllegalStateException("Cloudflare: a imagem da vista ${def.nome} não abriu (${bytes.size} bytes)")
                val m = mask(img)
                val v = m?.let { val side = kotlin.math.sqrt(it.size.toDouble()).toInt(); ImageCheck.check(it, side, side) }
                log(String.format(Locale.US, "vista %s: %s gerou %dx%d em %.1f s%s", def.nome, if (kleinOk) "FLUX.2 klein" else "FLUX.1 schnell",
                    img.width, img.height, (System.nanoTime() - t0) / 1e9, v?.let { " — " + it.summary() } ?: ""))
                val cand = Cand(img, seed, v)
                tries.add(cand)
                if (v == null || v.ok) break
                if (t < 2) log("vista ${def.nome}: reprovada (${v.reasons.joinToString("; ")}); gerando de novo")
            }
            val pick = tries.firstOrNull { it.v == null || it.v.ok } ?: tries.maxBy { it.v?.score ?: 0f }.also {
                log("⚠ vista ${def.nome}: as 3 tentativas foram reprovadas; usando a menos ruim (${it.v?.summary()})")
            }
            out[key] = Result(pick.img, prompt, pick.v)
            progress((n + 1).toFloat() / keys.size)
        }
        return out
    }

    /** v32: a frente a partir do ESBOÇO (o traço vira a referência do FLUX.2 klein). Até 3 tentativas conferidas. */
    fun fromSketch(plan: MvPlan, sketch: Bitmap, progress: (Float) -> Unit): Result {
        val c = client(FluxSettings.load(ctx))
        val ref = refPng(sketch)
        val prompt = "Turn this rough hand-drawn sketch into a realistic photo of the real object: ${plan.desc.trim().trimEnd('.')}. " +
            "Keep the shape, proportions and parts of the drawing. " + FluxPrompts.FRONT_SUFFIX
        log("prompt do esboço (FLUX.2 klein): $prompt")
        val tries = ArrayList<Cand>()
        for (t in 0 until 3) {
            if (cancelled()) throw java.util.concurrent.CancellationException("cancelado")
            val seed = (System.nanoTime() / 1000 + t * 7919L) and 0x7fffffff
            val bytes = try { c.generateRef(prompt, ref, seed) } catch (e: FluxException) {
                throw IllegalStateException("Cloudflare (esboço): ${e.message}", e)
            }
            val img = BitmapFactory.decodeByteArray(bytes, 0, bytes.size) ?: throw IllegalStateException("a imagem do esboço não abriu")
            val m = mask(img)
            val v = m?.let { val side = kotlin.math.sqrt(it.size.toDouble()).toInt(); ImageCheck.check(it, side, side) }
            log("esboço → imagem ${t + 1}: ${v?.summary() ?: "sem conferência"}")
            tries.add(Cand(img, seed, v))
            progress((t + 1) / 3f)
            if (v == null || v.ok) break
        }
        val pick = tries.firstOrNull { it.v == null || it.v.ok } ?: tries.maxBy { it.v?.score ?: 0f }
        return Result(pick.img, prompt, pick.v)
    }

    /** A frente como referência do klein: PNG com o lado maior < 512 px. */
    private fun refPng(b: Bitmap): ByteArray {
        val s = 511f / maxOf(b.width, b.height)
        val r = if (s < 1f) Bitmap.createScaledBitmap(b, maxOf(1, (b.width * s).toInt()), maxOf(1, (b.height * s).toInt()), true) else b
        val o = java.io.ByteArrayOutputStream()
        r.compress(Bitmap.CompressFormat.PNG, 100, o)
        return o.toByteArray()
    }

    private fun bestOf(request: String, full: String, parts: List<String>, groq: GroqClient?, pickSystem: String, progress: (Float) -> Unit): Result {
        val f = FluxSettings.load(ctx)
        val c = client(f)
        log("prompt da imagem (FLUX.1 schnell, ${f.steps} passos): $full")
        val n = f.images
        val total = n * 3
        var done = 0
        val approved = ArrayList<Cand>()
        val rejected = ArrayList<Cand>()
        for (slot in 0 until n) {
            for (t in 0 until 3) {
                val cand = generateOne(c, f, full, slot * 3 + t, "imagem ${slot + 1} de $n")
                done++
                progress(done.toFloat() / total)
                if (cand.v == null || cand.v.ok) { approved.add(cand); break }
                rejected.add(cand)
                if (t < 2) log("imagem ${slot + 1}: reprovada (${cand.v.reasons.joinToString("; ")}); gerando outra com outra seed")
                else log("imagem ${slot + 1}: reprovada 3 vezes; seguindo")
            }
            progress((slot + 1).toFloat() / n)
        }
        if (approved.isEmpty()) {
            val best = rejected.maxBy { it.v?.score ?: 0f }
            log("⚠ nenhuma imagem passou na conferência; usando a menos ruim (${best.v?.summary()}). O 3D pode sair cortado ou com sobras.")
            return Result(best.img, full, best.v)
        }
        log("${approved.size} imagem(ns) aprovada(s) de ${approved.size + rejected.size} gerada(s)")
        if (approved.size == 1) return Result(approved[0].img, full, approved[0].v)
        val idx = choose(request, parts, approved, groq, pickSystem)
        return Result(approved[idx].img, full, approved[idx].v)
    }

    private fun choose(request: String, parts: List<String>, list: List<Cand>, groq: GroqClient?, pickSystem: String): Int {
        if (groq != null) {
            try {
                val small = list.map { Bitmap.createScaledBitmap(it.img, 512, 512 * it.img.height / it.img.width, true) }
                val j = groq.chatJson(pickSystem, FluxPrompts.pickUser(request, parts, list.size), small, 0.1)
                val ch = AiChoiceParser.parse(j.toString(), list.size)
                if (ch != null) {
                    val notes = if (ch.notes.isNotEmpty()) ch.notes.mapIndexed { i, s -> "imagem ${i + 1}: " + (if (s < 0) "?" else String.format(Locale.US, "%.0f", s)) }.joinToString(", ") else "sem notas"
                    log("IA de visão escolheu a imagem ${ch.best + 1} ($notes)" + if (ch.reason.isNotBlank()) ": ${ch.reason}" else "")
                    return ch.best
                }
                log("ERRO: a IA de visão respondeu um JSON inválido para a escolha (${j.toString().take(160)}); fica a primeira imagem aprovada")
                return 0
            } catch (e: java.util.concurrent.CancellationException) {
                throw e
            } catch (e: Exception) {
                log("ERRO: a IA de visão (Groq) não escolheu a imagem: ${e.message}; fica a primeira aprovada")
                return 0
            }
        }
        val vs = list.map { it.v!! }
        val i = ImageCheck.bestIndex(vs)
        log("sem a chave do Groq: escolhida pela conferência a imagem ${i + 1} (" +
            vs.mapIndexed { k, v -> "imagem ${k + 1}: nota ${v.score.toInt()}" }.joinToString(", ") + ")")
        return i
    }

    private fun generateOne(c: FluxClient, f: FluxSettings, prompt: String, salt: Int, what: String = "imagem"): Cand {
        if (cancelled()) throw java.util.concurrent.CancellationException("cancelado")
        val seed = (System.nanoTime() / 1000 + salt * 7919L) and 0x7fffffff
        val t0 = System.nanoTime()
        val bytes = try {
            c.generate(prompt, f.steps, seed)
        } catch (e: FluxException) {
            throw IllegalStateException("Cloudflare: ${e.message}", e)
        }
        val img = BitmapFactory.decodeByteArray(bytes, 0, bytes.size)
            ?: throw IllegalStateException("Cloudflare: a imagem recebida não abriu (${bytes.size} bytes)")
        log(String.format(Locale.US, "%s: FLUX gerou %dx%d em %.1f s (seed %d)", what, img.width, img.height, (System.nanoTime() - t0) / 1e9, seed))
        val m = mask(img)
        if (m == null) {
            log("ERRO: o recorte do objeto (U²-Net) não rodou; esta imagem segue sem a conferência")
            return Cand(img, seed, null)
        }
        val side = kotlin.math.sqrt(m.size.toDouble()).toInt()
        val v = ImageCheck.check(m, side, side)
        log("$what: conferência — ${v.summary()}")
        return Cand(img, seed, v)
    }
}
