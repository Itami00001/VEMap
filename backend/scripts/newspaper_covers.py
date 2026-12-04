"""Generate lightweight previews for the public newspaper archive."""

import argparse
import subprocess
from pathlib import Path
from tempfile import TemporaryDirectory

from app.db.database import SessionLocal
from app.modules.cities.newspapers import COVER_DIRECTORY, issues


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, default=COVER_DIRECTORY)
    args = parser.parse_args()
    args.output.mkdir(parents=True, exist_ok=True)

    with SessionLocal() as db:
        by_id, _ = issues(db)

    generated = reused = failed = 0
    with TemporaryDirectory(dir=args.output) as work:
        preview = Path(work) / "cover"
        jpeg = preview.with_suffix(".jpg")
        for issue in by_id.values():
            if issue.path is None:
                continue
            target = args.output / f"{issue.id}.jpg"
            if target.is_file() and target.stat().st_mtime_ns >= issue.path.stat().st_mtime_ns:
                reused += 1
                continue
            try:
                subprocess.run(
                    ["pdftoppm", "-f", "1", "-l", "1", "-singlefile", "-scale-to", "360",
                     "-jpeg", "-jpegopt", "quality=68,optimize=y,progressive=y", str(issue.path), str(preview)],
                    stdout=subprocess.DEVNULL, stderr=subprocess.PIPE, timeout=30, check=True,
                )
                if not jpeg.is_file() or jpeg.stat().st_size == 0:
                    raise OSError("Preview is missing")
                jpeg.replace(target)
                generated += 1
            except (OSError, subprocess.SubprocessError) as error:
                jpeg.unlink(missing_ok=True)
                print(f"{issue.id}: {type(error).__name__}", flush=True)
                failed += 1

    print(f"generated={generated} reused={reused} failed={failed}", flush=True)
    return int(failed > 0)


if __name__ == "__main__":
    raise SystemExit(main())
