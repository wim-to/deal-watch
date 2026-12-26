package to.wim.dealwatch

import org.junit.Assert.assertEquals
import org.junit.Test
import org.w3c.dom.Element
import java.io.File
import javax.xml.parsers.DocumentBuilderFactory

/**
 * Guards what Android's backup and phone-to-phone transfer may copy
 * (res/xml/data_extraction_rules.xml).
 */
class BackupRulesTest {
    // Unit tests run in the app module's folder.
    private val rulesFile = File("src/main/res/xml/data_extraction_rules.xml")

    /** The DataStore `backed_up_settings`, as `preferencesDataStore(name = "backed_up_settings")` names it. */
    private val onlySettings = listOf("include file datastore/backed_up_settings.preferences_pb")

    private fun rules(section: String): List<String> {
        val root = DocumentBuilderFactory.newInstance().newDocumentBuilder().parse(rulesFile).documentElement
        val children = (root.getElementsByTagName(section).item(0) as Element).childNodes
        return (0 until children.length)
            .map { children.item(it) }
            .filterIsInstance<Element>()
            .map { "${it.tagName} ${it.getAttribute("domain")} ${it.getAttribute("path")}" }
    }

    @Test
    fun `the app uses these rules`() {
        // Without this attribute Android would back up every file, sign-in tokens included.
        val application =
            DocumentBuilderFactory.newInstance().newDocumentBuilder()
                .parse(File("src/main/AndroidManifest.xml"))
                .documentElement.getElementsByTagName("application").item(0) as Element
        assertEquals("@xml/data_extraction_rules", application.getAttribute("android:dataExtractionRules"))
    }

    @Test
    fun `backup copies only the settings file`() {
        assertEquals(onlySettings, rules("cloud-backup"))
    }

    @Test
    fun `phone-to-phone transfer copies only the settings file`() {
        assertEquals(onlySettings, rules("device-transfer"))
    }
}
