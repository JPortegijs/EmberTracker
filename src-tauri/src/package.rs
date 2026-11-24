//! Running from the MSIX package (the Microsoft Store build).

use std::path::PathBuf;

/// The package family name, or None when the app wasn't installed from the MSIX package.
#[cfg(windows)]
fn family_name() -> Option<String> {
    #[link(name = "kernel32")]
    extern "system" {
        fn GetCurrentPackageFamilyName(length: *mut u32, name: *mut u16) -> i32;
    }
    const ERROR_INSUFFICIENT_BUFFER: i32 = 122;
    let mut length = 0;
    if unsafe { GetCurrentPackageFamilyName(&mut length, std::ptr::null_mut()) } != ERROR_INSUFFICIENT_BUFFER || length == 0 {
        return None;
    }
    let mut name = vec![0u16; length as usize];
    if unsafe { GetCurrentPackageFamilyName(&mut length, name.as_mut_ptr()) } != 0 {
        return None;
    }
    Some(String::from_utf16_lossy(&name[..length as usize - 1]))
}

#[cfg(not(windows))]
fn family_name() -> Option<String> {
    None
}

pub fn packaged() -> bool {
    family_name().is_some()
}

/// Where the packaged app keeps its local data. Windows redirects the package's writes to
/// `%LOCALAPPDATA%` into this folder, but the EML tools the app starts don't always get that
/// redirection, so everything they touch has to be addressed by its real path.
pub fn local_data_dir(identifier: &str) -> Option<PathBuf> {
    let family = family_name()?;
    let local = PathBuf::from(std::env::var_os("LOCALAPPDATA")?);
    Some(local.join("Packages").join(family).join("LocalCache").join("Local").join(identifier))
}
