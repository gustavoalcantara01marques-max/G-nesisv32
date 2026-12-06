package com.genesis.motor

import java.util.Locale
import kotlin.math.abs
import kotlin.math.max
import kotlin.math.min

/**
 * Conferência da imagem antes de gastar a nuvem do SF3D, feita na máscara do objeto (U²-Net do app):
 *  a) objeto encostado numa borda (margem mínima de 3% em cada lado) → cortado;
 *  b) objeto ocupando menos de 15% ou mais de 90% da imagem;
 *  c) mais de um objeto grande separado.
 * Kotlin puro (testado com máscaras sintéticas em ImageCheckTest).
 */
data class ImageVerdict(
    val ok: Boolean,
    val reasons: List<String>,
    /** fração da imagem ocupada pelo objeto (pixels do objeto / total) */
    val area: Float,
    /** menor margem às bordas, em fração do lado */
    val margin: Float,
    /** maior lado da caixa do objeto, em fração do lado da imagem (o ideal é ~0,8) */
    val extent: Float,
    /** objetos grandes separados */
    val blobs: Int,
    /** nota 0..100 (para escolher a “menos ruim” e para escolher sem o Groq) */
    val score: Float,
) {
    fun summary(): String = String.format(Locale.US, "margem %.1f%%, área %.0f%%, tamanho %.0f%%, %d objeto(s), nota %.0f",
        margin * 100, area * 100, extent * 100, blobs, score) + if (reasons.isEmpty()) " · aprovada" else " · " + reasons.joinToString("; ")
}

object ImageCheck {
    const val MIN_MARGIN = 0.03f
    const val MIN_AREA = 0.15f
    const val MAX_AREA = 0.90f
    private const val TH = 0.5f

    /** mask: valores 0..1 (1 = objeto), w×h. */
    fun check(mask: FloatArray, w: Int, h: Int): ImageVerdict {
        require(mask.size >= w * h && w > 0 && h > 0)
        // normaliza (a saída do U²-Net nem sempre vai até 1)
        var mx = 0f
        for (i in 0 until w * h) mx = max(mx, mask[i])
        val th = if (mx > 0f) TH * min(1f, mx) else 1f
        var n = 0
        var x0 = w; var y0 = h; var x1 = -1; var y1 = -1
        val fg = BooleanArray(w * h)
        for (y in 0 until h) for (x in 0 until w) {
            if (mask[y * w + x] >= th) {
                fg[y * w + x] = true
                n++
                if (x < x0) x0 = x; if (x > x1) x1 = x
                if (y < y0) y0 = y; if (y > y1) y1 = y
            }
        }
        if (n == 0) return ImageVerdict(false, listOf("nenhum objeto encontrado na imagem"), 0f, 0f, 0f, 0, 0f)
        val area = n.toFloat() / (w * h)
        val left = x0.toFloat() / w
        val top = y0.toFloat() / h
        val right = (w - 1 - x1).toFloat() / w
        val bottom = (h - 1 - y1).toFloat() / h
        val margin = min(min(left, right), min(top, bottom))
        val extent = max((x1 - x0 + 1).toFloat() / w, (y1 - y0 + 1).toFloat() / h)
        val blobs = bigBlobs(fg, w, h, n)
        val reasons = ArrayList<String>()
        val cut = ArrayList<String>()
        if (left < MIN_MARGIN) cut.add("esquerda")
        if (right < MIN_MARGIN) cut.add("direita")
        if (top < MIN_MARGIN) cut.add("de cima")
        if (bottom < MIN_MARGIN) cut.add("de baixo")
        if (cut.isNotEmpty()) reasons.add("objeto cortado: encosta na borda " + cut.joinToString(", "))
        if (area < MIN_AREA) reasons.add(String.format(Locale.US, "objeto pequeno demais (%.0f%% da imagem; mínimo 15%%)", area * 100))
        if (area > MAX_AREA) reasons.add(String.format(Locale.US, "objeto grande demais (%.0f%% da imagem; máximo 90%%)", area * 100))
        if (blobs > 1) reasons.add("há $blobs objetos grandes separados (o 3D precisa de um só)")
        // nota: margem (até 30), tamanho perto de 80% (até 40), área dentro da faixa (até 20), um objeto só (10)
        var score = 0f
        score += 30f * (margin / MIN_MARGIN).coerceIn(0f, 1f)
        score += 40f * (1f - abs(extent - 0.8f) / 0.8f).coerceIn(0f, 1f)
        score += 20f * when {
            area < MIN_AREA -> area / MIN_AREA
            area > MAX_AREA -> ((1f - area) / (1f - MAX_AREA)).coerceIn(0f, 1f)
            else -> 1f
        }
        score += if (blobs <= 1) 10f else 0f
        if (reasons.isNotEmpty()) score = min(score, 59f)
        return ImageVerdict(reasons.isEmpty(), reasons, area, margin, extent, blobs, score)
    }

