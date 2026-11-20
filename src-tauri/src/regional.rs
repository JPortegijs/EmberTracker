//! The user's Windows regional format. The WebView formats dates in the display language instead, so a
//! Dutch format on an English Windows would otherwise show a 12-hour US clock.

use serde::Serialize;

#[derive(Debug, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TimeFormat {
    /// BCP 47 locale of the regional format, such as `nl-NL`.
    pub locale: Option<String>,
    /// Whether the short time format uses a 12-hour clock.
    pub hour12: Option<bool>,
}

pub fn time_format() -> TimeFormat {
    #[cfg(windows)]
    {
        use winreg::{enums::HKEY_CURRENT_USER, RegKey};
        if let Ok(key) = RegKey::predef(HKEY_CURRENT_USER).open_subkey(r"Control Panel\International") {
            let locale = key.get_value::<String, _>("LocaleName").ok().filter(|l| !l.is_empty());
            let hour12 = key.get_value::<String, _>("sShortTime").ok().and_then(|p| hour12(&p));
            return TimeFormat { locale, hour12 };
        }
    }
    TimeFormat::default()
}

/// Windows time patterns write a 24-hour clock as `H` and a 12-hour one as `h`; quoted text is literal.
fn hour12(pattern: &str) -> Option<bool> {
    let unquoted: String = pattern.split('\'').step_by(2).collect();
    if unquoted.contains('H') {
        Some(false)
    } else if unquoted.contains('h') {
        Some(true)
    } else {
        None
    }
}

#[cfg(test)]
mod tests {
    use super::hour12;

    #[test]
    fn reads_the_clock_from_the_pattern() {
        assert_eq!(hour12("HH:mm"), Some(false));
        assert_eq!(hour12("h:mm tt"), Some(true));
        assert_eq!(hour12("'h'HH:mm"), Some(false));
        assert_eq!(hour12("mm"), None);
    }
}
