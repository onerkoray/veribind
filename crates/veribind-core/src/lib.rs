//! Pure replay of explicitly structured predicates against whole releases.
#![forbid(unsafe_code)]
use serde::Serialize;
use sha2::{Digest, Sha256};
pub use veribind_spec::LIMIT;
use veribind_spec::{Claim, Op, Panel, Release, Series, Unit, decimal, display};

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Status {
    Supported,
    Contradicted,
    InsufficientEvidence,
}
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Impact {
    Unchanged,
    ValueChanged,
    ConclusionChanged,
    Indeterminate,
}
#[derive(Debug, Serialize)]
pub struct Point {
    pub release: Option<String>,
    pub left: Option<String>,
    pub right: Option<String>,
    pub value: Option<String>,
    pub status: Status,
    pub missing: Vec<String>,
    #[serde(skip)]
    n: Option<i128>,
}
#[derive(Debug, Serialize)]
pub struct Finding {
    pub id: String,
    pub predicate: Claim,
    pub delta_unit: Unit,
    pub before: Point,
    pub after: Point,
    pub delta: Option<String>,
    pub impact: Impact,
    pub flips: usize,
    pub review: bool,
    pub timeline: Vec<Point>,
}
#[derive(Debug, Serialize)]
pub struct Report {
    pub version: u8,
    pub engine: &'static str,
    pub input_sha256: String,
    pub period: String,
    pub context: String,
    pub published: String,
    pub as_of: String,
    pub series: Vec<Series>,
    pub sources: Vec<Release>,
    pub review_count: usize,
    pub findings: Vec<Finding>,
}
fn point(r: Option<&Release>, c: &Claim, t: i128) -> Result<Point, String> {
    let mut missing = Vec::new();
    let mut lookup = |id: &str| {
        let x = r.and_then(|s| s.observations.iter().find(|o| o.id == id));
        if x.is_none() {
            missing.push(id.to_owned())
        }
        x.map(|v| decimal(&v.value)).transpose()
    };
    let left = lookup(&c.left)?;
    let right = match &c.minus {
        Some(m) => lookup(m)?,
        None => None,
    };
    let n = if c.minus.is_some() {
        left.zip(right).map(|(a, b)| a - b)
    } else {
        left
    };
    let status = match n {
        None => Status::InsufficientEvidence,
        Some(x) => {
            let ok = match c.op {
                Op::Ge => x >= t,
                Op::Gt => x > t,
                Op::Le => x <= t,
                Op::Lt => x < t,
                Op::Eq => x == t,
            };
            if ok {
                Status::Supported
            } else {
                Status::Contradicted
            }
        }
    };
    Ok(Point {
        release: r.map(|s| s.date.clone()),
        left: left.map(display),
        right: right.map(display),
        value: n.map(display),
        status,
        missing,
        n,
    })
}
fn impact(a: &Point, b: &Point) -> Impact {
    if a.n.is_none() || b.n.is_none() {
        Impact::Indeterminate
    } else if a.status != b.status {
        Impact::ConclusionChanged
    } else if a.n != b.n {
        Impact::ValueChanged
    } else {
        Impact::Unchanged
    }
}
pub fn verify(bytes: &[u8]) -> Result<Report, String> {
    let p = Panel::parse(bytes)?;
    let at = |d: &str| p.releases.iter().rev().find(|r| r.date.as_str() <= d);
    let mut findings = Vec::with_capacity(p.claims.len());
    for c in &p.claims {
        let t = decimal(&c.threshold)?;
        let before = point(at(&p.published), c, t)?;
        let after = point(at(&p.as_of), c, t)?;
        let mut timeline = vec![point(at(&p.published), c, t)?];
        for r in p
            .releases
            .iter()
            .filter(|r| r.date > p.published && r.date <= p.as_of)
        {
            timeline.push(point(Some(r), c, t)?);
        }
        let flips = timeline
            .windows(2)
            .filter(|w| impact(&w[0], &w[1]) == Impact::ConclusionChanged)
            .count();
        let review = timeline.iter().any(|s| s.status != Status::Supported);
        let delta = before.n.zip(after.n).map(|(a, b)| display(b - a));
        findings.push(Finding {
            id: c.id.clone(),
            predicate: c.clone(),
            delta_unit: if c.unit == Unit::Percent {
                Unit::Pp
            } else {
                c.unit
            },
            impact: impact(&before, &after),
            before,
            after,
            delta,
            review,
            flips,
            timeline,
        });
    }
    Ok(Report {
        version: 1,
        engine: env!("CARGO_PKG_VERSION"),
        input_sha256: format!("{:x}", Sha256::digest(bytes)),
        period: p.period,
        series: p.series,
        sources: p
            .releases
            .into_iter()
            .take_while(|r| r.date <= p.as_of)
            .collect(),
        context: p.context,
        published: p.published,
        as_of: p.as_of,
        review_count: findings.iter().filter(|f| f.review).count(),
        findings,
    })
}

mod formula;
pub mod v2;

#[derive(Debug, Serialize)]
#[serde(untagged)]
pub enum Audit {
    Legacy(Report),
    Multi(v2::Report),
}
/// Dispatch on the version before parsing the original bytes with the strict wire type.
pub fn audit(bytes: &[u8]) -> Result<Audit, String> {
    if bytes.len() > LIMIT {
        return Err("panel exceeds 1 MiB".into());
    }
    #[derive(serde::Deserialize)]
    struct Header {
        version: u8,
    }
    match serde_json::from_slice::<Header>(bytes)
        .map_err(|e| e.to_string())?
        .version
    {
        1 => verify(bytes).map(Audit::Legacy),
        2 => v2::verify(bytes).map(Audit::Multi),
        _ => Err("unsupported panel version".into()),
    }
}
