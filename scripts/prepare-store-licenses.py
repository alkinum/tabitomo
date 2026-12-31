"""Generate redistributable notices from installed packages and CocoaPods."""
import hashlib
import json
import plistlib
import subprocess
import urllib.request
from pathlib import Path

root = Path(__file__).resolve().parent.parent
inventory = json.loads(subprocess.check_output(['pnpm', 'licenses', 'list', '--prod', '--json'], cwd=root))
entries = []
missing = []
supplements = json.loads((root / 'docs/app-store/upstream-licenses.json').read_text())
supplements_by_version = {(item['name'], item['version']): item for item in supplements}
resolved_upstream = []
license_names = ('license', 'licence', 'notice', 'copying', 'unlicense')
for packages in inventory.values():
    for package in packages:
        texts = []
        for location in package.get('paths', []):
            directory = Path(location)
            for item in directory.iterdir():
                if item.is_file() and item.name.lower().startswith(license_names):
                    text = item.read_text(errors='replace').strip()
                    if text and text not in texts:
                        texts.append(text)
            # These published packages include their own full notice outside the root.
            if package['name'] == 'murmurhash-js':
                text = (directory / 'README.md').read_text().split('## License (MIT)', 1)[1].strip()
                if text not in texts:
                    texts.append(text)
            if package['name'] == 'bplist-parser':
                text = (directory / 'README.md').read_text().split('## License', 1)[1].strip()
                if text not in texts:
                    texts.append(text)
            if package['name'] == '@react-native/debugger-frontend':
                text = (directory / 'dist/third-party/LICENSE').read_text().strip()
                if text not in texts:
                    texts.append(text)
            # Preserve embedded third-party notices separately from the package license.
            for item in directory.rglob('*'):
                if item.is_file() and item.parent != directory and item.name.lower() in ('license', 'license.md', 'license.txt', 'notice', 'notice.txt', 'copying', 'unlicense'):
                    text = item.read_text(errors='replace').strip()
                    if text:
                        entries.append({'title': package['name'] + ' / ' + str(item.relative_to(directory)), 'text': text})
        title = package['name'] + ' ' + ', '.join(package['versions'])
        if not texts:
            unresolved_versions = []
            for version in package['versions']:
                supplement = supplements_by_version.get((package['name'], version))
                if supplement:
                    entries.append({'title': package['name'] + ' ' + version, 'text': supplement['text']})
                    resolved_upstream.append({'name': package['name'], 'version': version, 'source': supplement['source']})
                else:
                    unresolved_versions.append(version)
            if unresolved_versions:
                missing.append(package['name'] + ' ' + ', '.join(unresolved_versions))
        if texts:
            entries.append({'title': title, 'text': '\n\n'.join(texts)})

pods = root / 'apps/mobile/ios/Pods/Target Support Files/Pods-tabitomo/Pods-tabitomo-acknowledgements.plist'
for item in plistlib.loads(pods.read_bytes())['PreferenceSpecifiers']:
    if item.get('Title') and item.get('FooterText'):
        entries.append({'title': item['Title'] + ' (iOS)', 'text': item['FooterText']})
# Keep notices in the app even for Files imports, which contain only runtime files.
def upstream_notice(title, url, sha256, credit=''):
    with urllib.request.urlopen(url, timeout=30) as response:
        raw = response.read()
    if hashlib.sha256(raw).hexdigest() != sha256:
        raise ValueError(f'Unexpected notice for {title}')
    entries.append({'title': title, 'text': credit + raw.decode('utf-8')})

upstream_notice('sherpa-onnx 1.13.4',
                'https://raw.githubusercontent.com/k2-fsa/sherpa-onnx/v1.13.4/LICENSE',
                'cfc7749b96f63bd31c3c42b5c471bf756814053e847c10f3eb003417bc523d30')
upstream_notice('Whisper Base (OpenAI, sherpa-onnx INT8)',
                'https://raw.githubusercontent.com/openai/whisper/6e3be77e1a105e59086e3e21ff5f609fd6fa89a5/LICENSE',
                'b5d65a59060e68c4ff940e1eddfa6f94b2d68fdf58ed7f4dd57721c997e35e9d')
upstream_notice('PaddleOCR PP-OCRv6 Small',
                'https://raw.githubusercontent.com/PaddlePaddle/PaddleOCR/b9da97bea9db53ea5cbb1c32bf5c53b9d09be7b1/LICENSE',
                '3840c5c0c61c294264d2dd77b8777be6ddd90121ef4e0e64abcd22edea581d6e')
upstream_notice('FunASR code',
                'https://raw.githubusercontent.com/modelscope/FunASR/8c336fed790bffa6805357ad3f439fac7a3c1e6a/LICENSE',
                'f382b62dcc61fc566b9215b1e3b604b539bfd96ed52ae1eeff5090f6dc176057')
upstream_notice('SenseVoiceSmall weights · FunAudioLLM / FunASR, Alibaba Group',
                'https://huggingface.co/FunAudioLLM/SenseVoiceSmall/raw/3199c999659c4c8ebc379e58ac0855ef11a6c676/MODEL_LICENSE.md',
                '43e61671aac902b3b60ca4f86f66c0e2b682f1326140ff3a7a7f602b184d8f91',
                'Original model https://huggingface.co/FunAudioLLM/SenseVoiceSmall\n'
                'sherpa-onnx INT8 conversion https://huggingface.co/csukuangfj/sherpa-onnx-sense-voice-zh-en-ja-ko-yue-2024-07-17\n\n')
entries.append({'title': 'tabitomo', 'text': (root / 'LICENSE').read_text() + '\n\n' + (root / 'NOTICE').read_text()})
# CocoaPods and JS dependencies share notices. Keep one copy of each exact text.
grouped = {}
for entry in entries:
    grouped.setdefault(entry['text'], []).append(entry['title'])
result = [{'title': ', '.join(sorted(set(titles))), 'text': text} for text, titles in grouped.items()]
result.sort(key=lambda item: item['title'].lower())
(root / 'apps/mobile/src/licenses.json').write_text(json.dumps(result, ensure_ascii=False, indent=2) + '\n')
(root / 'docs/app-store/license-inventory.json').write_text(json.dumps({'noticeGroups': len(result), 'resolvedFromPinnedUpstream': resolved_upstream, 'packagesWithoutVerifiedPrimaryNotice': missing, 'note': 'Inventory includes the production workspace graph, including Web-only packages and build tools. Embedded notices and pinned upstream primary licenses are included; unresolved packages still need review against the final bundle and upstream sources.'}, indent=2) + '\n')
print(f'Prepared {len(result)} notice groups; {len(resolved_upstream)} package versions resolved from pinned upstream; {len(missing)} primary notices still need review (see inventory).')
