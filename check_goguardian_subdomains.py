#!/usr/bin/env python3
"""Batch-check whether subdomains are likely to be blocked by school web filters.

This script is **heuristic**. GoGuardian's exact policy engine and district-level
allow/block lists are not public, so the script estimates risk using:
  - domain/path keyword matching against common K-12 blocked categories
  - optional homepage content signals (title/meta text)
  - optional DNS resolution check

Usage examples:
  python3 check_goguardian_subdomains.py --input subdomains.txt
  python3 check_goguardian_subdomains.py --input subdomains.txt --csv report.csv --json report.json
  python3 check_goguardian_subdomains.py --domain games.example.com --domain docs.example.com
"""

from __future__ import annotations

import argparse
import csv
import json
import re
import socket
import sys
import urllib.error
import urllib.request
from dataclasses import dataclass
from typing import Iterable, List, Sequence
from urllib.parse import urlparse

CATEGORY_PATTERNS = {
    "adult": [
        r"porn", r"xxx", r"sex", r"nsfw", r"hentai", r"escort", r"camgirl", r"onlyfans",
    ],
    "gambling": [
        r"casino", r"bet", r"sportsbook", r"poker", r"lottery", r"roulette",
    ],
    "weapons": [
        r"gun", r"ammo", r"firearm", r"weapon", r"tactical",
    ],
    "drugs": [
        r"weed", r"cannabis", r"drug", r"vape", r"kratom", r"psychedelic",
    ],
    "proxy_vpn": [
        r"proxy", r"vpn", r"unblock", r"bypass", r"tunnel", r"hidemy", r"croxy",
    ],
    "games": [
        r"games?", r"roblox", r"minecraft", r"fortnite", r"poki", r"coolmath",
    ],
    "social_media": [
        r"discord", r"snapchat", r"tiktok", r"instagram", r"reddit", r"twitter", r"x\.com",
    ],
    "streaming": [
        r"netflix", r"hulu", r"disney", r"twitch", r"stream", r"anime",
    ],
}

CATEGORY_WEIGHTS = {
    "adult": 70,
    "gambling": 50,
    "weapons": 35,
    "drugs": 35,
    "proxy_vpn": 65,
    "games": 20,
    "social_media": 15,
    "streaming": 15,
}

TITLE_RE = re.compile(r"<title[^>]*>(.*?)</title>", flags=re.IGNORECASE | re.DOTALL)
META_RE = re.compile(
    r'<meta\s+name=["\']description["\']\s+content=["\'](.*?)["\']',
    flags=re.IGNORECASE | re.DOTALL,
)


@dataclass
class Result:
    subdomain: str
    resolved: bool
    score: int
    risk: str
    reasons: List[str]


def normalize_host(value: str) -> str:
    text = value.strip()
    if not text:
        return ""
    if "://" not in text:
        text = f"https://{text}"
    parsed = urlparse(text)
    host = (parsed.hostname or "").strip(".").lower()
    return host


def load_subdomains(path: str) -> List[str]:
    with open(path, "r", encoding="utf-8") as f:
        items = [normalize_host(line) for line in f if line.strip() and not line.strip().startswith("#")]
    return [item for item in items if item]


def try_resolve(host: str, timeout: float) -> bool:
    socket.setdefaulttimeout(timeout)
    try:
        socket.gethostbyname(host)
        return True
    except OSError:
        return False


def fetch_page_text(host: str, timeout: float) -> str:
    req = urllib.request.Request(
        f"https://{host}",
        headers={"User-Agent": "Mozilla/5.0 (compatible; SubdomainRiskCheck/1.0)"},
    )
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            data = resp.read(80_000)
    except urllib.error.URLError:
        return ""
    except TimeoutError:
        return ""

    html = data.decode("utf-8", errors="ignore")
    title_match = TITLE_RE.search(html)
    meta_match = META_RE.search(html)
    extracted = " ".join(
        part.strip()
        for part in [title_match.group(1) if title_match else "", meta_match.group(1) if meta_match else ""]
        if part
    )
    return extracted.lower()


