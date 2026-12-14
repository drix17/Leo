#!/usr/bin/env python3
"""Append a validated repository_dispatch message to messages.json."""

import json
import os
import re
import sys
import uuid
from datetime import datetime
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
EVENT_FILE = Path(os.environ.get("GITHUB_EVENT_PATH", "event.json"))
MESSAGES_FILE = ROOT / "messages.json"


def _validate_text(value, field, max_length):
    if not isinstance(value, str):
        raise ValueError(f"{field} must be a string")
    value = value.strip()
    if not value or len(value) > max_length:
        raise ValueError(f"{field} must be between 1 and {max_length} characters")
    if re.search(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]", value):
        raise ValueError(f"{field} contains unsupported control characters")
    return value


def validate_message(payload):
    if not isinstance(payload, dict):
        raise ValueError("client_payload must be an object")

    message_id = payload.get("id")
    try:
        message_id = str(uuid.UUID(message_id))
    except (ValueError, TypeError, AttributeError) as error:
        raise ValueError("id must be a UUID") from error

    name = _validate_text(payload.get("name"), "name", 60)
    message = _validate_text(payload.get("message"), "message", 500)
    submitted_at = payload.get("submittedAt")
    if not isinstance(submitted_at, str):
        raise ValueError("submittedAt must be an ISO timestamp")
    try:
        parsed_date = datetime.fromisoformat(submitted_at.replace("Z", "+00:00"))
    except ValueError as error:
        raise ValueError("submittedAt must be an ISO timestamp") from error
    if parsed_date.tzinfo is None:
        raise ValueError("submittedAt must include a timezone")

    return {
        "id": message_id,
        "name": name,
        "message": message,
        "submittedAt": submitted_at,
    }


def append_message(messages_file, payload):
    entry = validate_message(payload)
    messages_file = Path(messages_file)
    try:
        messages = json.loads(messages_file.read_text(encoding="utf-8"))
    except FileNotFoundError:
        messages = []
    except json.JSONDecodeError as error:
        raise ValueError("messages.json is not valid JSON") from error

    if not isinstance(messages, list):
        raise ValueError("messages.json must contain a JSON array")
    if any(not isinstance(item, dict) for item in messages):
        raise ValueError("messages.json contains an invalid entry")
    if any(item.get("id") == entry["id"] for item in messages):
        return False

    messages.append(entry)
    messages_file.write_text(
        json.dumps(messages, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    return True


def main():
    event = json.loads(EVENT_FILE.read_text(encoding="utf-8"))
    payload = event.get("client_payload") if isinstance(event, dict) else None
    if append_message(MESSAGES_FILE, payload):
        print("Appended farewell message.")
    else:
        print("Message was already saved; no changes made.")


if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError, json.JSONDecodeError) as error:
        print(f"Unable to append farewell message: {error}", file=sys.stderr)
        sys.exit(1)
