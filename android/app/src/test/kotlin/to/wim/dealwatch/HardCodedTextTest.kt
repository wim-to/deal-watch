package to.wim.dealwatch

import org.junit.Assert.assertEquals
import org.junit.Test
import java.io.File

/**
 * All user-visible text lives in res/values/strings.xml so it can be translated.
 * Android's lint only checks XML layouts for this, not Compose code, so this test does.
 */
class HardCodedTextTest {
    @Test
    fun `no composable shows text written straight into the code`() {
        // Unit tests run in the app module's folder.
        val found =
            File("src/main/kotlin").walkTopDown()
                .filter { it.extension == "kt" }
                .flatMap { file -> hardCodedTexts(file.readText()).map { "${file.path}: \"$it\"" } }
                .toList()
        assertEquals("Move this text to strings.xml (and every values-xx/strings.xml)", emptyList<String>(), found)
    }

    @Test
    fun `finds text in a composable and leaves other strings alone`() {
        listOf(
            """Text("Hello there")""",
            """    Text(text = "Tapped ${'$'}count times", style = x)""",
            """Icon(Icons.Default.Add, contentDescription = "Add")""",
            """TileItem(title = "Theme", summary = current)""",
            """Button(onClick = {}) { Text("OK") }""",
            "Text(\n    text = \"Hello there\",\n    style = x,\n)",
            "Text(\n    \"Hello there\",\n)",
            """ListItem(headlineContent = {}, supportingText = "More about this")""",
            """Text("See https://example.com")""",
        ).forEach { assertEquals(it, true, hardCodedTexts(it).isNotEmpty()) }
        listOf(
            """Text(stringResource(R.string.home_title))""",
            """Text("•")""",
            """Text("${'$'}count")""",
            """// Text("old example")""",
            "/* Text(\"old example\")\n   title = \"Old\" */",
            """animateFloatAsState(target, label = "alpha")""",
            """val key = stringPreferencesKey("theme")""",
            """Icon(painter, contentDescription = null)""",
        ).forEach { assertEquals(it, emptyList<String>(), hardCodedTexts(it)) }
    }

    /**
     * The string literals with a letter in them that a composable gets as its text, title or
     * description. Text built from an expression (`Text(if (on) "On" else "Off")`) is not found.
     */
    private fun hardCodedTexts(source: String): List<String> =
        TEXT_ARGUMENT.findAll(withoutComments(source))
            .map { it.groupValues[1] }
            .filter { text -> text.replace(TEMPLATE, "").any(Char::isLetter) }
            .toList()

    /** Removes comments, but not a "//" inside a string such as a web address. */
    private fun withoutComments(source: String): String =
        STRING_OR_COMMENT.replace(source) { if (it.value.startsWith("\"")) it.value else " " }

    private companion object {
        val TEXT_ARGUMENT =
            Regex(
                """(?:\bText\(\s*(?:text\s*=\s*)?""" +
                    """|\b(?:text|title|summary|headline|supportingText|contentDescription|placeholder)\s*=\s*)""" +
                    """"((?:[^"\\]|\\.)*)"""",
            )
        val STRING_OR_COMMENT = Regex(""""(?:[^"\\\n]|\\.)*"|//[^\n]*|/\*[\s\S]*?\*/""")
        val TEMPLATE = Regex("""\$\{[^}]*\}|\$\w+""")
    }
}
