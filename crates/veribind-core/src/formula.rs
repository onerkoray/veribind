//! Small typed expression language. Only names in the panel and the fixed
//! operator set are legal. All computation including comparisons is rational.
use Unit::*;
use num_bigint::BigInt;
use num_rational::BigRational as Q;
use num_traits::{Signed, Zero};
use std::collections::{BTreeMap, BTreeSet};
use veribind_spec::{SCALE, decimal, v2::Unit};

pub fn number(s: &str) -> Result<Q, String> {
    Ok(Q::new(decimal(s)?.into(), SCALE.into()))
}
fn integer(n: i64) -> Q {
    Q::from_integer(n.into())
}
fn rounded(n: &Q, places: u32) -> Q {
    let base = BigInt::from(10).pow(places);
    let v = n.abs() * &base;
    let mut whole = v.to_integer();
    let twice = v.fract() * BigInt::from(2);
    if twice > integer(1) || (twice == integer(1) && (&whole % 2u8) != BigInt::zero()) {
        whole += 1
    }
    Q::new(if n.is_negative() { -whole } else { whole }, base)
}
pub fn format_value(n: &Q) -> String {
    let q = rounded(n, 9);
    let digits = (q.abs() * BigInt::from(SCALE)).to_integer().to_string();
    let digits = format!("{digits:0>10}");
    let (a, b) = digits.split_at(digits.len() - 9);
    format!("{}{}.{}", if q.is_negative() { "-" } else { "" }, a, b)
        .trim_end_matches('0')
        .trim_end_matches('.')
        .to_owned()
}
#[derive(Debug)]
enum Node {
    Literal(Q),
    Name(String),
    Call(String, Vec<Expr>),
}
#[derive(Debug)]
pub struct Expr {
    pub unit: Unit,
    node: Node,
}
impl Expr {
    fn call(op: &str, args: Vec<Expr>) -> Result<Self, String> {
        let a = args.first().ok_or("missing argument")?.unit;
        let b = args.get(1).map(|e| e.unit);
        let n = args.len();
        let same = args.iter().all(|x| x.unit == a);
        let unit = match op {
            "neg" | "abs" if n == 1 => a,
            "min" | "max" | "sum" | "mean" | "median" if same && n >= 2 => a,
            "+" if n == 2 && same => a,
            "-" if n == 2 && same => {
                if a == Percent {
                    Pp
                } else {
                    a
                }
            }
            "*" if n == 2 && a == Scalar => args[1].unit,
            "*" | "/" if n == 2 && b == Some(Scalar) => a,
            "/" | "ratio" if same && n == 2 => Scalar,
            "share" | "pct_change" if same && n == 2 => Percent,
            "bps" if n == 1 && a == Pp => Bps,
            "pp" if n == 1 && a == Bps => Pp,
            "round"
                if n == 2
                    && matches!(&args[1].node,Node::Literal(x) if x.is_integer()&&x>=&integer(0)&&x<=&integer(9)) =>
            {
                a
            }
            _ => {
                return Err(format!(
                    "unknown function, wrong arity or incompatible units for {op}"
                ));
            }
        };
        Ok(Self {
            unit,
            node: Node::Call(op.to_owned(), args),
        })
    }
    pub fn eval(&self, env: &BTreeMap<String, Q>) -> Result<Q, &'static str> {
        let (op, args) = match &self.node {
            Node::Name(k) => return env.get(k).cloned().ok_or("missing_observation"),
            Node::Literal(n) => return Ok(n.clone()),
            Node::Call(op, args) => (op.as_str(), args),
        };
        let mut v = args
            .iter()
            .map(|a| a.eval(env))
            .collect::<Result<Vec<_>, _>>()?;
        let a = &v[0];
        let x = match op {
            "neg" => -a,
            "abs" => a.abs(),
            "+" => a + &v[1],
            "-" => a - &v[1],
            "*" => a * &v[1],
            "/" | "ratio" | "share" | "pct_change" => {
                if v[1].is_zero() {
                    return Err("zero_denominator");
                }
                match op {
                    "share" => a * integer(100) / &v[1],
                    "pct_change" => (a - &v[1]) * integer(100) / &v[1],
                    _ => a / &v[1],
                }
            }
            "sum" => v.iter().sum(),
            "mean" => v.iter().sum::<Q>() / integer(v.len() as i64),
            "min" => v.iter().min().unwrap().clone(),
            "max" => v.iter().max().unwrap().clone(),
            "median" => {
                v.sort();
                let n = v.len();
                (&v[(n - 1) / 2] + &v[n / 2]) / integer(2)
            }
            "round" => rounded(
                a,
                u32::try_from(v[1].to_integer()).map_err(|_| "bad_precision")?,
            ),
            "bps" => a * integer(100),
            "pp" => a / integer(100),
            _ => unreachable!("typed call"),
        };
        if x.numer().bits() > 512 || x.denom().bits() > 512 {
            return Err("precision_limit");
        }
        Ok(x)
    }
}
struct Parser<'a> {
    rest: &'a str,
    units: &'a BTreeMap<String, Unit>,
    refs: BTreeSet<String>,
    nodes: usize,
}
impl Parser<'_> {
    fn peek(&mut self) -> Option<u8> {
        self.rest = self.rest.trim_start();
        self.rest.bytes().next()
    }
    fn consume(&mut self, b: u8) -> bool {
        if self.peek() == Some(b) {
            self.rest = &self.rest[1..];
            true
        } else {
            false
        }
    }
    fn expr(&mut self, min: u8, depth: u8) -> Result<Expr, String> {
        self.nodes += 1;
        if depth > 16 || self.nodes > 48 {
            return Err("formula exceeds depth 16 or 48 terms".into());
        }
        let start = self.peek().ok_or("expected expression")?;
        let mut left = if self.consume(b'(') {
            let e = self.expr(0, depth + 1)?;
            if !self.consume(b')') {
                return Err("expected )".into());
            }
            e
        } else if self.consume(b'-') {
            Expr::call("neg", vec![self.expr(3, depth + 1)?])?
        } else if start.is_ascii_digit() {
            let len = self
                .rest
                .bytes()
                .take_while(|x| x.is_ascii_digit() || *x == b'.')
                .count();
            let n = number(&self.rest[..len])?;
            self.rest = &self.rest[len..];
            Expr {
                unit: Scalar,
                node: Node::Literal(n),
            }
        } else if start.is_ascii_lowercase() {
            let len = self
                .rest
                .bytes()
                .take_while(|x| x.is_ascii_lowercase() || x.is_ascii_digit() || b"._".contains(x))
                .count();
            let name = &self.rest[..len];
            self.rest = &self.rest[len..];
            if self.consume(b'(') {
                let mut args = vec![self.expr(0, depth + 1)?];
                while self.consume(b',') {
                    args.push(self.expr(0, depth + 1)?)
                }
                if !self.consume(b')') {
                    return Err("expected ) after arguments".into());
                }
                Expr::call(name, args)?
            } else {
                let unit = *self
                    .units
                    .get(name)
                    .ok_or_else(|| format!("unknown series {name}"))?;
                self.refs.insert(name.to_string());
                Expr {
                    unit,
                    node: Node::Name(name.into()),
                }
            }
        } else {
            return Err("expected a series, number, function or parenthesis".into());
        };
        loop {
            let prec = match self.peek() {
                Some(b'+' | b'-') => 1,
                Some(b'*' | b'/') => 2,
                _ => break,
            };
            if prec < min {
                break;
            }
            let op = &self.rest[..1];
            self.rest = &self.rest[1..];
            let right = self.expr(prec + 1, depth + 1)?;
            left = Expr::call(op, vec![left, right])?;
        }
        Ok(left)
    }
}
pub fn compile(
    s: &str,
    units: &BTreeMap<String, Unit>,
) -> Result<(Expr, BTreeSet<String>), String> {
    let mut p = Parser {
        rest: s,
        units,
        refs: BTreeSet::new(),
        nodes: 0,
    };
    let expr = p.expr(0, 0)?;
    if p.peek().is_some() {
        return Err("unexpected token".into());
    }
    if !(1..=12).contains(&p.refs.len()) {
        return Err("reference 1–12 distinct series".into());
    }
    Ok((expr, p.refs))
}
