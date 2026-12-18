use serde_json::{Value, json};
use veribind_core::{
    Impact, Status,
    v2::{Report, verify},
};
const DATA: &[u8] = include_bytes!("../../../examples/us-brief/panel.json");
fn data() -> Value {
    serde_json::from_slice(DATA).unwrap()
}
fn check(p: &Value) -> Result<Report, String> {
    verify(&serde_json::to_vec(p).unwrap())
}
fn single(formula: &str, unit: &str) -> Value {
    let mut p = data();
    p["claims"].as_array_mut().unwrap().truncate(1);
    p["claims"][0]["formula"] = json!(formula);
    p["claims"][0]["unit"] = json!(unit);
    p
}
#[test]
fn independent_clock_and_reversals() {
    let a = verify(DATA).unwrap();
    let f = &a.findings[0];
    assert_eq!(f.flips, 3);
    assert_eq!(
        f.timeline
            .iter()
            .map(|e| e.value.as_deref().unwrap())
            .collect::<Vec<_>>(),
        ["2.1", "3", "2.9", "3.2", "3.2", "3.5"]
    );
    assert_eq!(f.timeline[1].vintages["bea"].as_deref(), Some("2025-05-29"));
    assert_eq!(f.timeline[1].changed_inputs, ["ulc"]);
    assert!(f.timeline[4].changed_inputs.is_empty());
    assert_eq!(a.findings[1].timeline.len(), 3);
    assert_eq!(a.findings[1].flips, 2);
    assert_eq!(a.findings[1].impact, Impact::ValueChanged);
}
#[test]
fn simultaneous_releases_are_atomic() {
    let mut p = single("ulc-pce", "pp");
    p["sources"][1]["releases"][1]["date"] = json!("2025-06-26");
    let r = check(&p).unwrap();
    let f = &r.findings[0];
    assert_eq!(f.timeline[1].events, ["bea", "bls"]);
    assert_eq!(f.timeline[1].changed_inputs, ["pce", "ulc"]);
    assert_eq!(f.flips, 1);
}
#[test]
fn local_missingness_and_cutoff() {
    let mut p = data();
    p["as_of"] = json!("2025-06-25");
    p["sources"][1]["releases"][1]["observations"] = json!([]);
    let r = check(&p).unwrap();
    assert_eq!(r.sources[0].releases.len(), 2);
    assert_eq!(r.findings[0].after.missing, ["ulc"]);
    assert_eq!(r.findings[0].after.status, Status::InsufficientEvidence);
    assert_eq!(r.findings[0].impact, Impact::Indeterminate);
    assert_eq!(r.findings[1].after.status, Status::Supported);
    p["published"] = json!("2025-04-30");
    let r = check(&p).unwrap();
    assert!(r.findings[0].before.vintages["bls"].is_none());
}
#[test]
fn exact_comparison_precedes_display() {
    let mut p = single("pce / pce / 3", "scalar");
    p["claims"][0]["threshold"] = json!("0.333333333");
    p["claims"][0]["op"] = json!("gt");
    let a = check(&p).unwrap();
    let e = &a.findings[0].before;
    assert_eq!(e.value.as_deref(), Some("0.333333333"));
    assert_eq!(e.exact.as_deref(), Some("1/3"));
    assert_eq!(e.status, Status::Supported);
}
#[test]
fn functions_and_units() {
    for (formula, unit, expected) in [
        ("round(ulc/2,1)", "percent", "2.8"),
        ("round(-ulc/2,1)", "percent", "-2.8"),
        ("round(ulc / 2 + gdp / 2, 1)", "percent", "2.8"),
        ("-gdp + 2 * pce", "percent", "7.4"),
        ("median(ulc,pce,sales,gdp)", "percent", "3.05"),
        ("sum(ulc, gdp, pce)", "percent", "9.1"),
        ("mean(min(ulc,pce),max(sales,gdp))", "percent", "3.05"),
        ("ratio(gdp,productivity)", "scalar", "0.25"),
        ("share(gdp,productivity)", "percent", "25"),
        ("pct_change(ulc,pce)", "percent", "58.333333333"),
        ("bps(abs(gdp - productivity))", "bps", "60"),
        ("pp(bps(sales-gdp))", "pp", "2.7"),
    ] {
        let a = check(&single(formula, unit)).unwrap();
        assert_eq!(
            a.findings[0].before.value.as_deref(),
            Some(expected),
            "{formula}"
        );
    }
}
#[test]
fn zero_is_not_a_contradiction() {
    let p = single("pce / (1-1)", "percent");
    let r = check(&p).unwrap();
    assert_eq!(r.findings[0].before.reason, Some("zero_denominator"));
    assert_eq!(r.findings[0].impact, Impact::Indeterminate);
    assert_eq!(r.findings[0].flips, 0);
}
#[test]
fn invalid_or_expensive_programs_fail() {
    for f in [
        "-",
        "(ulc",
        "ulc/**pce",
        "gdp+pce;",
        "min(gdp)",
        "x",
        "round(gdp,10)",
        "ulc*gdp",
        "gdp+1",
        "gdp-pce",
        "1",
        "gdp / 0.0012xy",
        "abs(gdp)junk",
        "neg()",
        "--------------------gdp",
    ] {
        assert!(check(&single(f, "percent")).is_err(), "{f}");
    }
    let mut p = data();
    p["sources"][0]["releases"][1]["observations"][0]["id"] = json!("ulc");
    assert!(check(&p).is_err());
    let mut p = data();
    p["sources"][0]["releases"][1]["date"] = json!("2025-04-30");
    assert!(check(&p).is_err());
}
