"""Single-observation HTTPS clients. No arbitrary endpoint or credential in a job."""

import csv
import hashlib
import io
import json
import os
import re
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import date, datetime
from decimal import Decimal, InvalidOperation

MAX = 4 * 1024 * 1024
KEYS = {"bea": "BEA_API_KEY", "fred": "FRED_API_KEY", "alfred": "FRED_API_KEY", "evds": "EVDS_API_KEY"}
FIELDS = {
    "bea": {"table", "line"},
    "bls": {"code"},
    "fred": {"code"},
    "alfred": {"code"},
    "eurostat": {"dataset", "filters"},
    "oecd": {"flow", "key", "match"},
    "evds": {"code"},
}


class Problem(Exception):
    """Safe to show in the activity log."""


def require(ok, why):
    if not ok:
        raise Problem(why)


def one(rows):
    values = list(rows)
    require(len(values) == 1, "expected exactly one matching observation")
    return values[0]


def number(raw):
    text = str(raw).strip()
    require(
        len(text) <= 48 and re.fullmatch(r"-?\d+(\.\d+)?([Ee][+-]?\d{1,2})?", text),
        "missing or invalid number",
    )
    n = Decimal(text)
    value = format(n, "f")
    if "." in value:
        value = value.rstrip("0").rstrip(".")
    require(re.fullmatch(r"-?\d{1,18}(\.\d{1,9})?", value), "value exceeds panel precision")
    return value if n else "0"


def parts(period):
    if re.fullmatch(r"\d{4}", period):
        return "A", period + "-01-01", "A01"
    if re.fullmatch(r"\d{4}-Q[1-4]", period):
        q = int(period[-1])
        return "Q", f"{period[:4]}-{q * 3 - 2:02d}-01", f"Q0{q}"
    if re.fullmatch(r"\d{4}-(0[1-9]|1[0-2])", period):
        return "M", period + "-01", "M" + period[-2:]
    require(date.fromisoformat(period).isoformat() == period, "invalid date")
    return "D", period, None


def validate(spec, period):
    require(isinstance(spec, dict), "expected a feed object")
    p = spec.get("provider")
    require(
        p in FIELDS
        and (set(spec) - ({"places"} if p == "oecd" else set())) == FIELDS[p] | {"provider", "unit"},
        "provider or field mismatch",
    )
    for k, v in spec.items():
        if k == "places":
            require(type(v) is int and 0 <= v <= 9, "use 0 to 9 decimal places")
        elif k in ("filters", "match"):
            require(isinstance(v, dict) and 0 < len(v) <= 24, "expected dimension filters")
            require(
                all(
                    re.fullmatch(r"[a-zA-Z][a-zA-Z0-9_]{0,64}", a)
                    and isinstance(b, str)
                    and re.fullmatch(r"[a-zA-Z0-9_.-]{1,90}", b)
                    for a, b in v.items()
                ),
                "invalid dimension",
            )
        else:
            require(
                isinstance(v, str)
                and re.fullmatch(r"[a-zA-Z0-9_@.,-]{1,180}", v)
                and v not in (".", ".."),
                "invalid series parameter",
            )
    freq, _, _ = parts(period)
    if p == "bea":
        require(freq in "AQ" and spec["line"].isdigit(), "expected annual or quarterly NIPA line")
    if p == "bls":
        require(freq in "MQ", "use a monthly or quarterly BLS series")
    if p == "evds":
        require(freq == "D", "EVDS supports daily data")
    if p == "eurostat":
        require(
            not {"time", "lang", "sinceTimePeriod", "untilTimePeriod"} & spec["filters"].keys(),
            "reserved filter",
        )
    if p == "oecd":
        require(spec["flow"].count(",") == 2 and "UNIT_MULT" in spec["match"], "pin flow and UNIT_MULT")


def request(spec, period, vintage=None):
    p = spec["provider"]
    freq, day, _ = parts(period)
    year = period[:4]
    key = os.getenv(KEYS[p], "") if p in KEYS else ""
    if p in KEYS:
        require(
            bool(key) and re.fullmatch(r"[A-Za-z0-9_.=-]{1,256}", key),
            "set " + KEYS[p] + " to an API key",
        )
    code = spec.get("code")
    headers = {"User-Agent": "Veribind/0.4", "Accept-Encoding": "identity"}
    if p == "bea":
        base = "https://apps.bea.gov/api/data/"
        params = dict(
            UserID=key,
            method="GetData",
            DataSetName="NIPA",
            TableName=spec["table"],
            Frequency=freq,
            Year=year,
            ResultFormat="JSON",
        )
    elif p == "bls":
        base = "https://api.bls.gov/publicAPI/v2/timeseries/data/" + code
        params = dict(startyear=year, endyear=year)
    elif p in ("fred", "alfred"):
        base = "https://api.stlouisfed.org/fred/series/observations"
        params = dict(
            series_id=code, api_key=key, file_type="json", observation_start=day, observation_end=day
        )
        if p == "alfred":
            require(vintage, "ALFRED requires a vintage")
            params.update(realtime_start=vintage, realtime_end=vintage)
    elif p == "evds":
        headers["key"] = key
        d = date.fromisoformat(day).strftime("%d-%m-%Y")
        base = "https://evds3.tcmb.gov.tr/igmevdsms-dis/"
        params = dict(series=code, startDate=d, endDate=d, type="json")
    elif p == "eurostat":
        base = "https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data/" + spec["dataset"]
        params = dict(lang="EN", **spec["filters"], time=period)
    else:
        base = "https://sdmx.oecd.org/public/rest/data/" + spec["flow"] + "/" + spec["key"]
        params = dict(
            startPeriod=period,
            endPeriod=period,
            dimensionAtObservation="AllDimensions",
            format="csvfile",
        )
    return urllib.request.Request(
        base + ("" if p == "evds" else "?") + urllib.parse.urlencode(params), headers=headers
    )


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        raise Problem("redirect blocked")


