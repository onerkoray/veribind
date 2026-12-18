//! Wire format and semantic checks for a single, coherent observation panel.
#![forbid(unsafe_code)]
use serde::{Deserialize, Serialize};
use std::collections::BTreeSet;
pub const LIMIT: usize = 1_048_576;
pub const SCALE: i128 = 1_000_000_000;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Unit {
    Percent,
    Pp,
    Bps,
    Count,
    Index,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Op {
    Ge,
    Gt,
    Le,
    Lt,
    Eq,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Panel {
    pub version: u8,
    pub period: String,
    pub context: String,
    pub published: String,
    pub as_of: String,
    pub series: Vec<Series>,
    pub releases: Vec<Release>,
    pub claims: Vec<Claim>,
}
#[derive(Debug, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Series {
    pub id: String,
    pub label: String,
    pub unit: Unit,
}
#[derive(Debug, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Release {
    pub date: String,
    pub label: String,
    pub source: String,
    pub observations: Vec<Observation>,
}
#[derive(Debug, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Observation {
    pub id: String,
    pub value: String,
}
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Claim {
    pub id: String,
    pub left: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub minus: Option<String>,
    pub op: Op,
    pub threshold: String,
    pub unit: Unit,
}

/// At most 18 integral and 9 fractional digits. Even a difference of
/// two differences stays strictly within i128.
pub fn decimal(s: &str) -> Result<i128, String> {
    let abs = s.strip_prefix('-').unwrap_or(s);
    let (a, b) = abs.split_once('.').unwrap_or((abs, ""));
    if a.is_empty()
        || a.len() > 18
        || b.len() > 9
        || abs.ends_with('.')
        || (a.len() > 1 && a.starts_with('0'))
        || !a.bytes().chain(b.bytes()).all(|x| x.is_ascii_digit())
    {
        return Err("invalid decimal (expected up to 18 integral and 9 fractional digits)".into());
    }
    let n = abs
        .bytes()
        .filter(|c| *c != b'.')
        .fold(0i128, |n, c| n * 10 + i128::from(c - b'0'))
        * 10i128.pow(9 - b.len() as u32);
    Ok(if s.starts_with('-') { -n } else { n })
}
pub fn display(n: i128) -> String {
    let a = n.unsigned_abs();
    let scale = SCALE as u128;
    let s = format!(
        "{}{}.{:09}",
        if n < 0 { "-" } else { "" },
        a / scale,
        a % scale
    );
    s.trim_end_matches('0').trim_end_matches('.').to_string()
}
/// Canonical proleptic Gregorian YYYY-MM-DD. This also makes lexical ordering valid.
fn date(s: &str) -> bool {
    let [a, b, c, d, b'-', m, n, b'-', p, q] = *s.as_bytes() else {
        return false;
    };
    if ![a, b, c, d, m, n, p, q].iter().all(u8::is_ascii_digit) {
        return false;
    }
    let pair = |x: u8, y: u8| (x - b'0') * 10 + (y - b'0');
    let year = u16::from(pair(a, b)) * 100 + u16::from(pair(c, d));
    let leap = year % 4 == 0 && (year % 100 != 0 || year % 400 == 0);
    let end = match pair(m, n) {
        2 if leap => 29,
        2 => 28,
        4 | 6 | 9 | 11 => 30,
        1 | 3 | 5 | 7 | 8 | 10 | 12 => 31,
        _ => return false,
    };
    year > 0 && (1..=end).contains(&pair(p, q))
}

#[test]
fn canonical_dates() {
    for s in ["0001-01-01", "2000-02-29", "2024-02-29", "9999-12-31"] {
        assert!(date(s));
    }
    for s in [
        "0000-01-01",
        "1900-02-29",
        "2100-02-29",
        "2001-02-29",
        "2025-09-31",
        "2025-13-01",
        "2025-01-00",
        "2025-1-011",
        "2025-01-+1",
        "2025-01-é",
    ] {
        assert!(!date(s), "{s}");
    }
}
fn id(s: &str) -> bool {
    s.len() <= 80
        && s.as_bytes().first().is_some_and(u8::is_ascii_lowercase)
        && s.bytes()
            .all(|x| x.is_ascii_lowercase() || x.is_ascii_digit() || b"._-".contains(&x))
}
fn label(s: &str, n: usize) -> bool {
    !s.trim().is_empty() && s.len() <= n && !s.chars().any(char::is_control)
}
impl Panel {
    pub fn parse(bytes: &[u8]) -> Result<Self, String> {
        if bytes.len() > LIMIT {
            return Err("panel exceeds 1 MiB".into());
        }
        let panel: Self =
            serde_json::from_slice(bytes).map_err(|e| format!("invalid panel: {e}"))?;
        panel.validate()?;
        Ok(panel)
    }
    pub fn series_by_id(&self, id: &str) -> Result<&Series, String> {
        self.series
            .iter()
            .find(|s| s.id == id)
            .ok_or_else(|| "unknown series".to_string())
    }
    fn validate(&self) -> Result<(), String> {
        if self.version != 1 || !label(&self.period, 32) || !label(&self.context, 240) {
            return Err("invalid version, period or context".into());
        }
        if !date(&self.published) || !date(&self.as_of) || self.as_of < self.published {
            return Err("expected valid dates, published <= as_of".into());
        }
        if !(1..=64).contains(&self.series.len())
            || !(1..=128).contains(&self.releases.len())
            || !(1..=128).contains(&self.claims.len())
        {
            return Err("invalid series, release or claim count".into());
        }
        let mut ids = BTreeSet::new();
        for s in &self.series {
            if !id(&s.id) || !ids.insert(&s.id) || !label(&s.label, 120) {
                return Err("invalid or duplicate series".into());
            }
        }
        let mut prev = "";
        for r in &self.releases {
            if !date(&r.date)
                || r.date.as_str() <= prev
                || !label(&r.label, 120)
                || !label(&r.source, 512)
            {
                return Err("expected dated, strictly increasing releases with provenance".into());
            }
            prev = &r.date;
            let mut seen = BTreeSet::new();
            for v in &r.observations {
                self.series_by_id(&v.id)?;
                if !seen.insert(&v.id) {
                    return Err("duplicate observation".into());
                }
                decimal(&v.value)?;
            }
        }
        let mut seen = BTreeSet::new();
        for c in &self.claims {
            if !id(&c.id) || !seen.insert(&c.id) {
                return Err("invalid or duplicate claim id".into());
            }
            decimal(&c.threshold)?;
            let u = self.series_by_id(&c.left)?.unit;
            if let Some(m) = &c.minus {
                if *m == c.left || self.series_by_id(m)?.unit != u {
                    return Err(format!("{}: incompatible operands", c.id));
                }
            }
            let expected = if c.minus.is_some() && u == Unit::Percent {
                Unit::Pp
            } else {
                u
            };
            if c.unit != expected {
                return Err(format!("{}: expected unit {expected:?}", c.id));
            }
        }
        Ok(())
    }
}
pub mod v2;
