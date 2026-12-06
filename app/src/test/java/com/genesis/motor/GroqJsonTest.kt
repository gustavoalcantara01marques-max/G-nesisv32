package com.genesis.motor

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** Leitura das respostas JSON do Groq (escolha da imagem e prompt do FLUX). */
class GroqJsonTest {
    @Test
    fun escolhaValida() {
        val c = AiChoiceParser.parse("{\"melhor\": 2, \"notas\": [6, 7.5, 9], \"motivo\": \"rodas todas visíveis\"}", 3)
        assertNotNull(c)
        assertEquals(2, c!!.best)
        assertEquals(listOf(6f, 7.5f, 9f), c.notes)
        assertEquals("rodas todas visíveis", c.reason)
    }

    @Test
    fun escolhaComTextoEPensamentoAntes() {
        val c = AiChoiceParser.parse("<think>{\"melhor\":0}</think>Resposta: {\"melhor\": 1, \"notas\": [5, 8], \"motivo\": \"ok\"} fim", 2)
        assertEquals(1, c!!.best)
    }

    @Test
    fun jsonInvalido() {
        assertNull(AiChoiceParser.parse("a melhor é a segunda", 3))
        assertNull(AiChoiceParser.parse("{\"melhor\": 1, \"notas\": [5, 8", 3))
        assertNull(AiChoiceParser.parse("{\"motivo\": \"sem índice\"}", 3))
        assertNull(AiChoiceParser.parse("{\"melhor\": \"1\"}", 3))
        assertNull(AiChoiceParser.parse("{\"melhor\": 1.5}", 3))
    }

    @Test
    fun indiceForaDoIntervalo() {
        assertNull(AiChoiceParser.parse("{\"melhor\": 3, \"notas\": [1,2,3]}", 3))
        assertNull(AiChoiceParser.parse("{\"melhor\": -1}", 3))
        assertEquals(2, AiChoiceParser.parse("{\"melhor\": 3}", 3, oneBased = true)!!.best)
    }

    @Test
    fun notasFicamEntre0e10() {
        val c = AiChoiceParser.parse("{\"melhor\":0,\"notas\":[15,-2,\"x\"]}", 3)!!
        assertEquals(listOf(10f, 0f, -1f), c.notes)
    }

    @Test
    fun promptDoFlux() {
        val fp = FluxPrompts.parse("{\"prompt\": \"red sports car\", \"partes_obrigatorias\": [\"4 wheels\", \"headlights\", \"side mirrors\"], \"vista\": \"three-quarter front-left\"}")
        assertNotNull(fp)
        val full = FluxPrompts.compose(fp!!)
        assertTrue(full.startsWith("red sports car, three-quarter front-left view, clearly showing 4 wheels, headlights, side mirrors"))
        assertTrue(full.endsWith(FluxPrompts.SUFFIX))
        assertTrue(full.contains("plain pure white background"))
        assertTrue(full.contains("not a multi-view sheet"))
    }

    @Test
    fun promptDoFluxInvalido() {
        assertNull(FluxPrompts.parse("sem json"))
        assertNull(FluxPrompts.parse("{\"partes_obrigatorias\": []}"))
        assertNull(FluxPrompts.parse("{\"prompt\": \"\"}"))
        val fp = FluxPrompts.parse("{\"prompt\": \"a vase\"}")!!
        assertEquals("three-quarter front-left", fp.view)
        assertTrue(fp.parts.isEmpty())
    }

    @Test
    fun semGroqUsaPedidoMaisComplemento() {
        assertEquals("a blue mug, " + FluxPrompts.SUFFIX, FluxPrompts.build("a blue mug."))
    }

    @Test
    fun miniJsonEscapes() {
        @Suppress("UNCHECKED_CAST")
        val j = MiniJson.parse("{\"a\":\"ç\\u00e3o \\\"x\\\"\\n\",\"b\":[true,false,null,-1.5e2]}") as Map<String, Any?>
        assertEquals("ç\u00e3o \"x\"\n", j["a"])
        assertEquals(listOf(true, false, null, -150.0), j["b"])
        assertEquals("\"a\\\"b\\\\c\\n\"", MiniJson.quote("a\"b\\c\n"))
    }
}
