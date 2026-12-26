package to.wim.dealwatch.ui.theme

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.dynamicDarkColorScheme
import androidx.compose.material3.dynamicLightColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight

private val LightColors = lightColorScheme(
    primary = Color(0xFF3F51B5),
    secondary = Color(0xFF5C6BC0),
    tertiary = Color(0xFF7E57C2),
)

private val DarkColors = darkColorScheme(
    primary = Color(0xFFBAC3FF),
    secondary = Color(0xFFC5CAE9),
    tertiary = Color(0xFFD1C4E9),
)

/**
 * App theme: follows the phone's light/dark setting.
 *
 * With [dynamicColor] (the default) the colours come from the user's wallpaper (Material You,
 * always available because minSdk is 31). Set it to false to use the fixed brand colours above.
 */
@Composable
fun AppTheme(
    darkTheme: Boolean = isSystemInDarkTheme(),
    dynamicColor: Boolean = true,
    content: @Composable () -> Unit,
) {
    val colorScheme = when {
        dynamicColor && darkTheme -> dynamicDarkColorScheme(LocalContext.current)
        dynamicColor -> dynamicLightColorScheme(LocalContext.current)
        darkTheme -> DarkColors
        else -> LightColors
    }
    MaterialTheme(colorScheme = colorScheme, typography = AppTypography, content = content)
}

/** Material's type scale with bold screen titles (top bars, the title of a screen). */
private val AppTypography: Typography =
    with(Typography()) {
        copy(
            headlineLarge = headlineLarge.copy(fontWeight = FontWeight.SemiBold),
            titleLarge = titleLarge.copy(fontWeight = FontWeight.SemiBold),
        )
    }
