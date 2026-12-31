import { fileURLToPath } from 'node:url';
import { lightTheme, darkTheme } from '../packages/tabitomo-core/src/designTokens';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { PRIVACY_SECTIONS, PRIVACY_UPDATED, ISSUE_URL } from '../packages/tabitomo-core/src/legal';

process.chdir(fileURLToPath(new URL('..', import.meta.url)));
const escape = (s: string) => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
const page = (title: string, content: string, lang = 'en') => `<!doctype html>
<html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="color-scheme" content="light dark"><title>${escape(title)} · tabitomo</title><style>
  :root {
    --ink: light-dark(${lightTheme.travelInk}, ${darkTheme.travelInk});
    --action: light-dark(${lightTheme.accentStrong}, ${darkTheme.accentStrong});
    --surface: light-dark(${lightTheme.card}, ${darkTheme.card});
    --line: light-dark(${lightTheme.travelOutline}, ${darkTheme.travelOutline});
  }
  body { margin:auto; max-width:760px; padding:12px 20px 48px; overflow-wrap:anywhere;
    font:1.0625rem/1.55 -apple-system,system-ui,sans-serif; color:var(--ink);
    background:light-dark(${lightTheme.travelCanvas}, ${darkTheme.travelCanvas}) }
  a { color:var(--action); text-underline-offset:3px }
  :focus-visible { outline:2px solid var(--action); outline-offset:3px }
  nav { display:flex; flex-wrap:wrap; align-items:center; column-gap:16px; font-size:.9375rem; padding-bottom:8px }
  nav a { display:inline-flex; align-items:center; min-height:44px; text-decoration:none }
  nav a:hover { text-decoration:underline }
  nav a:first-child { font-size:1.25rem; font-weight:700; letter-spacing:-.04em; color:var(--ink); margin-right:auto }
  h1 { font-size:2.125rem; line-height:1.15; letter-spacing:-.03em }
  h2 { font-size:1.375rem; margin-top:2rem; line-height:1.3; letter-spacing:-.02em }
  details { padding:0 16px; background:var(--surface) }
  details + details { border-top:1px solid var(--line) }
  details:first-of-type { border-radius:18px 18px 0 0 }
  details:last-of-type { border-radius:0 0 18px 18px }
  pre { white-space:pre-wrap; overflow-wrap:anywhere; font-size:.875rem; padding-bottom:1rem; margin:0 }
  summary { cursor:pointer; padding:12px 0; min-height:24px }
  summary::marker { color:var(--action) }
</style></head><body><nav><a href="/">tabitomo</a><a href="/privacy.html">Privacy</a><a href="/privacy.zh-CN.html">隐私政策</a><a href="/support.html">Support</a><a href="/licenses.html">Licenses</a></nav><main><h1>${escape(title)}</h1>${content}</main></body></html>\n`;
await mkdir('public', { recursive: true });
await writeFile('public/privacy.html', page('Privacy policy', `<p>Updated ${PRIVACY_UPDATED}</p>` + PRIVACY_SECTIONS.map(s => `<h2>${escape(s.title)}</h2><p>${escape(s.body)}</p>`).join('') + `<p><a href="/support.html">Privacy support</a> · <a href="https://www.apple.com/legal/privacy/">Apple privacy policy</a></p>`));
await writeFile('public/support.html', page('Support / 使用帮助', `
  <p>Plan a day, ask about a place, practice a conversation or translate text, speech and photos. The current interface is in English.</p>
  <p>旅友支持行程规划、地点问答、场景对话，以及文字、语音和图片翻译。当前界面为英文。</p>
  <h2>Plan without an account / 手动规划</h2>
  <p>In Plan, use New trip to set the destination, dates and local language. Add stops, fix reservation times and choose a travel mode between stops. Edit a stop to move it to a different day. Use a map pin at both ends for live estimates where supported. For unsupported routes, check Apple Maps or enter a duration. Times follow the destination’s local clock.</p>
  <p>在 Plan 中新建行程，选择目的地、日期和当地语言。添加地点、预约和停留时长，点击两站中间的交通方式即可更改。编辑地点可以跨天移动。两端都有地图标记时可在支持的地区查询耗时，也可打开 Apple 地图或手填时长。日程按目的地当地时间计算。</p>
  <p>Tap the circle beside a stop to mark or undo a visit. Use the … menu to skip a stop or make it next. Restore a skipped stop at the end of the list. In the editor, Move after changes its position. Adjust times previews the rest of the day from your departure time. On the current day, Use location checks for nearby stops while Plan is visible. Tap Navigate for directions in Apple Maps.</p>
  <p>点站点旁的圆圈可标记已到访或撤销。用 … 菜单跳过站点或设为下一站，在列表底部可恢复。编辑站点时可用 Move after 调整位置。用 Adjust times 可按实际出发时间预览后续安排。当天在 Plan 中开启 Use location，可在前台查看附近的行程站点。点 Navigate 可直接打开 Apple 地图导航。</p>
  <p>Tap the … menu on a stop and choose Directions to see walking, driving, transit and cycling options from your location. Map coverage varies. Check schedules and transfers in Apple Maps.</p>
  <p>点任意一站的 … → Directions，即可从当前位置查看步行、驾车、公交和骑行选项。各地覆盖不同，班次与换乘请在 Apple 地图确认。</p>
  <h2>Choose a model / 配置模型</h2>
  <p>On iOS, tap the gear and then the Settings title to switch sections. Settings → AI offers a remote provider, a compatible local server or a supported device model. Your phone reaches your computer through its LAN address. Use a chat model for the guide. Put translation-only models in Translate. Web Search needs a DeepSeek key. No account or key is needed for manual plans or built-in conversations. Provider accounts and fees may apply for online features.</p>
  <p>在 iOS 上点齿轮打开设置，点顶部的 Settings 标题切换分类。在 Settings → AI 中选择远程服务、局域网模型或支持的端侧模型。手机连接电脑需填写电脑的局域网地址。向导使用通用对话模型，翻译专用模型在 Translate 中配置。联网搜索需要 DeepSeek 密钥。手动规划和内置会话不需要密钥，在线服务可能收费。</p>
  <h2>Travel history / 旅行记录</h2>
  <p>In Plan, open Travel history. Filter by year, month or name. Use Record trip for a past journey. A stop appears under Footprints when you mark it visited. Choose Add footprint to record another place, with an optional note and pin. Open a visit to change its date or remove it.</p>
  <p>在 Plan 打开 Travel history，按年月或名称查找旅行。选择 Record trip 补记往日旅程。标记到访后，站点会出现在 Footprints。用 Add footprint 单独记录一个地点，按需填写备注、添加地图标记。点开记录可修改到访日期或删除。</p>
  <p>On iOS, open Settings → Data → iCloud for travel to sync trips and footprints with the same iCloud account. The switch starts off. Use Sync travel now to retry after reconnecting. Saved conversations stay local.</p>
  <p>iOS 可在 Settings → Data → iCloud for travel 开启同一 iCloud 账号下的行程与足迹同步。此功能默认关闭。恢复网络后可用 Sync travel now 重试。收藏的会话始终留在本机。</p>
  <h2>Privacy and deletion / 隐私与删除</h2>
  <p>Use Settings → Data → Privacy to remove local trips, footprints and saved conversations or to delete settings and keys. On iOS, delete the iCloud travel copy and iCloud settings separately. Manage model files in Offline. Read the <a href="/privacy.html">privacy policy</a>.</p>
  <p>通过 Settings → Data → Privacy 删除本地行程、足迹和已存会话，或单独删除设置与密钥。iOS 的 iCloud 旅行副本和云端设置需分别删除，在 Offline 管理模型。查看<a href="/privacy.zh-CN.html">隐私政策</a>。</p>
  <h2>Contact / 反馈</h2>
  <p><a href="${ISSUE_URL}">GitHub Issues</a> is public. Do not post keys, private trips, personal data, recordings, images or settings files. 提交公开反馈时请勿包含任何个人数据、行程、密钥、录音、照片或配置文件。</p>
`));
const zh = [
  ['规划与旅行数据', '旅友不需要注册账号。手动添加、编辑行程无需 AI 或定位。行程、足迹、地址、地图标记、计划时间、到访和出发时间、跳过记录、备注和收藏的对话保存在本机或当前浏览器，不随设置同步或导出。只有主动确认到访的站点才会生成足迹。向导问答、检索结果和实时交通估时只保留在内存中，你可以主动添加地点或收藏会话。旅友不运营行程历史服务器，也未集成广告或统计 SDK。'],
  ['可选的 iOS 旅行同步', 'Settings → Data 中的 Sync trips and footprints 默认关闭。开启后，行程、站点、地址、时间、交通方式、到访和跳过记录、保存的地图标记（可含精确坐标）、足迹和备注会与私人 iCloud 数据库合并。单条记录的修改和删除会同步到同一账号下开启了此功能的设备。系统保留已删除项目的随机标识，防止离线设备恢复旧内容。账号绑定标识及同步开关仅存于本机钥匙串。收藏的会话和实时定位不参与同步。Web 的旅行记录留在当前浏览器。'],
  ['位置与地图', '在 Plan 开启 Use location 后，仅在查看当天行程时定期定位，在设备上判断附近的站点，可随时停止。向导、交通比较和足迹中的 Use my location 按需请求单次定位。足迹中的地图标记只有在你保存记录后才会存入旅行记录。应用不在后台跟踪。查询所在城市时，坐标保留两位小数。Web 默认向 OpenFreeMap 请求可见区域的底图。启用 Geoapify 时，地点搜索、附近问答和路线查询会经由本站向 Geoapify 发送相关区域、地点查询词、类别、坐标或交通方式。主动查询附近地点或预计耗时时，可使用所选标记的精确坐标或当前设备位置。iOS 应用、Web 可选的 Apple 地图和 Apple 地图链接会将相关地点、坐标、地图区域或交通方式发送给 Apple 及其地区服务商。你也可以手填地区或手动规划。设备定位不会自动保存为行程。'],
  ['AI 与联网搜索', '使用在线服务时，相关数据会离开本地，应用不会为每次请求另行弹窗。所选模型可收到问题、近期上下文、语言、场景、选定区域、日期、时间安排、站点名称、已到访标记、附近搜索结果名称、距离、步行估时和搜索摘要。向导将设备坐标保留两位小数，不发送实际到访和出发时间、足迹列表、行程和站点备注、到访笔记或地址字段。开启 Web Search 时，问题及相关区域、日期、场景、站点或候选地点名称会发送到 DeepSeek，无法获取城市时可能使用界面所示的近似位置。自行输入的内容也可能包含敏感信息。关闭搜索可停止后续检索，取消操作无法收回已发送的数据。'],
  ['翻译、图片和语音', '输入时可能自动翻译。文字、转写、语言指令、选择的图片或录音按需发送给所配置的翻译、识图、视觉或语音服务。Apple Vision、已安装的本地语音及识图模型和受支持的端侧文字模型在本机处理输入。标准 Apple Speech 与浏览器语音可能使用网络服务。本地识别后，文字仍可能由在线模型翻译。朗读使用系统语音。切换主模型不会关闭单独配置的服务。'],
  ['服务和设备权限', '相机、麦克风、语音识别、局域网和定位均为可选系统权限，可在系统或浏览器中更改。应用可访问你选取的照片和文件。本地服务器可能转发请求，局域网 HTTP 流量未加密，请使用可信主机和网络。下载模型会访问文件托管方，移动端模型来自 Hugging Face。服务商会收到 IP 地址等连接信息及必要的服务密钥。OpenRouter 等路由服务可能转发请求，费用、保留、训练用途及处理地区取决于服务和账号设置。'],
  ['设置与存储', 'iOS 设置和密钥保存于 Keychain。私有 iCloud 设置同步默认开启，密钥使用 CloudKit 加密字段，可在保存前通过 Settings → Data 关闭。旅友不会获取 iCloud 登录凭据。Web 设置与密钥保存于浏览器本地存储。本地访问标记用于再次打开应用，可通过 /welcome 访问介绍页。临时照片和录音可能保留到缓存被清除，已安装模型需自行移除。'],
  ['删除与导出', '在 Settings → Data → Privacy 中，Delete travel data 删除本机行程、足迹和已存会话，关闭本机旅行同步。Delete saved settings 单独删除本机设置和密钥并关闭设置同步。iOS 可分别使用 Delete iCloud travel copy 和 Delete iCloud settings 删除对应的云端副本，仅保留不含原内容的删除标记。其他设备重新联网后会暂停对应的同步并保留本地副本。重启同步可能重新上传本地数据，云端删除失败可以重试。卸载应用可能保留 Keychain 和 iCloud 数据。请在 Offline 中移除模型，或在 Web 清除站点数据。导出的配置和二维码含有加密密钥，需自行删除。撤销密钥或删除服务端日志请联系相应服务商。'],
  ['支持与更新', '项目反馈区公开可见，请勿包含个人信息、轨迹、密钥、录音、图片或配置文件。旅友不会出售你的内容或用于广告追踪。请核对重要翻译、地点、开放时间和路线。数据处理方式发生变化时会更新本政策。'],
];
await writeFile('public/privacy.zh-CN.html', page('隐私政策', `<p>更新日期：${PRIVACY_UPDATED}</p>` + zh.map(([title, body]) => `<h2>${title}</h2><p>${body}</p>`).join('') + '<p><a href="/support.html">支持与隐私请求</a></p>', 'zh-CN'));
const notices = await readFile('apps/mobile/src/licenses.json', 'utf8');
const entries = JSON.parse(notices) as { title: string; text: string }[];
await writeFile('public/licenses.html', page('Open-source licenses', entries.map(s => `<details><summary>${escape(s.title)}</summary><pre>${escape(s.text)}</pre></details>`).join('')));
console.log('Prepared privacy (English/Chinese), support and license pages. Publication must be verified separately.');
