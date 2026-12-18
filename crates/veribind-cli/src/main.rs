#![forbid(unsafe_code)]
use std::{
    env,
    fs::File,
    io::{self, Read, Write},
    process::ExitCode,
};
use veribind_core::{Audit, LIMIT, audit};
const HELP: &str = "veribind check <panel.json|-> [--json] [--fail-on review|flip|none]
Exit 0: completed, 1: policy triggered, 2: invalid input, command or I/O.
The default policy is none. Dates are read from the panel.";
fn run() -> Result<bool, String> {
    let mut args = env::args().skip(1);
    match args.next().as_deref() {
        Some("--version") => {
            println!("veribind {}", env!("CARGO_PKG_VERSION"));
            return Ok(false);
        }
        Some("--help" | "-h") => {
            println!("{HELP}");
            return Ok(false);
        }
        Some("check") => {}
        _ => return Err(HELP.into()),
    }
    let file = args.next().ok_or(HELP)?;
    let mut json = false;
    let mut policy = None;
    while let Some(a) = args.next() {
        match a.as_str() {
            "--json" if !json => json = true,
            "--fail-on" if policy.is_none() => policy = Some(args.next().ok_or(HELP)?),
            _ => return Err(HELP.into()),
        }
    }
    let input: Box<dyn Read> = if file == "-" {
        Box::new(io::stdin())
    } else {
        Box::new(File::open(file).map_err(|e| e.to_string())?)
    };
    let mut bytes = Vec::new();
    input
        .take(LIMIT as u64 + 1)
        .read_to_end(&mut bytes)
        .map_err(|e| e.to_string())?;
    let report = audit(&bytes)?;
    macro_rules! render {
        ($report:expr) => {{
            let report = $report;
            let fail = match policy.as_deref().unwrap_or("none") {
                "none" => false,
                "flip" => report.findings.iter().any(|f| f.flips > 0),
                "review" => report.review_count > 0,
                _ => return Err(HELP.into()),
            };
            let out = if json {
                serde_json::to_string_pretty(&report).map_err(|e| e.to_string())?
            } else {
                let mut s = format!(
                    "{} | {} -> {} | {} to review\n",
                    report.period, report.published, report.as_of, report.review_count
                );
                for f in &report.findings {
                    s += &format!(
                        "\n{}   {} {:?} -> {} {:?}   {:?}   flips={}{}",
                        f.id,
                        f.before.value.as_deref().unwrap_or("?"),
                        f.before.status,
                        f.after.value.as_deref().unwrap_or("?"),
                        f.after.status,
                        f.impact,
                        f.flips,
                        if f.review { "   REVIEW" } else { "" }
                    );
                }
                s
            };

            (out, fail)
        }};
    }
    let (out, fail) = match &report {
        Audit::Legacy(r) => render!(r),
        Audit::Multi(r) => render!(r),
    };
    writeln!(io::stdout().lock(), "{out}").map_err(|e| e.to_string())?;
    Ok(fail)
}
fn main() -> ExitCode {
    match run() {
        Ok(failed) => ExitCode::from(u8::from(failed)),
        Err(e) => {
            eprintln!("veribind: {e}");
            ExitCode::from(2)
        }
    }
}
