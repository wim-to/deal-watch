package to.wim.dealwatch

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import to.wim.dealwatch.check.ResultStore
import to.wim.dealwatch.ui.home.HomeScreen
import to.wim.dealwatch.ui.page.PageScreen
import to.wim.dealwatch.ui.theme.AppTheme

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        val store = ResultStore.of(this)
        setContent {
            AppTheme {
                var open by rememberSaveable { mutableStateOf<String?>(null) }
                val offer = store.offers.find { it.url == open }
                if (offer == null) {
                    HomeScreen(store, onOpen = { open = it.url })
                } else {
                    PageScreen(offer, store, onClose = { open = null })
                }
            }
        }
    }
}
