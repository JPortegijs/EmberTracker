//! Tells the player when a newer EmberTracker is out, by asking GitHub for the latest release. Nothing is
//! downloaded or installed: the interface links to the release page. The Store build skips this.

use std::time::Duration;

use serde::Deserialize;

const LATEST_RELEASE_API: &str = "https://api.github.com/repos/JPortegijs/EmberTracker/releases/latest";
pub const RELEASES_PAGE: &str = "https://github.com/JPortegijs/EmberTracker/releases/latest";

#[derive(Deserialize)]
struct Release {
    tag_name: String,
    #[serde(default)]
    draft: bool,
    #[serde(default)]
    prerelease: bool,
}

/// `1.2.3` from `v1.2.3` or `1.2.3`; None for anything else.
fn parse(version: &str) -> Option<(u32, u32, u32)> {
    let mut parts = version.trim().trim_start_matches('v').split('.').map(|p| p.parse::<u32>().ok());
    let version = (parts.next()??, parts.next()??, parts.next()??);
    parts.next().is_none().then_some(version)
}

/// The latest release's version when it's newer than `current`. Errors (offline, rate limited) count as no update,
/// and so does running from the Store package, which the Store keeps up to date.
pub fn newer_than(current: &str) -> Option<String> {
    if crate::package::packaged() {
        return None;
    }
    let release: Release = ureq::get(LATEST_RELEASE_API)
        .set("User-Agent", concat!("EmberTracker/", env!("CARGO_PKG_VERSION")))
        .set("Accept", "application/vnd.github+json")
        .timeout(Duration::from_secs(10))
        .call()
        .ok()?
        .into_json()
        .ok()?;
    if release.draft || release.prerelease {
        return None;
    }
    let latest = parse(&release.tag_name)?;
    (latest > parse(current)?).then(|| release.tag_name.trim_start_matches('v').to_string())
}

#[cfg(test)]
mod tests {
    use super::parse;

    #[test]
    fn parses_release_tags() {
        assert_eq!(parse("v1.0.0"), Some((1, 0, 0)));
        assert_eq!(parse("0.10.2"), Some((0, 10, 2)));
        assert_eq!(parse("v1.0"), None);
        assert_eq!(parse("v1.0.0-beta"), None);
        assert!(parse("v0.10.0") > parse("v0.9.9"));
    }
}