    /** Conta as manchas grandes (≥ 15% da maior e ≥ 1% da imagem), numa grade reduzida, vizinhança de 8. */
    private fun bigBlobs(fg: BooleanArray, w: Int, h: Int, total: Int): Int {
        val step = max(1, max(w, h) / 160)
        val gw = (w + step - 1) / step
        val gh = (h + step - 1) / step
        val g = BooleanArray(gw * gh)
        for (y in 0 until h) for (x in 0 until w) if (fg[y * w + x]) g[(y / step) * gw + x / step] = true
        val lab = IntArray(gw * gh)
        val sizes = ArrayList<Int>()
        val stack = IntArray(gw * gh)
        var next = 0
        for (s in 0 until gw * gh) {
            if (!g[s] || lab[s] != 0) continue
            next++
            var sp = 0
            stack[sp++] = s
            lab[s] = next
            var cnt = 0
            while (sp > 0) {
                val q = stack[--sp]
                cnt++
                val qx = q % gw
                val qy = q / gw
                for (dy in -1..1) for (dx in -1..1) {
                    val nx = qx + dx
                    val ny = qy + dy
                    if (nx < 0 || ny < 0 || nx >= gw || ny >= gh) continue
                    val r = ny * gw + nx
                    if (g[r] && lab[r] == 0) { lab[r] = next; stack[sp++] = r }
                }
            }
            sizes.add(cnt)
        }
        if (sizes.isEmpty()) return 0
        val big = sizes.max()
        val minCells = max(0.15f * big, 0.01f * gw * gh)
        return sizes.count { it >= minCells }
    }

    /** Sem o Groq: a melhor é a de maior nota da conferência (entre as aprovadas, se houver). */
    fun bestIndex(vs: List<ImageVerdict>): Int {
        if (vs.isEmpty()) return -1
        val pool = vs.indices.filter { vs[it].ok }.ifEmpty { vs.indices.toList() }
        return pool.maxByOrNull { vs[it].score }!!
    }
}

/** Escolha da IA de visão: {"melhor": índice, "notas": [0-10 por imagem], "motivo": "..."}, já conferida. */
data class AiChoice(val best: Int, val notes: List<Float>, val reason: String)

object AiChoiceParser {
    /**
     * Lê e valida a resposta da IA. n = número de imagens enviadas. Aceita "melhor" de 0 a n-1 ou de 1 a n
     * (se o índice for 1..n e o 0 não aparecer, assume contagem a partir de 1 quando o texto disser "imagem N").
     * Devolve null se o JSON for inválido ou o índice estiver fora do intervalo.
     */
    fun parse(text: String, n: Int, oneBased: Boolean = false): AiChoice? {
        val j = MiniJson.firstObject(text) ?: return null
        val raw = (j["melhor"] ?: j["best"]) as? Double ?: return null
        if (raw != Math.floor(raw)) return null
        val idx = raw.toInt() - if (oneBased) 1 else 0
        if (idx < 0 || idx >= n) return null
        val notes = (j["notas"] ?: j["scores"]) as? List<*>
        val nf = notes?.map { (it as? Double)?.toFloat()?.coerceIn(0f, 10f) ?: -1f }.orEmpty()
        val reason = ((j["motivo"] ?: j["reason"]) as? String).orEmpty().trim()
        return AiChoice(idx, nf, reason)
    }
}

