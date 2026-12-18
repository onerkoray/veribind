//! Independent release calendars and editorial locations.
use super::{LIMIT, Op, Release, date, decimal, id, label};
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, BTreeSet};
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Unit {
    Percent,
    Pp,
    Bps,
    Count,
    Index,
    Scalar,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Panel {
    pub version: u8,
    pub period: String,
    pub context: String,
    pub published: String,
    pub as_of: String,
    pub sources: Vec<Source>,
    pub series: Vec<Series>,
    pub claims: Vec<Claim>,
}
#[derive(Debug, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Source {
    pub id: String,
    pub label: String,
    pub releases: Vec<Release>,
}
#[derive(Debug, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Series {
    pub id: String,
    pub label: String,
    pub unit: Unit,
    pub source: String,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Claim {
    pub id: String,
    pub document: String,
    pub line: u32,
    pub subject: String,
    pub formula: String,
    pub op: Op,
    pub threshold: String,
    pub unit: Unit,
}
impl Panel {
    pub fn parse(bytes: &[u8]) -> Result<Self, String> {
        if bytes.len() > LIMIT {
            return Err("panel exceeds 1 MiB".into());
        }
        let p: Self =
            serde_json::from_slice(bytes).map_err(|e| format!("invalid v2 panel: {e}"))?;
        if p.version != 2
            || !label(&p.period, 32)
            || !label(&p.context, 240)
            || !date(&p.published)
            || !date(&p.as_of)
            || p.published > p.as_of
        {
            return Err("invalid context, period, version or date range".into());
        }
        if !(1..=16).contains(&p.sources.len())
            || !(1..=64).contains(&p.series.len())
            || !(1..=128).contains(&p.claims.len())
            || p.sources.iter().map(|s| s.releases.len()).sum::<usize>() > 256
        {
            return Err(
                "expected 1–16 sources, up to 256 releases, 1–64 series and 1–128 claims".into(),
            );
        }
        let mut owners = BTreeMap::new();
        for s in &p.series {
            if !id(&s.id)
                || s.id.contains('-')
                || owners.insert(&s.id, &s.source).is_some()
                || !label(&s.label, 120)
                || !p.sources.iter().any(|a| a.id == s.source)
            {
                return Err("invalid series, duplicate ID or unknown owner".into());
            }
        }
        let mut ids = BTreeSet::new();
        for s in &p.sources {
            if !id(&s.id) || !ids.insert(&s.id) || !label(&s.label, 120) || s.releases.is_empty() {
                return Err("invalid, duplicate or empty source".into());
            }
            let mut prev = "";
            for r in &s.releases {
                if !date(&r.date)
                    || r.date.as_str() <= prev
                    || !label(&r.label, 120)
                    || !label(&r.source, 512)
                {
                    return Err(format!(
                        "{}: release dates must increase with valid provenance",
                        s.id
                    ));
                }
                prev = &r.date;
                let mut seen = BTreeSet::new();
                for o in &r.observations {
                    if owners.get(&o.id) != Some(&&s.id) || !seen.insert(&o.id) {
                        return Err(format!(
                            "{}: unknown, duplicate or misattributed observation",
                            s.id
                        ));
                    }
                    decimal(&o.value)?;
                }
            }
        }
        let mut claims = BTreeSet::new();
        for c in &p.claims {
            if !id(&c.id)
                || !claims.insert(&c.id)
                || !label(&c.subject, 240)
                || !label(&c.document, 160)
                || c.line == 0
                || !label(&c.formula, 512)
                || !c.formula.is_ascii()
            {
                return Err("invalid claim, formula, location or duplicate ID".into());
            }
            decimal(&c.threshold)?;
        }
        Ok(p)
    }
}
