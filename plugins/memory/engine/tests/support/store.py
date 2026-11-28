import os
from pathlib import Path


def usage_log_path() -> Path:
    return Path(os.environ["MEM_DATA"]) / "usage" / "log.jsonl"
