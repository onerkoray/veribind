//! Publication-day replay over a union of independent, source-local calendars.
use crate::{
    Impact, Status,
    formula::{compile, format_value, number},
};
use num_rational::BigRational as Q;
use serde::Serialize;
use sha2::{Digest, Sha256};
use std::collections::{BTreeMap, BTreeSet};
use veribind_spec::{
    Op,
    v2::{Claim, Panel, Series, Source, Unit},
};

#[derive(Debug, Serialize, Clone)]
pub struct Point {
    pub date: String,
    pub vintages: BTreeMap<String, Option<String>>,
    pub events: Vec<String>,
    pub inputs: BTreeMap<String, Option<String>>,
    pub changed_inputs: Vec<String>,
    pub missing: Vec<String>,
    pub reason: Option<&'static str>,
    pub status: Status,
    pub value: Option<String>,
    pub exact: Option<String>,
    #[serde(skip)]
    n: Option<Q>,
}
#[derive(Debug, Serialize)]
pub struct Finding {
    pub id: String,
    pub predicate: Claim,
    pub source_ids: Vec<String>,
    pub dependencies: Vec<String>,
    pub before: Point,
    pub after: Point,
    pub timeline: Vec<Point>,
    pub delta: Option<String>,
    pub delta_exact: Option<String>,
    pub delta_unit: Unit,
    pub impact: Impact,
    pub flips: usize,
    pub review: bool,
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
    pub sources: Vec<Source>,
    pub series: Vec<Series>,
    pub findings: Vec<Finding>,
    pub review_count: usize,
}
fn compare(value: &Q, op: Op, t: &Q) -> Status {
    if match op {
        Op::Gt => value > t,
        Op::Ge => value >= t,
        Op::Le => value <= t,
        Op::Lt => value < t,
        Op::Eq => value == t,
    } {
        Status::Supported
    } else {
        Status::Contradicted
    }
}
fn impact(a: &Point, b: &Point) -> Impact {
    match (&a.n, &b.n) {
        (None, _) | (_, None) => Impact::Indeterminate,
        _ if a.status != b.status => Impact::ConclusionChanged,
        (Some(x), Some(y)) if x != y => Impact::ValueChanged,
        _ => Impact::Unchanged,
    }
}
pub fn verify(bytes: &[u8]) -> Result<Report, String> {
    let mut p = Panel::parse(bytes)?;
    // Exclude future observations before building any dependency indexes.
    for s in &mut p.sources {
        s.releases.retain(|r| r.date <= p.as_of)
    }
    let units = p.series.iter().map(|s| (s.id.clone(), s.unit)).collect();
    let owners: BTreeMap<_, _> = p
        .series
        .iter()
        .map(|s| (s.id.clone(), s.source.clone()))
        .collect();
    let mut findings = Vec::new();
    let mut budget = 32768;
    for c in p.claims {
        let (expr, refs) = compile(&c.formula, &units).map_err(|e| format!("{}: {e}", c.id))?;
        if expr.unit != c.unit {
            return Err(format!(
                "{}: formula returns {:?}, expected {:?}",
                c.id, expr.unit, c.unit
            ));
        }
        let threshold = number(&c.threshold)?;
        let ids: BTreeSet<_> = refs.iter().map(|k| owners[k].clone()).collect();
        let sources: Vec<_> = p.sources.iter().filter(|s| ids.contains(&s.id)).collect();
        let mut dates = BTreeSet::from([p.published.as_str()]);
        for s in &sources {
            for r in &s.releases {
                if r.date > p.published {
                    dates.insert(&r.date);
                }
            }
        }
        let cost = (refs.len() + 1) * (dates.len() + 2);
        if cost > budget {
            return Err("replay budget exceeded, split the panel".into());
        }
        budget -= cost;
        let mut timeline: Vec<Point> = Vec::new();
        for day in dates {
            let mut vintages = BTreeMap::new();
            let mut events = vec![];
            let mut env = BTreeMap::new();
            for s in &sources {
                let index = s.releases.partition_point(|r| r.date.as_str() <= day);
                let release = index.checked_sub(1).map(|i| &s.releases[i]);
                vintages.insert(s.id.clone(), release.map(|r| r.date.clone()));
                if let Some(r) = release {
                    if r.date == day {
                        events.push(s.id.clone())
                    }
                    for o in &r.observations {
                        if refs.contains(&o.id) {
                            env.insert(o.id.clone(), number(&o.value)?);
                        }
                    }
                }
            }
            let inputs: BTreeMap<_, _> = refs
                .iter()
                .map(|k| (k.clone(), env.get(k).map(format_value)))
                .collect();
            let missing: Vec<_> = refs
                .iter()
                .filter(|&k| !env.contains_key(k))
                .cloned()
                .collect();
            let changed_inputs = match timeline.last() {
                None => vec![],
                Some(last) => refs
                    .iter()
                    .filter(|&k| last.inputs[k] != inputs[k])
                    .cloned()
                    .collect(),
            };
            let result = if missing.is_empty() {
                expr.eval(&env)
            } else {
                Err("missing_observation")
            };
            let reason = result.as_ref().err().copied();
            let n = result.ok();
            let status = n.as_ref().map_or(Status::InsufficientEvidence, |x| {
                compare(x, c.op, &threshold)
            });
            timeline.push(Point {
                date: day.to_owned(),
                vintages,
                events,
                inputs,
                changed_inputs,
                missing,
                reason,
                status,
                value: n.as_ref().map(format_value),
                exact: n.as_ref().map(ToString::to_string),
                n,
            });
        }
        let before = timeline[0].clone();
        let after = timeline.last().unwrap().clone();
        let delta = before.n.as_ref().zip(after.n.as_ref()).map(|(a, b)| b - a);
        let flips = timeline
            .windows(2)
            .filter(|w| impact(&w[0], &w[1]) == Impact::ConclusionChanged)
            .count();
        let review = timeline.iter().any(|e| e.status != Status::Supported);
        findings.push(Finding {
            id: c.id.clone(),
            delta_unit: if c.unit == Unit::Percent {
                Unit::Pp
            } else {
                c.unit
            },
            predicate: c,
            source_ids: ids.into_iter().collect(),
            dependencies: refs.into_iter().collect(),
            impact: impact(&before, &after),
            before,
            after,
            timeline,
            flips,
            review,
            delta: delta.as_ref().map(format_value),
            delta_exact: delta.as_ref().map(ToString::to_string),
        });
    }
    Ok(Report {
        version: 2,
        engine: env!("CARGO_PKG_VERSION"),
        input_sha256: format!("{:x}", Sha256::digest(bytes)),
        period: p.period,
        context: p.context,
        published: p.published,
        as_of: p.as_of,
        sources: p.sources,
        series: p.series,
        review_count: findings.iter().filter(|f| f.review).count(),
        findings,
    })
}
