"""Export unaltered native simulator captures as opaque RGB App Store candidates.

Requires Pillow. Only removes an entirely opaque alpha channel: no resizing,
retouching, overlays or content generation. See docs/app-store/screenshots.zh-CN.md.
"""
import argparse
import hashlib
import json
from datetime import datetime, timezone
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("--iphone-artifacts", type=Path, required=True)
parser.add_argument("--ipad-artifacts", type=Path, required=True)
args = parser.parse_args()
app = json.loads((ROOT / "apps/mobile/app.json").read_text())["expo"]
output = ROOT / "docs/app-store/screenshots"
entries = []
scenes = [
    ("travel-home", "01-day-trips"),
    ("travel-plan", "02-itinerary"),
    ("travel-map", "03-map"),
    ("travel-phrases", "04-phrases"),
    ("store-translation", "05-translation"),
]
for family, directory, size in [
    ("iphone", args.iphone_artifacts, (1320, 2868)),
    ("ipad", args.ipad_artifacts, (2064, 2752)),
]:
    (output / family).mkdir(parents=True, exist_ok=True)
    for scene, filename in scenes:
        source = directory / f"smoke-{scene}.png"
        target = output / family / f"{filename}.png"
        with Image.open(source) as screenshot:
            if screenshot.size != size:
                raise ValueError(f"{source}: expected {size}, got {screenshot.size}; do not resize.")
            if screenshot.convert("RGBA").getchannel("A").getextrema() != (255, 255):
                raise ValueError(f"{source}: transparency detected; recapture instead of flattening.")
            screenshot.convert("RGB").save(target, optimize=True)
        entries.append({
            "file": str(target.relative_to(output)), "width": size[0], "height": size[1],
            "sha256": hashlib.sha256(target.read_bytes()).hexdigest(),
            "source": f"{directory.parent.name}/{directory.name}/{source.name}",
        })
manifest = {
    "preparedAt": datetime.now(timezone.utc).isoformat(),
    "version": app["version"], "buildNumber": app["ios"]["buildNumber"],
    "runtime": "Native iOS 27.2 Release simulator, iPhone 17 Pro Max and iPad Pro 13-inch (M5)",
    "content": "Actual app UI with editable Kyoto sample, Apple MapKit, offline starter dialogue and a handwritten translation for a demonstration profile. No real trip, credential or provider inference in these screenshots.",
    "processing": "Simulator status bar set to 9:41 and full battery. Removed opaque alpha channel only. Native pixel sizes retained.",
    "status": "Development candidates. Recheck against the signed final build and real provider behavior before submission.",
    "screenshots": entries,
}
(output / "manifest.json").write_text(json.dumps(manifest, indent=2, ensure_ascii=False) + "\n")
print(f"Prepared {len(entries)} opaque RGB native screenshots and provenance in {output}")