/** Pedido da imagem reescrito pela IA de texto: {"prompt", "partes_obrigatorias", "vista"}. */
data class FluxPrompt(val prompt: String, val parts: List<String>, val view: String)

/** v31: plano das várias vistas: descrição do objeto (sem palavras de câmera), partes e as vistas pedidas. */
class MvPlan(val desc: String, val parts: List<String>, val views: List<String>)

object FluxPrompts {
    /** Complemento fixo de todo pedido de imagem (o SF3D recebe UMA imagem: nunca folha com várias vistas). */
    const val SUFFIX = "the entire complete object, no part cut off, centered, occupying about 80% of the frame, " +
        "three-quarter view (front, side and part of the top visible at the same time), plain pure white background, " +
        "soft studio lighting, no harsh shadows, no text, no other objects, single object, single view, not a multi-view sheet"

    fun build(base: String): String {
        val b = base.trim().trimEnd('.', ',', ';')
        return if (b.isEmpty()) SUFFIX else "$b, $SUFFIX"
    }

    fun parse(text: String): FluxPrompt? {
        val j = MiniJson.firstObject(text) ?: return null
        val p = (j["prompt"] as? String)?.trim().orEmpty()
        if (p.length < 3) return null
        val parts = ((j["partes_obrigatorias"] ?: j["required_parts"]) as? List<*>)?.mapNotNull { (it as? String)?.trim()?.takeIf { s -> s.isNotEmpty() } }.orEmpty()
        val view = (j["vista"] as? String)?.trim().orEmpty().ifBlank { "three-quarter front-left" }
        return FluxPrompt(p, parts, view)
    }

    /** O prompt final: o da IA + as partes que precisam aparecer + o complemento fixo. */
    fun compose(fp: FluxPrompt): String {
        val sb = StringBuilder(fp.prompt.trim().trimEnd('.'))
        if (!fp.prompt.contains(fp.view, ignoreCase = true)) sb.append(", ").append(fp.view).append(" view")
        if (fp.parts.isNotEmpty()) sb.append(", clearly showing ").append(fp.parts.take(10).joinToString(", "))
        return build(sb.toString())
    }

    const val SYSTEM = """You write prompts for FLUX.1 [schnell], a text-to-image model. Its image is the ONLY input of Stable Fast 3D,
which reconstructs a 3D model from that single image, so the object must come out complete and coherent.
First think about the object from all six views (front, back, left side, right side, top and bottom) so that its shape,
proportions and every part are consistent; then describe it as seen in ONE three-quarter view (front, one side and part
of the top visible at the same time). List the parts that must be visible in that view (e.g. for a red sports car:
the 4 wheels, headlights, side mirrors, complete front and rear bumpers). Describe colors and materials.
Never ask for several views, turnarounds, character sheets, collages or split images: exactly one object, one view.
Do not add background, scenery, text, people or other objects. Write the prompt in English, at most 70 words.
The user may write in Portuguese.
Return ONLY JSON: {"prompt": "...", "partes_obrigatorias": ["..."], "vista": "three-quarter front-left"}"""

    fun user(request: String) = "User request: $request"

    const val PICK_SYSTEM = """You are the image judge of Gênesis, an app that turns ONE image into a 3D model with Stable Fast 3D.
You receive N candidate images (in order: image 0, image 1, ...), the request and the parts that must be visible.
Choose the best image for 3D reconstruction. Check: the whole object is inside the frame (nothing cut off), three-quarter
view (front, side and top visible), all required parts visible, clean plain background, one single object, sharp details,
no text. Give every image a score from 0 to 10.
Return ONLY JSON: {"melhor": index starting at 0, "notas": [score for each image], "motivo": "short reason in Brazilian Portuguese"}"""

    // ───────────── v31: várias vistas do mesmo objeto ─────────────

    /** Frente reta (vista frontal), para servir de referência às outras vistas e ao Hunyuan3D-2mv. */
    const val FRONT_SUFFIX = "seen straight from the front (orthographic front view, camera at the height of the object's center), " +
        "the entire complete object, no part cut off, centered, occupying about 80% of the frame, plain pure white background, " +
        "soft even studio lighting, no harsh shadows, no text, no other objects, single object, single view, not a multi-view sheet"

