package to.wim.dealwatch.ui.home

import android.icu.text.NumberFormat
import android.icu.util.Currency
import androidx.compose.runtime.Composable
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.res.stringResource
import to.wim.dealwatch.R
import to.wim.dealwatch.check.CheckResult
import to.wim.dealwatch.check.Size
import to.wim.dealwatch.check.Status

/** One line for people, such as "€ 107,90 · size in stock". */
@Composable
fun resultText(result: CheckResult): String {
    val price = result.price
    if (result.status == Status.Ok && price != null) {
        val format = NumberFormat.getCurrencyInstance(LocalConfiguration.current.locales[0])
        format.currency = Currency.getInstance(result.currency ?: "EUR")
        val size =
            when (result.size) {
                Size.InStock -> R.string.size_in_stock
                Size.Listed -> R.string.size_listed
                Size.Unknown -> R.string.size_unknown
                Size.SoldOut, Size.NotAsked -> return format.format(price)
            }
        return stringResource(R.string.price_and_size, format.format(price), stringResource(size))
    }
    return stringResource(
        when (result.status) {
            Status.SoldOut -> if (result.size == Size.SoldOut) R.string.result_size_sold_out else R.string.result_sold_out
            Status.Gone -> R.string.result_gone
            Status.Blocked -> R.string.result_blocked
            Status.Refused -> R.string.result_other_site
            Status.Unreachable -> R.string.result_unreachable
            Status.Ambiguous -> R.string.result_ambiguous
            Status.Ok, Status.None -> R.string.result_none
        },
    )
}
