package com.genesis.motor

import android.app.Activity
import android.webkit.JavascriptInterface

/**
 * Gênesis v29–v31: funções do motor de modelos 3D e hologramas que a página (voz e configurações) chama.
 * window.GenesisNative.* — cada uma devolve logo (o trabalho pesado roda em segundo plano e avisa por __g29ev).
 */
class GenesisJs(private val act: Activity) {
    private inline fun safe(f: () -> String): String = try {
        if (!Genesis.ready()) "nao-pronto" else f()
    } catch (t: Throwable) {
        "erro:" + (t.message ?: t.javaClass.simpleName)
    }

    @JavascriptInterface fun available(): Boolean = Genesis.ready()
    @JavascriptInterface fun status(): String = safe { Genesis.status().toString() }
    @JavascriptInterface fun log(n: Int): String = safe { Genesis.logTail(n) }

    @JavascriptInterface fun genText(text: String, byParts: Boolean): String = safe { Genesis.genText(text, byParts) }
    @JavascriptInterface fun genImage(b64: String, label: String, hologram: Boolean): String = safe { Genesis.genImage(b64, label, hologram) }
    @JavascriptInterface fun pause(): String = safe { Genesis.pause() }
    @JavascriptInterface fun unpause(): String = safe { Genesis.unpause() }
    @JavascriptInterface fun cancel(): String = safe { Genesis.cancel() }
    @JavascriptInterface fun clearQueue(): String = safe { Genesis.clearQueue() }

    @JavascriptInterface fun parts(force: Boolean): String = safe { Genesis.parts(force) }
    @JavascriptInterface fun mergeParts(a: Int, b: Int): String = safe { Genesis.mergeParts(a, b) }
    @JavascriptInterface fun splitPart(i: Int): String = safe { Genesis.splitPart(i) }
    @JavascriptInterface fun refine(geometry: Boolean, detail: Boolean, raiseRes: Boolean): String = safe { Genesis.refine(geometry, detail, raiseRes) }
    @JavascriptInterface fun fix(): String = safe { Genesis.fix() }
    @JavascriptInterface fun edit(text: String): String = safe { Genesis.edit(text) }
    @JavascriptInterface fun smooth(): String = safe { Genesis.smooth() }
    @JavascriptInterface fun undo(): String = safe { Genesis.undo() }
    @JavascriptInterface fun redo(): String = safe { Genesis.redo() }

    @JavascriptInterface fun gallery(): String = safe { Genesis.gallery() }
    @JavascriptInterface fun openGallery(i: Int): String = safe { Genesis.openGallery(i) }
    @JavascriptInterface fun importModel(name: String, b64: String): String = safe { Genesis.importModel(name, b64) }
    @JavascriptInterface fun export(kind: String, mm: Float, separate: Boolean): String = safe { Genesis.export(kind, mm, separate) }
    @JavascriptInterface fun video(pyramid: Boolean, seconds: Int): String = safe { Genesis.video(pyramid, seconds) }

    /** Realidade aumentada do app com o visual do Gênesis. */
    /** v31: o modelo vai para a mesa dentro do HUD (camada do ARCore atrás da página), sem abrir outra tela. */
    @JavascriptInterface fun arOpen(): String = safe {
        com.genesis.assistente.MainActivity.arOpen()
        "ok"
    }
    /** v31: a página já soltou a câmera dela: liga a camada. Devolve "ok" ou o motivo. */
    @JavascriptInterface fun arStart(): String = safe { com.genesis.assistente.MainActivity.arStart().ifEmpty { "ok" } }
    @JavascriptInterface fun arClose(): String = safe { com.genesis.assistente.MainActivity.arStop("voz"); "ok" }
    @JavascriptInterface fun arTap(x: Float, y: Float) { com.genesis.assistente.MainActivity.arTap(x, y) }
    @JavascriptInterface fun arFrameDone() { com.genesis.assistente.MainActivity.arFrameDone() }
    @JavascriptInterface fun arCmd(c: String, v: Float): String = safe { GenesisAr.cmd(c, v) }
    @JavascriptInterface fun arAdd(query: String): String = safe { Genesis.arAdd(query) }
    @JavascriptInterface fun arRemove(query: String): String = safe { Genesis.arRemove(query) }

    /** Estúdio 3D (telas de toque do motor). */
    @JavascriptInterface fun studio(abrir: String): String = safe {
        act.runOnUiThread { Genesis.studio(act, abrir) }
        "ok"
    }

    @JavascriptInterface fun prefs(): String = safe { Genesis.prefs() }
    @JavascriptInterface fun setPref(key: String, value: String): Boolean = Genesis.ready() && Genesis.setPref(key, value)
    @JavascriptInterface fun setGroq(key: String, textModel: String, visionModel: String) {
        if (Genesis.ready()) Genesis.setGroq(key, textModel, visionModel)
    }
    @JavascriptInterface fun setCloudToken(token: String) {
        if (Genesis.ready()) Genesis.setCloudToken(token)
    }
    @JavascriptInterface fun setCfToken(token: String) {
        if (Genesis.ready()) Genesis.setCfToken(token)
    }
    @JavascriptInterface fun testCloudflare(): String = safe { Genesis.testCloudflare() }
    /** v32: objeto animado. */
    @JavascriptInterface fun animParts(): String = safe { Genesis.animParts() }
    @JavascriptInterface fun animate(spec: String): String = safe { Genesis.animate(spec) }
    @JavascriptInterface fun stopAnim(): String = safe { Genesis.stopAnim() }
    /** v32: esboço no ar → 3D (a imagem do traço vira a referência da frente). */
    @JavascriptInterface fun genSketch(b64: String, desc: String): String = safe { Genesis.genSketch(b64, desc) }
    /** v32: peça de reposição com medidas (spec JSON do Groq). */
    @JavascriptInterface fun genPart(spec: String, label: String): String = safe { Genesis.genPart(spec, label) }
    /** v32: escanear a sala (RA no HUD) e física na mesa. */
    @JavascriptInterface fun roomScan(on: Boolean): String = safe { com.genesis.assistente.MainActivity.roomScan(on) }
    @JavascriptInterface fun roomResult(): String = safe { com.genesis.assistente.MainActivity.roomResult() }
    @JavascriptInterface fun roomFits(len: Float, depth: Float): String = safe { com.genesis.assistente.MainActivity.roomFits(len, depth) }
    @JavascriptInterface fun physics(cmd: String): String = safe { GenesisAr.physics(cmd) }
    /** v31: resposta por voz à prévia da frente: "sim", "outra" ou "cancelar". */
    @JavascriptInterface fun previewAnswer(a: String): String = safe { Genesis.previewAnswer(a) }
}
