use std::process::Command;
fn code(args: &[&str]) -> Option<i32> {
    Command::new(env!("CARGO_BIN_EXE_veribind"))
        .args(["check", "../../examples/bea/panel.json"])
        .args(args)
        .output()
        .unwrap()
        .status
        .code()
}
#[test]
fn exit_codes() {
    assert_eq!(code(&[]), Some(0));
    for policy in ["flip", "review"] {
        assert_eq!(code(&["--json", "--fail-on", policy]), Some(1))
    }
    for invalid in ["--bad", "--fail-on", "--fail-on=none"] {
        assert_eq!(code(&[invalid]), Some(2))
    }
}
