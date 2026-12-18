use serde_json::{Value, json};
use veribind_core::{LIMIT, verify};
use veribind_spec::{decimal, display};
const DATA: &[u8] = include_bytes!("../../../examples/bea/panel.json");
fn panel() -> Value {
    serde_json::from_slice(DATA).unwrap()
}
fn run(p: &Value) -> Value {
    serde_json::to_value(verify(&serde_json::to_vec(p).unwrap()).unwrap()).unwrap()
}
fn invalid(p: &Value) {
    assert!(verify(&serde_json::to_vec(p).unwrap()).is_err())
}
#[test]
fn reference_vectors() {
    for line in include_str!("../../../benchmarks/expected.csv")
        .lines()
        .skip(1)
    {
        let fields: Vec<_> = line.split(',').collect();
        let mut p = panel();
        p["published"] = json!(fields[0]);
        p["as_of"] = json!(fields[1]);
        let result = run(&p);
        let f = result["findings"]
            .as_array()
            .unwrap()
            .iter()
            .find(|x| x["id"] == fields[2])
            .unwrap();
        for (i, v) in [
            &f["before"]["value"],
            &f["after"]["value"],
            &f["before"]["status"],
            &f["after"]["status"],
            &f["impact"],
        ]
        .into_iter()
        .enumerate()
        {
            assert_eq!(v.as_str().unwrap_or("NA"), fields[i + 3], "{line}");
        }
        assert_eq!(f["flips"].to_string(), fields[8], "{line}");
    }
}
#[test]
fn no_lookahead() {
    let mut p = panel();
    let f = run(&p);
    p["releases"][3]["observations"][0]["value"] = json!("999");
    assert_eq!(run(&p)["findings"], f["findings"]);
    p["published"] = json!("2025-01-01");
    assert_eq!(run(&p)["findings"][0]["before"]["release"], Value::Null);
}
#[test]
fn missing_does_not_carry_forward_or_bridge() {
    let mut p = panel();
    p["as_of"] = json!("2025-09-25");
    p["releases"][2]["observations"]
        .as_array_mut()
        .unwrap()
        .remove(1);
    let f = &run(&p)["findings"][0];
    assert_eq!(f["timeline"][1]["missing"], json!(["gdp"]));
    assert_eq!(f["flips"], 0);
    assert_eq!(f["review"], true);
}
#[test]
fn reject_bad_dimensions() {
    for u in ["percent", "bps", "index"] {
        let mut p = panel();
        p["claims"][0]["unit"] = json!(u);
        invalid(&p)
    }
    let mut p = panel();
    p["series"][0]["unit"] = json!("count");
    invalid(&p);
}
#[test]
fn reject_ambiguous_input() {
    for field in ["series", "claims", "releases"] {
        let mut p = panel();
        p[field][1] = p[field][0].clone();
        invalid(&p);
    }
    let mut p = panel();
    p["releases"][1]["observations"][1]["id"] = json!("sales");
    invalid(&p);
    let mut p = panel();
    p["claims"][0]["left"] = json!("unknown");
    invalid(&p);
    let mut p = panel();
    p["extra"] = json!("unknown");
    invalid(&p);
    assert!(verify(&vec![b' '; LIMIT + 1]).is_err());
    let s = String::from_utf8(DATA.to_vec())
        .unwrap()
        .replacen('{', "{\"version\":1,", 1);
    assert!(verify(s.as_bytes()).is_err());
}
#[test]
fn reject_invalid_calendar_and_order() {
    for d in ["2025-02-29", "2025-5-01", "2025-06-27", "0000-03-01"] {
        let mut p = panel();
        p["published"] = json!(d);
        invalid(&p);
    }
    let mut p = panel();
    p["releases"].as_array_mut().unwrap().swap(1, 2);
    invalid(&p);
}
#[test]
fn decimal_roundtrip_and_bounds() {
    for i in -5000i128..5000 {
        let n = i * 17179869183;
        assert_eq!(decimal(&display(n)).unwrap(), n)
    }
    for s in [
        "",
        "-",
        "-0.",
        "1e2",
        "3.0123456789",
        "1000000000000000000",
        "01",
        " 0",
        "1,2",
        "NaN",
        "1.2.1",
    ] {
        assert!(decimal(s).is_err())
    }
    assert_eq!(display(decimal("-0.0").unwrap()), "0");
    assert_eq!(
        decimal("0.3").unwrap() - decimal("0.2").unwrap(),
        decimal("0.1").unwrap()
    );
}
#[test]
fn operator_boundaries() {
    for (op, ok) in [
        ("ge", true),
        ("gt", false),
        ("le", true),
        ("lt", false),
        ("eq", true),
    ] {
        let mut p = panel();
        p["claims"][0]["op"] = json!(op);
        p["claims"][0]["threshold"] = json!("2.400000000");
        assert_eq!(run(&p)["findings"][0]["after"]["status"] == "supported", ok);
    }
}
#[test]
fn same_endpoints_can_hide_reversals() {
    let mut p = panel();
    p["as_of"] = json!("2025-09-25");
    let f = &run(&p)["findings"][0];
    assert_eq!(f["flips"], 2);
    assert_eq!(f["review"], true);
    assert_eq!(f["delta"], "-0.2");
}