def fetch(spec, period, vintage):
    req = request(spec, period, vintage)
    client = urllib.request.build_opener(NoRedirect)
    for step in range(3):
        delay = 2**step
        try:
            with client.open(req, timeout=20) as res:
                require(res.status == 200, "expected HTTP 200")
                data = res.read(MAX + 1)
                require(0 < len(data) <= MAX, "empty or oversized response")
                return data
        except Problem:
            raise
        except urllib.error.HTTPError as exc:
            msg = f"HTTP {exc.code}"
            retry = exc.headers.get("Retry-After")
            exc.close()
            if exc.code not in (429, 500, 502, 503, 504):
                raise Problem(msg) from None
            if retry:
                if not retry.isdigit() or len(retry) > 2 or int(retry) > 30:
                    raise Problem(msg + " retry later") from None
                delay = max(delay, int(retry))
        except (OSError, urllib.error.URLError):
            msg = "network or TLS failure"
        except Exception:
            raise Problem("transport error") from None
        if step < 2:
            time.sleep(delay)
    raise Problem(msg)


def extract(spec, period, vintage, raw):
    p = spec["provider"]
    _, day, slot = parts(period)
    code = spec.get("code")
    text = raw.decode("utf-8-sig")
    obj = None if p == "oecd" else json.loads(text, parse_float=Decimal)
    flag = ""
    if p == "bea":
        results = obj["BEAAPI"]["Results"]
        if isinstance(results, list):
            results = one(results)
        row = one(
            r
            for r in results["Data"]
            if r["TimePeriod"] == period.replace("-", "")
            and str(r["LineNumber"]) == spec["line"]
            and r.get("TableName", spec["table"]) == spec["table"]
        )
        v = str(row["DataValue"]).strip()
        if "," in v:
            require(re.fullmatch(r"-?\d{1,3}(,\d{3})+(\.\d+)?", v), "invalid NIPA grouping")
            v = v.replace(",", "")
        where = spec["table"] + " line " + spec["line"]
    elif p == "bls":
        require(obj["status"] == "REQUEST_SUCCEEDED", "BLS rejected request")
        s = one(x for x in obj["Results"]["series"] if x["seriesID"] == code)
        r = one(x for x in s["data"] if x["year"] == period[:4] and x["period"] == slot)
        v, where = r["value"], code + " " + slot
        flag = ",".join(x.get("code", "") for x in r.get("footnotes", []) if x)
    elif p in ("fred", "alfred"):
        r = one(x for x in obj["observations"] if x["date"] == day)
        if p == "alfred":
            require(r["realtime_start"] <= vintage <= r["realtime_end"], "vintage not covered")
        v, where = r["value"], code + " " + day
    elif p == "evds":
        r = one(
            x
            for x in obj["items"]
            if datetime.strptime(x["Tarih"], "%d-%m-%Y").date().isoformat() == day
        )
        v, where = r[code.replace(".", "_")], code + " " + day
    elif p == "eurostat":
        require(
            obj["class"] == "dataset" and obj["size"] == [1] * len(obj["id"]),
            "expected a single JSON-stat cell",
        )
        for k, b in dict(spec["filters"], time=period).items():
            require(
                k in obj["id"] and obj["dimension"][k]["category"]["index"] in ({b: 0}, [b]),
                "JSON-stat selection mismatch",
            )
        values = obj["value"]
        v = values["0"] if isinstance(values, dict) else one(values)
        status = obj.get("status", {})
        flag = status.get("0", "") if isinstance(status, dict) else one(status)
        where = spec["dataset"] + " " + urllib.parse.urlencode(sorted(spec["filters"].items()))
    else:
        reader = csv.DictReader(io.StringIO(text))
        require(
            reader.fieldnames and len(reader.fieldnames) == len(set(reader.fieldnames)),
            "invalid OECD CSV",
        )
        r = one(
            x
            for x in reader
            if x["TIME_PERIOD"] == period and all(x[a] == b for a, b in spec["match"].items())
        )
        agency, flow, version = spec["flow"].split(",")
        require(
            r["DATAFLOW"].split("(")[0] == agency + ":" + flow
            and (not version or r["DATAFLOW"].endswith("(" + version + ")")),
            "unexpected dataflow",
        )
        v, where, flag = r["OBS_VALUE"], spec["flow"] + "/" + spec["key"], r.get("OBS_STATUS", "")
    require(isinstance(flag, str) and re.fullmatch(r"[A-Za-z0-9, _-]{0,60}", flag), "invalid status")
    require(len(where) < 800, "locator too long")
    reported = str(v)
    if "places" in spec:
        require(len(reported) <= 48, "oversized decimal")
        v = Decimal(reported).quantize(Decimal(1).scaleb(-spec["places"]), rounding="ROUND_HALF_EVEN")
    return dict(
        provider=p,
        reported=reported,
        value=number(v),
        where=where,
        flag=flag,
        sha256=hashlib.sha256(raw).hexdigest(),
    )


def observe(spec, period, vintage=None, transport=fetch):
    try:
        validate(spec, period)
        return extract(spec, period, vintage, transport(spec, period, vintage))
    except Problem:
        raise
    except (ValueError, KeyError, TypeError, IndexError, AttributeError, InvalidOperation, csv.Error):
        raise Problem("invalid response or unavailable observation") from None