    /** As outras vistas (FLUX.2 klein com a frente como referência): mesmo objeto, só muda o lado. */
    fun viewPrompt(desc: String, v: ViewDef): String {
        val where = when (v.key) {
            "tras" -> "seen straight from the back (the camera went around to the rear of the object)"
            "esquerda" -> "seen straight from its left side (the camera turned 90 degrees to the left around the object, so the front of the object now points to the right edge of the image)"
            "direita" -> "seen straight from its right side (the camera turned 90 degrees to the right around the object, so the front of the object now points to the left edge of the image)"
            "cima" -> "seen straight from above (top view, looking down at the object; the front of the object is at the bottom of the image)"
            "baixo" -> "seen straight from below (bottom view, looking up at the underside; the front of the object is at the top of the image)"
            else -> "seen from the ${v.en} at 45 degrees, at the height of the object's center"
        }
        return "The exact same object as in the reference image (same shape, proportions, colors, materials and every detail), $where. " +
            "Object: ${desc.trim().trimEnd('.')}. The entire complete object, centered, occupying about 80% of the frame, plain pure white background, " +
            "soft even studio lighting, no text, no other objects, single view, not a multi-view sheet."
    }

    fun parseMv(text: String): MvPlan? {
        val j = MiniJson.firstObject(text) ?: return null
        val p = ((j["prompt"] ?: j["descricao"] ?: j["description"]) as? String)?.trim().orEmpty()
        if (p.length < 3) return null
        val parts = ((j["partes_obrigatorias"] ?: j["required_parts"]) as? List<*>)?.mapNotNull { (it as? String)?.trim()?.takeIf { s -> s.isNotEmpty() } }.orEmpty()
        val views = Views.plan((j["vistas"] ?: j["views"]) as? List<*>)
        return MvPlan(p, parts, views)
    }

    fun mvFront(plan: MvPlan): String {
        val sb = StringBuilder(plan.desc.trim().trimEnd('.'))
        if (plan.parts.isNotEmpty()) sb.append(", clearly showing ").append(plan.parts.take(10).joinToString(", "))
        return sb.append(", ").append(FRONT_SUFFIX).toString()
    }

    const val MV_SYSTEM = """You plan images for a 3D reconstruction that uses SEVERAL views of the SAME object (front, back, sides, top and bottom).
First imagine the object from every side so that its shape, proportions and parts are consistent. Then write:
- "prompt": a description of the object itself in English (shape, proportions, colors, materials, every part), at most 70 words,
  WITHOUT any camera or view words (the app adds the view for each image);
- "partes_obrigatorias": the parts that must exist (e.g. for a red sports car: 4 wheels, headlights, side mirrors, rear spoiler);
- "vistas": the views needed. Always: "frente", "tras", "esquerda", "direita", "cima", "baixo". If the object has more than four
  distinct sides (e.g. a hexagonal box, a complex machine), add the diagonals that show something new:
  "frente-esquerda", "frente-direita", "tras-esquerda", "tras-direita".
No background, scenery, text, people or other objects. The user may write in Portuguese.
Return ONLY JSON: {"prompt": "...", "partes_obrigatorias": ["..."], "vistas": ["frente", "tras", "esquerda", "direita", "cima", "baixo"]}"""

    const val MV_PICK_SYSTEM = """You are the image judge of Gênesis. These candidates are the FRONT VIEW of an object that will be the reference
for the other views (back, sides, top, bottom) and for a multi-view 3D reconstruction.
Choose the best: the whole object inside the frame (nothing cut off), seen straight from the front, all required parts visible,
clean plain white background, one single object, sharp details, no text. Give every image a score from 0 to 10.
Return ONLY JSON: {"melhor": index starting at 0, "notas": [score for each image], "motivo": "short reason in Brazilian Portuguese"}"""

    fun pickUser(request: String, parts: List<String>, n: Int) = buildString {
        append("Request: ").append(request).append('\n')
        if (parts.isNotEmpty()) append("Required parts: ").append(parts.joinToString(", ")).append('\n')
        append("There are ").append(n).append(" images, numbered 0 to ").append(n - 1).append(" in the order they were sent.")
    }
}
