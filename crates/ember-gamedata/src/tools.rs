//! The Enshrouded Mod Loader (EML) tools by Brabb3l: `kfc-parser.exe` reads game resources and
//! `emm.exe` runs the read-only export mod. They're downloaded once and checked against fixed hashes.

use std::{
    fs,
    io::{self, Read},
    path::{Path, PathBuf},
    process::Command,
};

use sha2::{Digest, Sha256};

const EML_VERSION: &str = "v0.2.0";
const TOOLS: [(&str, &str); 2] = [
    ("emm.exe", "b1133f6b8ea7000596cc7710901bd8307b48165b0e650c0487a611d90ea49305"),
    ("kfc-parser.exe", "b5384a926885a0b59da0a2475ff1fd1c2a0679156e2dbcdb52d1899aabc85b75"),
];

pub struct Tools {
    pub kfc_parser: PathBuf,
    pub emm: PathBuf,
}

fn sha256(path: &Path) -> io::Result<String> {
    let mut hasher = Sha256::new();
    io::copy(&mut fs::File::open(path)?, &mut hasher)?;
    Ok(hasher.finalize().iter().map(|b| format!("{b:02x}")).collect())
}

fn download(url: &str, dest: &Path) -> Result<(), String> {
    let response = ureq::get(url).call().map_err(|e| format!("couldn't download {url}: {e}"))?;
    let mut bytes = Vec::new();
    response.into_reader().read_to_end(&mut bytes).map_err(|e| format!("couldn't download {url}: {e}"))?;
    fs::write(dest, bytes).map_err(|e| format!("couldn't save {}: {e}", dest.display()))
}

/// Makes sure both tools are in `dir`, downloading any that are missing or don't match their hash.
pub fn ensure(dir: &Path) -> Result<Tools, String> {
    fs::create_dir_all(dir).map_err(|e| format!("couldn't create {}: {e}", dir.display()))?;
    for (name, hash) in TOOLS {
        let path = dir.join(name);
        if sha256(&path).is_ok_and(|h| h == hash) {
            continue;
        }
        let partial = dir.join(format!("{name}.download"));
        download(&format!("https://github.com/Brabb3l/kfc-parser/releases/download/{EML_VERSION}/{name}"), &partial)?;
        if sha256(&partial).map_err(|e| e.to_string())? != hash {
            let _ = fs::remove_file(&partial);
            return Err(format!("the downloaded {name} doesn't match its expected checksum"));
        }
        fs::rename(&partial, &path).map_err(|e| format!("couldn't save {}: {e}", path.display()))?;
    }
    Ok(Tools { kfc_parser: dir.join("kfc-parser.exe"), emm: dir.join("emm.exe") })
}

/// A command that doesn't flash a console window when started from the app.
pub fn hidden_command(program: &Path) -> Command {
    #[allow(unused_mut)]
    let mut command = Command::new(program);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        command.creation_flags(CREATE_NO_WINDOW);
    }
    command
}

/// Whether Enshrouded is running; EML needs the game files unlocked.
pub fn game_running() -> bool {
    #[cfg(windows)]
    {
        let output = hidden_command(Path::new("tasklist")).args(["/FI", "IMAGENAME eq enshrouded.exe", "/NH"]).output();
        output.is_ok_and(|o| String::from_utf8_lossy(&o.stdout).to_lowercase().contains("enshrouded.exe"))
    }
    #[cfg(not(windows))]
    false
}
