//! Prints the sections of a save and, for character saves, the progress report.
//! Usage: cargo run --example inspect -- <character.ksd> [world.ksd]

use ember_save::container::Container;

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let Some(path) = args.first() else {
        eprintln!("usage: inspect <character.ksd> [world.ksd]");
        std::process::exit(2);
    };
    let bytes = std::fs::read(path).expect("read save");
    let c = match Container::parse(&bytes) {
        Ok(c) => c,
        Err(e) => {
            eprintln!("{e}");
            std::process::exit(1);
        }
    };
    println!("{path}: version {} revision {}, {} sections", c.version, c.revision, c.sections.len());
    for s in &c.sections {
        let size = c.read(s).map(|d| d.len().to_string()).unwrap_or_else(|e| format!("error: {e}"));
        println!(
            "  {:<24} type {:>3} data v{:<4} {} {:>9} bytes stored, {:>9} bytes payload, checksum {}",
            s.name,
            s.type_id,
            s.data_version,
            if s.compressed { "zstd" } else { "raw " },
            s.size,
            size,
            if s.hash_ok { "ok" } else { "MISMATCH" }
        );
    }
    let world = args.get(1).map(|p| std::fs::read(p).expect("read world save"));
    match ember_save::analyse(&bytes, world.as_deref()) {
        Ok(report) => println!("{}", serde_json::to_string_pretty(&report).unwrap()),
        Err(e) => println!("(no progress report: {e})"),
    }
}