def score_text(text: str) -> tuple[int, list[str]]:
    total = 0
    reasons: list[str] = []
    for category, patterns in CATEGORY_PATTERNS.items():
        matches = [pat for pat in patterns if re.search(rf"\b{pat}\b", text, flags=re.IGNORECASE)]
        if not matches:
            continue

        increment = CATEGORY_WEIGHTS[category]
        total += increment
        reasons.append(f"{category}: matched {', '.join(matches[:3])}")

    return total, reasons


def label_risk(score: int) -> str:
    if score >= 70:
        return "high_likely_blocked"
    if score >= 35:
        return "medium_possible_block"
    return "low_unlikely_blocked"


def analyze(host: str, resolve_timeout: float, fetch_timeout: float, include_content: bool) -> Result:
    reasons = []

    resolved = try_resolve(host, resolve_timeout)
    if not resolved:
        reasons.append("dns: host did not resolve")

    base_score, base_reasons = score_text(host)
    reasons.extend([f"domain: {r}" for r in base_reasons])
    score = base_score

    if include_content and resolved:
        page_text = fetch_page_text(host, fetch_timeout)
        if page_text:
            content_score, content_reasons = score_text(page_text)
            if content_score:
                score += int(content_score * 0.6)
                reasons.extend([f"content: {r}" for r in content_reasons])
        else:
            reasons.append("content: not fetched or empty")

    risk = label_risk(score)
    if not reasons:
        reasons.append("no matching risk indicators")

    return Result(subdomain=host, resolved=resolved, score=min(score, 100), risk=risk, reasons=reasons)


def write_csv(path: str, results: Sequence[Result]) -> None:
    with open(path, "w", newline="", encoding="utf-8") as f:
        writer = csv.writer(f)
        writer.writerow(["subdomain", "resolved", "score", "risk", "reasons"])
        for result in results:
            writer.writerow(
                [
                    result.subdomain,
                    str(result.resolved).lower(),
                    result.score,
                    result.risk,
                    " | ".join(result.reasons),
                ]
            )


def parse_args(argv: Iterable[str]) -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Estimate whether a list of subdomains are likely blocked by school filtering policies."
    )
    parser.add_argument("--input", help="Path to newline-delimited subdomain list")
    parser.add_argument("--domain", action="append", default=[], help="Single subdomain (repeatable)")
    parser.add_argument("--csv", help="Optional path to write CSV report")
    parser.add_argument("--json", help="Optional path to write JSON report")
    parser.add_argument("--resolve-timeout", type=float, default=2.0, help="DNS lookup timeout in seconds")
    parser.add_argument("--fetch-timeout", type=float, default=4.0, help="Homepage fetch timeout in seconds")
    parser.add_argument(
        "--skip-content",
        action="store_true",
        help="Do not fetch homepage title/description; only analyze the host text",
    )
    return parser.parse_args(list(argv))


def main(argv: Iterable[str]) -> int:
    args = parse_args(argv)

    hosts: list[str] = [normalize_host(d) for d in args.domain if normalize_host(d)]
    if args.input:
        hosts.extend(load_subdomains(args.input))

    hosts = sorted(set(hosts))
    if not hosts:
        print("No subdomains supplied. Use --input file.txt and/or --domain foo.example.com", file=sys.stderr)
        return 2

    results = [
        analyze(
            host,
            resolve_timeout=args.resolve_timeout,
            fetch_timeout=args.fetch_timeout,
            include_content=not args.skip_content,
        )
        for host in hosts
    ]

    for result in results:
        print(f"{result.subdomain:40} {result.risk:24} score={result.score:3} resolved={str(result.resolved).lower()}")
        for reason in result.reasons:
            print(f"  - {reason}")

    if args.csv:
        write_csv(args.csv, results)
        print(f"\nWrote CSV report to {args.csv}")

    if args.json:
        with open(args.json, "w", encoding="utf-8") as f:
            json.dump([result.__dict__ for result in results], f, indent=2)
        print(f"Wrote JSON report to {args.json}")

    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
