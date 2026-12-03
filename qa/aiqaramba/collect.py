"""Collect a reviewable Aiqaramba run snapshot without storing raw inboxes or traces."""

import datetime as dt
import json
import os
import re
from collections import Counter
from concurrent.futures import ThreadPoolExecutor, as_completed
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path


BASE = "https://app.aiqaramba.com/api/v1"
TOKEN = os.environ["AIQA_TOKEN"]
PROJECT_ID = os.environ["AIQA_PROJECT_ID"]
PLAN_ID = os.environ["AIQA_PLAN_ID"]
RUN_ID = os.environ["AIQA_RUN_ID"]
MAILBOX_TAG = os.environ["AIQA_MAILBOX_TAG"]
OUTPUT = Path(__file__).with_name(os.environ.get("AIQA_OUTPUT", "run-evidence.md"))


def get(path):
    request = urllib.request.Request(
        BASE + path, headers={"Authorization": "Bearer " + TOKEN}
    )
    with urllib.request.urlopen(request, timeout=25) as response:
        return json.load(response)


def list_agents():
    agents = []
    cursor = None
    while True:
        query = urllib.parse.urlencode(
            {"project_id": PROJECT_ID, "limit": 100, **({"cursor": cursor} if cursor else {})}
        )
        page = get("/agents?" + query)
        agents.extend(page.get("agents", []))
        cursor = page.get("next_cursor")
        if not cursor:
            return agents


def strip_url(match):
    raw = match.group(0)
    suffix = ""
    while raw and raw[-1] in ".,;:)]}":
        suffix = raw[-1] + suffix
        raw = raw[:-1]
    parsed = urllib.parse.urlsplit(raw)
    path = re.sub(r"(?<=[/=])[A-Za-z0-9_-]{24,}", "[redacted]", parsed.path)
    return urllib.parse.urlunsplit((parsed.scheme, parsed.netloc, path, "", "")) + suffix


def safe(value):
    text = str(value or "")
    text = re.sub(r"https?://[^\s<>\"']+", strip_url, text)
    text = re.sub(
        r"(?i)\b(password|passcode|otp|verification code|invite token|access token)\s*[:=]\s*\S+",
        r"\1: [redacted]",
        text,
    )
    text = re.sub(r"\b\d{6}\b", "[code redacted]", text)
    text = re.sub(r"\b[A-Fa-f0-9]{32,}\b", "[token redacted]", text)
    return text.replace("|", "\\|")


def cell(value):
    return safe(value).replace("\n", " ").strip()


def agent_outcome(agent):
    if not agent:
        return "Not started"
    status = agent.get("status", "unknown")
    if status not in {"completed", "failed", "stopped"}:
        return status.capitalize()
    result = agent.get("result") or {}
    audit = agent.get("summary") or {}
    verdict = audit.get("outcome") or ("success" if result.get("success") else "failure")
    return f"{status} / {verdict}"


plan_runs = get("/test-plans/" + PLAN_ID + "/runs").get("runs", [])
run = next((item for item in plan_runs if item.get("id") == RUN_ID), None)
if not run:
    raise SystemExit("The requested plan run was not found")

detail_note = ""
try:
    detailed_run = get("/test-plan-runs/" + RUN_ID)
    if detailed_run.get("node_runs"):
        run = detailed_run
except urllib.error.HTTPError as error:
    detail_note = f"Node-detail endpoint returned HTTP {error.code}; agent evidence is matched by project, step label and run start time."

nodes = run.get("graph_snapshot", {}).get("nodes", [])
run_started = run.get("started_at", "")
agents = [
    agent
    for agent in list_agents()
    if agent.get("source") == "test_plan"
    and agent.get("test_plan_node_run_id")
    and agent.get("created_at", "") >= run_started
]
by_label = {}
for agent in agents:
    label = agent.get("name")
    if label not in by_label or agent.get("created_at", "") > by_label[label].get("created_at", ""):
        by_label[label] = agent

terminal_agents = [
    agent for agent in by_label.values()
    if agent.get("status") in {"completed", "failed", "stopped"}
]
trace_metadata = {}
trace_errors = {}
with ThreadPoolExecutor(max_workers=4) as pool:
    futures = {pool.submit(get, "/agents/" + agent["id"]): agent["id"] for agent in terminal_agents}
    for future in as_completed(futures):
        agent_id = futures[future]
        try:
            messages = future.result().get("messages") or []
            tools = Counter()
            validations = []
            for message in messages:
                for part in message.get("parts") or []:
                    call = part.get("functionCall") or {}
                    name = call.get("name")
                    if not name:
                        continue
                    tools[name] += 1
                    if name == "update_validation":
                        arguments = call.get("args") or {}
                        validations.append(
                            {
                                "position": arguments.get("position"),
                                "status": arguments.get("status"),
                                "reason": arguments.get("reason") or arguments.get("what_or_why"),
                            }
                        )
            trace_metadata[agent_id] = {
                "messages": len(messages),
                "tools": tools,
                "validations": validations,
            }
        except (urllib.error.URLError, TimeoutError, ValueError) as error:
            trace_errors[agent_id] = type(error).__name__

now = dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%d %H:%M:%S UTC")
lines = [
    "# Aiqaramba real-user run evidence",
    "",
    f"Collected: {now}. Project `{PROJECT_ID}`, plan `{PLAN_ID}`, run `{RUN_ID}`.",
    f"Plan status: **{safe(run.get('status'))}**; started {safe(run_started)}.",
    "",
    "This is an observed snapshot. A saved test or an unstarted descendant is not a pass.",
    "Raw browser messages, inbox bodies, invite links, codes and passwords stay in Aiqaramba and are not copied here.",
]
if detail_note:
    lines += ["", safe(detail_note)]
if not run.get("node_runs"):
    lines += ["", "The plan API returned no node-run rows. Agent-to-step matching below uses the plan snapshot label and start time; it cannot independently prove a node transition."]

lines += [
    "",
    "## Step status",
    "",
    "| Step | Actor profile | Observed status | Agent run |",
    "|---|---|---|---|",
]
for node in nodes:
    label = node.get("label", "")
    agent = by_label.get(label)
    lines.append(
        f"| {cell(label)} | {cell(node.get('profile_name'))} | {cell(agent_outcome(agent))} | {cell(agent.get('id') if agent else '—')} |"
    )

lines += ["", "## Completed actor evidence", ""]
for node in nodes:
    label = node.get("label", "")
    agent = by_label.get(label)
    if not agent or agent.get("status") not in {"completed", "failed", "stopped"}:
        continue
    result = agent.get("result") or {}
    audit = agent.get("summary") or {}
    lines += [
        f"### {safe(label)}",
        "",
        f"Agent `{safe(agent.get('id'))}` · {safe(agent_outcome(agent))} · completed {safe(agent.get('completed_at'))}.",
        "",
        f"**Outcome:** {safe(result.get('summary') or audit.get('outcome_reason') or 'No summary returned.')}",
        "",
    ]
    if audit.get("headline"):
        lines += [f"Auditor headline: {safe(audit['headline'])}", ""]
    if audit.get("failure_source"):
        lines += [f"Failure source classification: {safe(audit['failure_source'])}", ""]
    metadata = trace_metadata.get(agent["id"])
    if metadata and metadata["validations"]:
        lines += ["Agent validation marks:", ""]
        for validation in metadata["validations"]:
            lines.append(
                f"- {safe(validation['position'])}: **{safe(validation['status'])}**"
                + (f" — {safe(validation['reason'])}" if validation["reason"] else "")
            )
        lines.append("")
    if audit.get("test"):
        lines += ["Observed steps:", ""]
        for step in audit["test"]:
            lines.append(
                f"- {safe(step.get('step'))}. {safe(step.get('action'))} → {safe(step.get('result'))}"
                + (f" ({safe(step.get('url'))})" if step.get("url") else "")
            )
        lines.append("")
    findings = audit.get("findings") or []
    if findings:
        lines += ["Findings:", ""]
        for finding in findings:
            lines.append(
                f"- **{safe(finding.get('severity'))} · {safe(finding.get('source'))}: {safe(finding.get('title'))}.** "
                f"{safe(finding.get('impact') or finding.get('description'))}"
            )
        lines.append("")
    trace = (
        f"{metadata['messages']} trace messages; "
        + ", ".join(
            f"{safe(name)} {count}" for name, count in sorted(metadata["tools"].items())
        )
        if metadata
        else f"trace unavailable ({trace_errors.get(agent['id'], 'not returned')})"
    )
    lines.append(
        f"Technical record: {agent.get('iteration', 0)} agent iterations; "
        f"{trace}; browser {safe(agent.get('browser_type'))}; "
        f"device {safe(agent.get('device'))}."
    )
    lines.append("")

lines += ["## Delivered email metadata", ""]
for actor in ("admin", "tutor", "student"):
    name = f"kanvise-real-{actor}-{MAILBOX_TAG}"
    try:
        emails = get("/mailboxes/" + name + "/emails").get("emails", [])
        lines += [f"### {actor.capitalize()} mailbox", ""]
        if emails:
            for email in emails:
                lines.append(
                    f"- {safe(email.get('received_at'))}: {safe(email.get('subject'))} "
                    f"from {safe(email.get('sender'))}"
                )
        else:
            lines.append("- No delivered messages observed at collection time.")
    except urllib.error.HTTPError as error:
        lines += [f"### {actor.capitalize()} mailbox", "", f"- Mailbox API returned HTTP {error.code}; delivery is unverified."]
    lines.append("")

OUTPUT.write_text("\n".join(lines) + "\n")
print(f"Wrote {OUTPUT} for {len(nodes)} planned steps and {len(by_label)} observed agents")
