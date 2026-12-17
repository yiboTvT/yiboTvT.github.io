import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { marked } from 'marked';
import YAML from 'yaml';
import OpenCC from 'opencc-js';
import sharp from 'sharp';
import { unpublishedMarkdownUrl } from './markdown-links.mjs';

const exec = promisify(execFile);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const staticDir = path.join(root, 'static');
const cacheDir = path.join(root, '.cache', 'projects');
const config = JSON.parse(await fs.readFile(path.join(root, 'projects.json'), 'utf8'));
const generatedAt = new Date().toISOString();
const assetHashes = { css: '', js: '' };
const sourceAssetCache = new Map();
const simplifiedToTraditional = OpenCC.Converter({ from: 'cn', to: 'twp' });

function contentHash(content) {
  return crypto.createHash('sha256').update(content).digest('hex').slice(0, 10);
}
function minifyCss(css) {
  return css
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\s+/g, ' ')
    // Keep whitespace before ':' in selectors: `.docs-body :not(pre)` is not
    // the same selector as `.docs-body:not(pre)`. Only declaration colons
    // need their following whitespace removed.
    .replace(/\s*([{};,])\s*/g, '$1')
    .replace(/:\s+/g, ':')
    .replace(/;}/g, '}')
    .trim();
}
function minifyJs(js) {
  return js
    .split(/\r?\n/)
    .map(line => line.trim())
    .filter(line => line && !line.startsWith('//'))
    .join('\n');
}
function minifySvg(svg) {
  return svg.replace(/>\s+</g, '><').trim();
}
function pngToIco(pngBuffer, size = 32) {
  const header = Buffer.alloc(22);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // type: 1 = ICO
  header.writeUInt16LE(1, 4); // count: 1 image
  header.writeUInt8(size >= 256 ? 0 : size, 6);
  header.writeUInt8(size >= 256 ? 0 : size, 7);
  header.writeUInt8(0, 8); // color palette
  header.writeUInt8(0, 9); // reserved
  header.writeUInt16LE(1, 10); // color planes
  header.writeUInt16LE(32, 12); // bits per pixel
  header.writeUInt32LE(pngBuffer.length, 14); // image size
  header.writeUInt32LE(22, 18); // offset
  return Buffer.concat([header, pngBuffer]);
}

const copy = {
  'zh-CN': {
    skip: '跳到正文', navDocs: '文档', navProjects: '项目', navGithub: 'GitHub', theme: '切换明暗模式', menu: '打开菜单',
    frameworkEyebrow: '开源 · Python · MCP · Vibe Coding', frameworkTitle: '许个愿，\n得到可部署的自动化程序。',
    frameworkLead: '在 Codex、Claude Code 或任何支持 MCP 的编程代理中描述需求。代理通过 MCP 观察 Windows 应用、游戏或安卓设备，编写 Python 任务，在真实目标上运行并修复失败；ok-script 再把任务连同桌面 GUI 打包成可独立运行的 Windows 安装包。',
    onmyojiEyebrow: '阴阳师 · 后台自动化 · Windows', onmyojiTitle: '阴阳师的日常，\n交给 ok-Onmyoji。',
    onmyojiLead: '基于图像识别的阴阳师自动化工具，支持后台运行、多开、定时任务与常用战斗、日常流程。',
    appEyebrow: '鸣潮 · 后台自动化 · Windows', appTitle: '重复的日常，\n交给 ok-ww。',
    appLead: '基于计算机视觉的鸣潮自动化工具。支持后台运行、智能角色识别与 4K 分辨率，不读取内存、不修改游戏文件。',
    nteEyebrow: '异环 · 后台自动化 · Windows', nteTitle: '探索海特洛市，\n日常交给 ok-nte。',
    nteLead: '面向《异环》的计算机视觉自动化工具，支持后台运行、一键日常、智能战斗与都市闲趣，不读取游戏内存、不修改游戏文件。',
    starEyebrow: '星痕共鸣 · 视觉自动化 · Windows', starTitle: '星痕旅程，\n交给 ok-star-resonance。',
    starLead: '面向《星痕共鸣》的视觉与网络自动化工具，覆盖钓鱼、采集、副本和 MIDI 演奏等玩法，通过 Windows 接口模拟操作，不读取游戏内存、不修改游戏文件。',
    kesEyebrow: '卡厄思梦境 · 后台自动化 · Windows', kesTitle: '突破卡厄思，\n日常交给 ok-kes。',
    kesLead: '面向《卡厄思梦境》的计算机视觉自动化工具，支持自动卡厄思、自动出击、半自动剧情和后台运行，不读取游戏内存、不修改游戏文件。',
    endEyebrow: '终末地 · 后台自动化 · Windows', endTitle: '终末地日常，\n交给 ok-end-field。',
    endLead: '基于图像识别的《明日方舟：终末地》自动化工具，支持后台运行，不读取游戏内存、不修改游戏文件。',
    gf2Eyebrow: '少女前线2：追放 · 后台自动化 · Windows', gf2Title: '少前2日常，\n交给 ok-gf2。',
    gf2Lead: '基于图像识别的《少女前线2：追放》PC 版自动化工具，一键完成日常、周常与清图，支持后台运行，不读取游戏内存、不修改游戏文件。',
    dnaEyebrow: '二重螺旋 · 后台自动化 · Windows', dnaTitle: '二重螺旋副本挂机，\n交给 ok-duet-night-abyss。',
    dnaLead: '基于图像识别的《二重螺旋》自动化工具，支持后台副本挂机，不读取游戏内存、不修改游戏文件。',
    bd2Eyebrow: '棕色尘埃2 · PC 自动化 · Windows', bd2Title: '棕尘2日常，\n交给 ok-bd2。',
    bd2Lead: '基于图像识别的《棕色尘埃2》PC 版自动化工具，一键完成狩猎、跑商、跑图与每日奖励，不读取游戏内存、不修改游戏文件。',
    spEyebrow: '白银之城 · Windows 桌面助手', spTitle: '白银之城\n自动化助手', spLead: '用 ok-spa 自动完成《白银之城》的日常：辅助战斗、自动登录、跳过剧情、收集线索，以及城市地产、咖啡工坊与红藤卡牌。Windows 桌面应用，支持 16∶9 与 16∶10 窗口。仅支持简体中文游戏界面；游戏禁止自动操作，使用可能导致封号。',
    kiboEyebrow: '蓝色星原：旅谣 · 地图助手 · Windows', kiboTitle: '沿着航线，\n记录每一次相遇。', kiboLead: '用 ok-kibo 查看位置和朝向，探索新芽山谷与弗利斯城邦，把异色与闪光奇波的坐标保存在本机。自动跑图会模拟键鼠，存在封号风险。',
    apEyebrow: '蓝色星原：旅谣 · 视觉自动化 · Windows', apTitle: '星原旅途，\n日常交给 ok-ap。',
    apLead: '基于 ok-script 的《蓝色星原：旅谣》图像识别自动化工具，支持一键日常、家园任务、小游戏与交互辅助。',
    managerEyebrow: 'OK脚本管家 · 多游戏日常 · Windows', managerTitle: '所有游戏日常，\n交给 OK脚本管家。',
    managerLead: '把你的游戏日常脚本放在一起：一键安装、自动更新、排队执行。支持在 Windows 子会话中运行，不占用你的桌面，也支持安卓模拟器。',
    getStarted: 'MCP 快速开始', download: '下载最新版本', downloadGithub: '从 GitHub 下载', downloading: '正在下载…', downloadGuide: '下载已开始，请查看浏览器右上角', viewSource: '查看源码', readDocs: '阅读文档',
    githubUnavailable: 'GitHub 下载不可用？', communityLabel: '加入社区', sponsor: '赞助',
    faqKicker: '常见问题',
    stars: 'GitHub Stars', release: '最新版本', updated: '代码更新', online: '开源可用',
    capabilities: '核心能力', capabilitiesTitle: '为真实自动化场景而生', capabilitiesLead: '从图像感知到输入执行，从开发调试到持续发布，一套工具覆盖完整工作流。',
    projectsKicker: '项目', projectsTitle: '一个框架，多个项目', projectsLead: '每个项目拥有独立入口与自己的多语言文档，同时共享一致、清晰的使用体验。',
    explore: '访问项目 →', active: '活跃', community: '社区', archived: '归档',
    ctaTitle: '连接编程代理，开发你的第一个自动化任务。', ctaLead: '安装 ok-script，启动 MCP 运行时，让代理在你的 Windows 窗口或 ADB 设备上观察、运行并修复任务。', ctaButton: 'MCP 快速开始',
    docsFor: '文档目录', onPage: '本页内容', editGithub: '在 GitHub 查看源文件', lastGenerated: '页面生成时间',
    footer: '以 AGPL-3.0 协议开源。文档由项目源码自动生成。', allProjects: '全部项目'
  },
  en: {
    skip: 'Skip to content', navDocs: 'Docs', navProjects: 'Projects', navGithub: 'GitHub', theme: 'Toggle color theme', menu: 'Open menu',
    frameworkEyebrow: 'Open source · Python · MCP · Vibe coding', frameworkTitle: 'Make a wish.\nGet a deployable automation app.',
    frameworkLead: 'Describe the automation in Codex, Claude Code, or any coding agent with MCP. Through MCP, the agent observes your Windows application, game, or Android device, writes Python tasks, runs them against the real target, and fixes what fails. ok-script packages the result with a desktop GUI into a standalone Windows installer.',
    onmyojiEyebrow: 'Onmyoji · Background automation · Windows', onmyojiTitle: 'Leave Onmyoji routines\nto ok-Onmyoji.',
    onmyojiLead: 'Image-recognition automation for Onmyoji with background mode, multi-instance support, scheduling, and common battle and daily workflows.',
    appEyebrow: 'Wuthering Waves · Background automation · Windows', appTitle: 'Leave the routine\nto ok-ww.',
    appLead: 'Computer-vision automation for Wuthering Waves with background mode, intelligent character detection, and 4K support—without reading memory or changing game files.',
    nteEyebrow: 'Neverness to Everness · Background automation · Windows', nteTitle: 'Explore Hethereau.\nLeave the routine to ok-nte.',
    nteLead: 'Computer-vision automation for Neverness to Everness with background operation, one-click dailies, intelligent combat, and city activities—without reading memory or modifying game files.',
    starEyebrow: 'Star Resonance · Visual automation · Windows', starTitle: 'Enjoy the adventure.\nLeave the routine to ok-star-resonance.',
    starLead: 'Visual and network-assisted automation for Star Resonance, covering fishing, gathering, dungeons, and MIDI performances through simulated Windows input without reading memory or modifying game files.',
    kesEyebrow: 'Chaos Zero Nightmare · Background automation · Windows', kesTitle: 'Face the Chaos.\nLeave the routine to ok-kes.',
    kesLead: 'Computer-vision automation for Chaos Zero Nightmare with Auto Chaos, Auto Sortie, semi-automatic story progression, and background operation—without reading memory or modifying game files.',
    endEyebrow: 'Arknights: Endfield · Background automation · Windows', endTitle: 'Leave Endfield routines\nto ok-end-field.',
    endLead: 'Image-recognition automation for Arknights: Endfield with background operation, without reading game memory or modifying game files.',
    gf2Eyebrow: "Girls' Frontline 2: Exilium · Background automation · Windows", gf2Title: 'Leave GF2 routines\nto ok-gf2.',
    gf2Lead: "Image-recognition automation for Girls' Frontline 2: Exilium on PC: one-click dailies, weeklies, and map clearing with background operation, without reading game memory or modifying game files.",
    dnaEyebrow: 'Duet Night Abyss · Background automation · Windows', dnaTitle: 'Leave dungeon farming\nto ok-duet-night-abyss.',
    dnaLead: 'Image-recognition automation for Duet Night Abyss with background dungeon farming, without reading game memory or modifying game files.',
    bd2Eyebrow: 'BrownDust II · PC automation · Windows', bd2Title: 'Leave BrownDust II routines\nto ok-bd2.',
    bd2Lead: 'Image-recognition automation for BrownDust II on PC: hunts, trading, map runs, and daily rewards in one click, without reading game memory or modifying game files.',
    spEyebrow: 'Silver Palace · Windows desktop assistant', spTitle: 'Silver Palace\nautomation assistant', spLead: 'Automate your Silver Palace routine with ok-spa: assisted combat, auto login, story skipping, clue collection, plus city estate, the coffee workshop and Red Vine card game. A Windows desktop app for 16∶9 and 16∶10 windows. Requires the Simplified Chinese game interface. The game prohibits automation and may ban accounts for using it.',
    kiboEyebrow: 'Azur Promilia · Map assistant · Windows', kiboTitle: 'Follow your route.\nRemember each sighting.', kiboLead: 'Track your position with ok-kibo and save rare Kibo coordinates locally. Optional route automation simulates input and carries a risk of account suspension.',
    apEyebrow: 'Azur Promilia · Visual automation · Windows', apTitle: 'Enjoy Azur Promilia.\nLeave the routine to ok-ap.',
    apLead: 'Image-recognition automation for Azur Promilia built with ok-script, covering daily routines, home tasks, minigames, and interaction assistance.',
    managerEyebrow: 'Script manager · Many games · Windows', managerTitle: 'Every game routine,\nin one OK-Manager queue.',
    managerLead: 'Keep your daily game scripts in one place: install with one click, update automatically, and run them in a queue, in a Windows child session that keeps your desktop free or on Android emulators.',
    getStarted: 'Start with MCP', download: 'Download latest', downloadGithub: 'Download from GitHub', downloading: 'Downloading…', downloadGuide: 'Download started — check the top-right of your browser', viewSource: 'View source', readDocs: 'Read docs',
    githubUnavailable: 'GitHub download unavailable?', communityLabel: 'Join the community', sponsor: 'Sponsor',
    faqKicker: 'FAQ',
    stars: 'GitHub stars', release: 'Latest release', updated: 'Code updated', online: 'Open source',
    capabilities: 'Capabilities', capabilitiesTitle: 'Made for real automation work', capabilitiesLead: 'From visual perception to input, development diagnostics to continuous releases—the complete workflow in one toolkit.',
    projectsKicker: 'Projects', projectsTitle: 'One framework, many projects', projectsLead: 'Each project gets its own home and multilingual documentation while sharing one consistent, focused experience.',
    explore: 'Explore project →', active: 'Active', community: 'Community', archived: 'Archived',
    ctaTitle: 'Connect your coding agent. Build your first automation.', ctaLead: 'Install ok-script, start the MCP runtime, and let the agent observe, run, and fix tasks against your real window or ADB device.', ctaButton: 'Start with MCP',
    docsFor: 'Documentation', onPage: 'On this page', editGithub: 'View source on GitHub', lastGenerated: 'Page generated',
    footer: 'Open source under AGPL-3.0. Documentation is generated from project sources.', allProjects: 'All projects'
  },
  'zh-TW': {
    sponsor: '贊助',
    skip: '跳到正文', navDocs: '文件', navProjects: '專案', navGithub: 'GitHub', theme: '切換明暗模式', menu: '開啟選單',
    frameworkEyebrow: '開源 · Python · MCP · Vibe Coding', frameworkTitle: '許個願，\n得到可部署的自動化程式。', frameworkLead: '在 Codex、Claude Code 或任何支援 MCP 的程式設計代理中描述需求。代理透過 MCP 觀察 Windows 應用、遊戲或 Android 裝置，撰寫 Python 任務，在真實目標上執行並修復失敗；ok-script 再將任務連同桌面 GUI 打包成可獨立執行的 Windows 安裝程式。',
    kiboEyebrow: '藍色星原：旅謠 · 地圖助手 · Windows', kiboTitle: '沿著航線，\n記錄每一次相遇。', kiboLead: '使用 ok-kibo 查看位置與朝向，探索新芽山谷與弗利斯城邦，將異色與閃光奇波的座標儲存在本機。自動跑圖會模擬鍵鼠，可能導致帳號遭封鎖。',
    onmyojiEyebrow: '陰陽師 · 背景自動化 · Windows', onmyojiTitle: '陰陽師的日常，\n交給 ok-Onmyoji。', onmyojiLead: '基於圖像辨識的陰陽師自動化工具，支援背景執行、多開、排程與常用戰鬥、日常流程。',
    appEyebrow: '鳴潮 · 背景自動化 · Windows', appTitle: '重複的日常，\n交給 ok-ww。', appLead: '基於電腦視覺的鳴潮自動化工具，支援背景執行、智慧角色辨識與 4K 解析度，不讀取記憶體、不修改遊戲檔案。',
    managerEyebrow: 'OK腳本管家 · 多遊戲日常 · Windows', managerTitle: '所有遊戲日常，\n交給 OK腳本管家。', managerLead: '把你的遊戲日常腳本放在一起：一鍵安裝、自動更新、排隊執行。支援在 Windows 子工作階段中執行，不佔用你的桌面，也支援 Android 模擬器。',
    getStarted: 'MCP 快速開始', download: '下載最新版本', downloadGithub: '從 GitHub 下載', downloading: '正在下載…', downloadGuide: '下載已開始，請查看瀏覽器右上角', viewSource: '查看原始碼', readDocs: '閱讀文件', githubUnavailable: 'GitHub 無法下載？', communityLabel: '加入社群', faqKicker: '常見問題', stars: 'GitHub Stars', release: '最新版本', updated: '程式更新', online: '開源可用',
    capabilities: '核心能力', capabilitiesTitle: '為實際自動化場景而生', capabilitiesLead: '完整涵蓋辨識、執行與日常使用。', projectsKicker: '專案', projectsTitle: '一個框架，多個專案', projectsLead: '每個專案都有獨立入口與多語言文件。',
    explore: '前往專案 →', active: '活躍', community: '社群', archived: '封存', ctaTitle: '連接程式設計代理，開發你的第一個自動化任務。', ctaLead: '安裝 ok-script，啟動 MCP 執行環境，讓代理在你的 Windows 視窗或 ADB 裝置上觀察、執行並修復任務。', ctaButton: 'MCP 快速開始',
    docsFor: '文件目錄', onPage: '本頁內容', editGithub: '在 GitHub 查看來源', lastGenerated: '頁面產生時間', footer: '以 AGPL-3.0 授權開源。文件由專案原始碼自動產生。', allProjects: '全部專案'
  },
  ja: {
    sponsor: 'スポンサー',
    skip: '本文へ移動', navDocs: 'ドキュメント', navProjects: 'プロジェクト', navGithub: 'GitHub', theme: 'テーマを切り替え', menu: 'メニューを開く',
    frameworkEyebrow: 'オープンソース · Python · MCP · Vibe Coding', frameworkTitle: '願いを伝えれば、\n配布できる自動化アプリに。', frameworkLead: 'MCP 対応のコーディングエージェントに要望を伝えるだけ。エージェントが MCP 経由で対象アプリやデバイスを観察し、Python タスクを作成・実行・修正します。',
    appEyebrow: '鳴潮 · バックグラウンド自動化 · Windows', appTitle: '毎日のルーティンは、\nok-ww に。', appLead: 'コンピュータービジョンを活用した鳴潮自動化ツール。バックグラウンド動作、キャラクター自動認識、4K 解像度に対応し、メモリ読み取りやゲームファイルの変更は行いません。',
    getStarted: '開発を始める', download: '最新版をダウンロード', downloadGithub: 'GitHub からダウンロード', downloading: 'ダウンロード中…', viewSource: 'ソースを見る', readDocs: 'ドキュメント', githubUnavailable: 'GitHub から取得できない場合', communityLabel: 'コミュニティ', faqKicker: 'よくある質問', stars: 'GitHub Stars', release: '最新リリース', updated: '最終更新', online: 'オープンソース',
    capabilities: '主な機能', capabilitiesTitle: '実用的な自動化のために', capabilitiesLead: '認識から操作、日常の実行までを一つのツールで。', projectsKicker: 'プロジェクト', projectsTitle: '一つの基盤、多彩なプロジェクト', projectsLead: 'プロジェクトごとに独立した入口と多言語ドキュメントを提供します。',
    explore: 'プロジェクトへ →', active: '開発中', community: 'コミュニティ', archived: 'アーカイブ', ctaTitle: '最新版をダウンロードして始めましょう。', ctaLead: '説明とリスクに関する注意事項を確認してからご利用ください。', ctaButton: '開発を始める',
    docsFor: 'ドキュメント', onPage: 'このページ', editGithub: 'GitHub でソースを見る', lastGenerated: 'ページ生成日時', footer: 'AGPL-3.0 でオープンソース。ドキュメントはプロジェクトソースから自動生成されます。', allProjects: '全プロジェクト'
  }
};

const features = {
  framework: {
    'zh-CN': [['◉','观察真实目标','代理通过 MCP 截图已配置的窗口或 ADB 设备，看到的就是任务将要看到的。'],['▶','运行并验证','run_task 先恢复并验证起始状态，再执行任务；日志、状态和截图都保存在每次运行的目录中。'],['↻','热重载修复','list_tasks 定位任务源码，修改后用 reload_tasks 在运行中的进程里替换，无需重启。'],['↗','打包交付','任务连同桌面 GUI 打包成 Windows 安装包，交付后独立运行，不依赖代理或大模型调用。']],
    en: [['◉','Observe the real target','Over MCP, the agent screenshots the configured window or ADB device and sees exactly what the task will see.'],['▶','Run and verify','run_task restores and verifies the starting state, then runs the task, saving logs, status, and screenshots for every attempt.'],['↻','Repair with hot reload','list_tasks finds the task source; reload_tasks swaps in the fix inside the running process without a restart.'],['↗','Ship a standalone app','Package the tasks and desktop GUI as a Windows installer that runs without an agent or LLM calls.']]
  },
  application: {
    'zh-CN': [['◫','后台模式','游戏最小化或被遮挡时仍可运行。'],['◎','智能识别','自动识别角色，无需手动配置技能序列。'],['4K','高分辨率','覆盖 720p 到 4K，并兼容部分超宽屏。'],['♪','自动静音','后台运行时可自动静音，不打扰日常使用。']],
    en: [['◫','Background mode','Keep running while the game is minimized or covered.'],['◎','Smart recognition','Detect characters without hand-authored skill rotations.'],['4K','High resolution','From 720p through 4K, with partial ultrawide support.'],['♪','Automatic mute','Silence the game while automation runs in the background.']],
    'zh-TW': [['◫','背景模式','遊戲最小化或被遮擋時仍可執行。'],['◎','智慧辨識','自動辨識角色，不必手動設定技能序列。'],['4K','高解析度','支援 720p 至 4K，並相容部分超寬螢幕。'],['♪','自動靜音','背景執行時可自動靜音。']],
    ja: [['◫','バックグラウンド','最小化・遮蔽された状態でも動作。'],['◎','自動認識','キャラクターを認識し、手動設定を削減。'],['4K','高解像度','720p から 4K、一部ウルトラワイドに対応。'],['♪','自動ミュート','バックグラウンド実行中の音声を自動消音。']]
  },
  'ok-nte': {
    'zh-CN': [['✓','一键日常','自动完成经验与材料、咖啡舍、影院约会和羁遇赠礼。'],['◫','后台运行','游戏窗口置于后台时继续执行自动化任务。'],['◎','智能战斗','角色中心、特征管理与声音反馈共同驱动战斗。'],['♪','都市闲趣','自动完成钓鱼、鼓组音游与粉爪大劫案等活动。']],
    en: [['✓','One-click dailies','Automate experience, materials, café tasks, cinema dates, and gifts.'],['◫','Background operation','Keep automation running while the game window stays in the background.'],['◎','Intelligent combat','Character profiles, feature recognition, and audio feedback drive combat.'],['♪','City activities','Automate fishing, rhythm games, and other Hethereau activities.']]
  },
  'ok-star-resonance': {
    'zh-CN': [['✓','生活玩法自动化','支持钓鱼、简易采集、月卡领取、组队确认与协会狩猎。'],['16:9','广泛分辨率支持','适配任意 16:9 分辨率、窗口模式和全屏模式。'],['♪','MIDI 与谱面演奏','自动演奏 MIDI 文件和教学谱面，扩展游戏内音乐体验。'],['{ }','自定义脚本','允许用户编写自己的自动化脚本，并通过 PushDeer 接收状态通知。']],
    en: [['✓','Activity automation','Fishing, gathering, daily rewards, team confirmation, and guild hunting.'],['16:9','Flexible resolution','Works at any 16:9 resolution in windowed or fullscreen mode.'],['♪','MIDI performances','Play MIDI files and teaching scores automatically.'],['{ }','Custom scripts','Extend automation with user scripts and PushDeer status notifications.']]
  },
  'ok-kes': {
    'zh-CN': [['◎','自动卡厄思','自动处理路线、事件、战斗、商店、卡牌管理与奖励结算。'],['✓','自动出击','按可配置优先级自动出牌、选择主战员并处理路线节点。'],['◫','后台运行','游戏窗口最小化或被遮挡时继续执行自动化任务。'],['↗','配置共享','支持配置导入导出、热门配置和匿名胜率统计。']],
    en: [['◎','Auto Chaos','Handle routes, events, battles, shops, card management, and rewards.'],['✓','Auto Sortie','Play cards, select members, and navigate nodes using configurable priorities.'],['◫','Background operation','Continue automation while the game is minimized or covered.'],['↗','Shared configurations','Import, export, and discover popular configurations with anonymous statistics.']]
  },
  'ok-end-field': {
    'zh-CN': [['✓','日常任务','自动完成送礼、据点兑换、委托奖励与日常领取。'],['◫','后台运行','游戏窗口置于后台时继续执行自动化任务。'],['◎','图像识别','通过 OCR 与模板识别定位界面和交互目标。'],['↗','自动战斗','进入战斗后自动执行技能循环并识别战斗状态。']],
    en: [['✓','Daily routines','Automate gifts, outpost exchanges, commissions, and daily rewards.'],['◫','Background operation','Keep automation running while the game window stays in the background.'],['◎','Image recognition','Use OCR and template matching to locate interfaces and targets.'],['↗','Auto combat','Run skill cycles and recognize combat state automatically.']]
  },
  'ok-spa': {
    'zh-CN': [['⚔','辅助战斗','自动战斗、自动化解与自动闪避，按周期检测战斗状态，可分别开关。'],['✓','日常流程','自动登录、跳过剧情、收集线索；一键日常领取城市地产普通收益，先预览再执行。'],['☕','地产 · 咖啡 · 卡牌','城市地产与守卫配置、咖啡工坊日常/速刷/峰值模式、红藤卡牌自动对局，均支持开关与预览。'],['◫','桌面体验','PySide6 桌面界面、模板管理与分组、MCP 开发接口与自动更新；支持 16∶9 主推与 16∶10 兼容窗口。']],
    en: [['⚔','Assisted combat','Auto battle, auto resolve and auto dodge: each checks combat state on its own interval and can be toggled separately.'],['✓','Daily routine','Auto login, story skipping and clue collection. One-click dailies collect ordinary city estate income, with a preview before running.'],['☕','Estate · Coffee · Cards','City estate and guard configs, coffee workshop daily/fast/peak modes, and the Red Vine card game — each with toggles and previews.'],['◫','Desktop experience','PySide6 interface, template groups, MCP developer tools and auto updates. Built for 16∶9 windows with 16∶10 compatibility.']]
  },
  'ok-kibo': {
    'zh-CN': [['◎','只读地图','从小地图截图识别位置和朝向，查看周围点位。'],['↗','路线探索','确认风险后沿两张地图的航线前进，可按段续跑。'],['☆','特殊奇波','在本机记录异色与闪光奇波坐标，可在发现后停止。'],['◫','跑图总结','按地图查看执行分段、跳过的航点和扫描覆盖。']],
    'zh-TW': [['◎','唯讀地圖','從小地圖截圖辨識位置與朝向，查看附近的標記。'],['↗','路線探索','確認風險後沿兩張地圖的航線前進，可按段續跑。'],['☆','特殊奇波','在本機記錄異色與閃光奇波座標，可在發現後停止。'],['◫','跑圖摘要','依地圖查看各段結果、跳過的航點與掃描覆蓋範圍。']],
    en: [['◎','Read-only map','Check your position, heading and nearby points using minimap screenshots.'],['↗','Flight routes','Opt in to explore two regions and resume at a chosen segment.'],['☆','Rare Kibo','Save sighting coordinates locally and optionally stop on a new record.'],['◫','Run summary','Review segments, skipped waypoints and scan coverage by region.']]
  },
  'ok-ap': {
    'zh-CN': [['✓','一键日常','编排家园、委托与奖励领取任务，追踪日常执行状态。'],['⌂','家园任务','自动处理烹饪制作、牧场作物收获等家园流程。'],['♪','小游戏自动化','支持祖赞卡之梯自动放置与花瓣音游时序预测。'],['◎','交互辅助','支持自动跳过剧情、星结契约命中与宝箱开锁。']],
    en: [['✓','One-click dailies','Coordinate home tasks, commissions, and reward collection with task tracking.'],['⌂','Home tasks','Automate cooking, harvesting, and other home routines.'],['♪','Minigame automation','Automate Jenga placement and rhythm-game input timing.'],['◎','Interaction assistance','Skip dialogue and assist with Star Link targets and treasure unlocking.']]
  },
  'ok-manager': {
    'zh-CN': [['↓','一处管理','选好游戏就能安装、更新和启动，支持 GitHub 与 Mirror酱。'],['✓','排队清日常','多个游戏依次自动完成，今天已完成的自动跳过。'],['◫','不占用桌面','支持的项目在 Windows 子会话中运行，你可以继续用电脑。'],['◎','运行报告','带截图的报告标出画面卡住、日志停滞和报错的地方。']],
    en: [['↓','One place','Install, update, and start scripts from GitHub or MirrorChyan.'],['✓','Queued dailies','Run several games in turn and skip those already completed today.'],['◫','Desktop stays free','Run supported projects in a Windows child session while you work.'],['◎','Run reports','Screenshots mark frozen screens, stalled logs, and errors.']]
  }
};

function localeCopy(code) { return copy[code] || copy.en; }
function translateToTraditional(value) {
  if (typeof value === 'string') return simplifiedToTraditional(value);
  if (Array.isArray(value)) return value.map(translateToTraditional);
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, translateToTraditional(item)]));
  return value;
}
function translateMarkdownToTraditional(markdown) {
  const protectedSegments = [];
  const protectedMarkdown = markdown.replace(/```[\s\S]*?```|~~~[\s\S]*?~~~|`[^`\r\n]*`|\]\([^)]+\)|<[^>]+>/g, segment => {
    const marker = `__OK_TRANSLATION_SEGMENT_${protectedSegments.length}__`;
    protectedSegments.push(segment);
    return marker;
  });
  let translated = simplifiedToTraditional(protectedMarkdown);
  protectedSegments.forEach((segment, index) => { translated = translated.replace(`__OK_TRANSLATION_SEGMENT_${index}__`, segment); });
  return translated;
}
function addAutomaticTraditionalLocale(locales) {
  const simplified = locales.find(locale => locale.code.toLowerCase() === 'zh-cn');
  const traditional = locales.some(locale => locale.code.toLowerCase() === 'zh-tw');
  if (!simplified || traditional) return locales;
  return [...locales, { ...simplified, code: 'zh-TW', label: '繁體中文', generatedFrom: simplified.code, autoTranslated: true }];
}
function escapeHtml(value = '') { return String(value).replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c])); }
function encodeUrlPath(urlPath = '/') {
  return String(urlPath).split('/').map(segment => encodeURIComponent(segment)).join('/');
}
function absolutePageUrl(project, pagePath) {
  return `${projectOrigin(project)}${encodeUrlPath(pagePath)}`;
}
function uniqueTerms(values) {
  const seen = new Set();
  return values.flat(Infinity).map(value => String(value || '').trim()).filter(value => {
    const key = value.toLocaleLowerCase();
    if (!value || seen.has(key)) return false;
    seen.add(key); return true;
  });
}
function compactAlias(value = '') { return String(value).replace(/[^\p{L}\p{N}]+/gu, ''); }
function localeSearchTerms(locale, project) {
  if (project?.type === 'framework') {
    const shared = ['MCP', 'Model Context Protocol', 'Vibe Coding', 'Codex', 'Claude Code'];
    if (locale.code === 'zh-CN') return [...shared, '编程代理', 'AI 自动化开发', '游戏自动化', '计算机视觉', 'Windows 自动化'];
    if (locale.code === 'zh-TW') return [...shared, '程式設計代理', 'AI 自動化開發', '遊戲自動化', '圖像辨識', 'Windows 自動化'];
    return [...shared, 'coding agent', 'AI automation development', 'game automation', 'computer vision', 'Python automation'];
  }
  const openSource = project?.license?.openSource !== false;
  if (locale.code === 'zh-CN') return ['游戏自动化', '电脑视觉', '计算机视觉', openSource && '开源软件', 'Windows 自动化'];
  if (locale.code === 'zh-TW') return ['遊戲自動化', '電腦視覺', '圖像辨識', openSource && '開源軟體', 'Windows 自動化'];
  if (locale.code === 'ja') return ['ゲーム自動化', 'コンピュータービジョン', '画像認識', openSource && 'オープンソース', 'Windows 自動化'];
  return ['game automation', 'computer vision', openSource && 'open source', 'Python automation', 'Windows automation'];
}
function formatStars(value) {
  const count = Number(value || 0);
  if (count < 1000) return String(count);
  const [divisor, suffix] = count >= 999950 ? [1e6, 'm'] : [1e3, 'k'];
  return `${(Math.round(count / divisor * 10) / 10).toFixed(1).replace(/\.0$/, '')}${suffix}`;
}
function posix(value) { return value.split(path.sep).join('/'); }
function cleanSlug(value) { return value.toLowerCase().replace(/<[^>]+>/g, '').replace(/&[a-z]+;/g, '').replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '') || 'section'; }
function formatDate(iso, locale) { try { return new Intl.DateTimeFormat(locale, { year:'numeric', month:'short', day:'numeric' }).format(new Date(iso)); } catch { return iso?.slice(0,10) || '—'; } }
function localizedGithubDescription(item, githubDescription) {
  const description = githubDescription?.trim();
  // A description that only repeats the name shown in the card title says nothing new.
  if (!description || Object.values(item.gameName || {}).includes(description)) return { values: item.description || {}, source: 'fallback' };
  const values = { ...(item.description || {}) };
  if (/\p{Script=Han}/u.test(description)) values['zh-CN'] = description;
  else values.en = description;
  return { values, source: 'github' };
}
function isSixMonthsStale(iso) {
  if (!iso) return true;
  const cutoff = new Date(generatedAt);
  cutoff.setUTCMonth(cutoff.getUTCMonth() - 6);
  return new Date(iso) < cutoff;
}
function decodeHtmlText(value = '') {
  return value.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>');
}
async function fetchRawReadme(github, branches = ['main', 'master']) {
  for (const branch of [...new Set(branches.filter(Boolean))]) {
    for (const filename of ['README.md', 'readme.md']) {
      const response = await fetch(`https://raw.githubusercontent.com/${github}/${branch}/${filename}`).catch(() => null);
      if (response?.ok) return response.text();
    }
  }
  return '';
}
async function githubWebMetadata(item) {
  const response = await fetch(`https://github.com/${item.github}`, { headers: githubBaseHeaders });
  if (!response.ok) throw new Error(`GitHub web ${response.status}: ${item.github}`);
  const html = await response.text();
  const rawDescription = decodeHtmlText(html.match(/<meta\s+name="description"\s+content="([^"]*)"/i)?.[1] || '');
  const description = rawDescription
    .replace(/\s+-\s+GitHub\s+-[\s\S]*$/i, '')
    .replace(/\.\s+Contribute to\s+\S+\s+development by creating an account on GitHub\.\s*$/i, '')
    .replace(new RegExp(`\\s+-\\s+${item.github.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i'), '')
    .trim();
  let readme = '';
  let updatedAt = null;
  for (const branch of ['main', 'master']) {
    if (!readme) readme = await fetchRawReadme(item.github, [branch]);
    const atom = await fetch(`https://github.com/${item.github}/commits/${branch}.atom`, { headers: githubBaseHeaders }).catch(() => null);
    if (atom?.ok) {
      const feed = await atom.text();
      updatedAt = feed.match(/<updated>([^<]+)<\/updated>/i)?.[1] || null;
      if (updatedAt) break;
    }
  }
  const latest = await fetch(`https://github.com/${item.github}/releases/latest`, { headers: githubBaseHeaders }).catch(() => null);
  const release = latest?.url.match(/\/releases\/tag\/([^/?#]+)/i)?.[1];
  return { description, readme, release: release ? decodeURIComponent(release) : '—', updatedAt };
}
function localePrefix(project, locale) { return `${project.basePath}${locale.code === 'zh-CN' ? '' : `/${locale.code}`}`; }
function landingUrl(project, locale) { return `${localePrefix(project, locale) || ''}/` || '/'; }
function docRoot(project, locale) { return `${localePrefix(project, locale)}/docs`; }
function communityUrl(project, locale) { return `${localePrefix(project, locale)}/community/`; }
function projectOrigin(project) { return project.domain || config.site.url; }
function outputPathFromUrl(project, url) { return path.join(staticDir, project.outputFolder || '', url.replace(/^\//, ''), 'index.html'); }
function routeKey(project, url) {
  const trim = value => value.replace(/^\/+|\/+$/g, '');
  return path.posix.join(project.outputFolder || '', trim(url));
}
function relativeSiteUrl(fromProject, fromUrl, toProject, toUrl) {
  const relative = path.posix.relative(routeKey(fromProject, fromUrl), routeKey(toProject, toUrl));
  if (!relative) return './';
  return `${relative.startsWith('.') ? relative : `./${relative}`}/`;
}
function relativeAssetUrl(project, fromUrl, assetUrl) {
  const [assetPath, suffix = ''] = assetUrl.split(/(?=[?#])/);
  if (!assetPath.startsWith('/assets/')) return assetUrl;
  const relative = path.posix.relative(routeKey(project, fromUrl), assetPath.replace(/^\//, ''));
  return `${relative.startsWith('.') ? relative : `./${relative}`}${suffix}`;
}

async function runGit(args, cwd = root) {
  return (await exec('git', args, { cwd, maxBuffer: 10 * 1024 * 1024 })).stdout.trim();
}

async function syncProject(project) {
  const repoDir = path.join(cacheDir, project.id);
  try {
    await fs.access(path.join(repoDir, '.git'));
    await runGit(['fetch', '--depth', '1', 'origin'], repoDir);
    await runGit(['reset', '--hard', 'origin/HEAD'], repoDir);
  } catch {
    await fs.rm(repoDir, { recursive: true, force: true });
    await fs.mkdir(cacheDir, { recursive: true });
    await runGit(['clone', '--depth', '1', project.repository, repoDir]);
  }
  const [commit, updated] = await Promise.all([
    runGit(['rev-parse', 'HEAD'], repoDir),
    runGit(['show', '-s', '--format=%cI', 'HEAD'], repoDir)
  ]);
  return { repoDir, commit, updated };
}

const githubBaseHeaders = { Accept: 'application/vnd.github+json', 'User-Agent': 'ok-websites-generator' };

async function githubGet(endpoint) {
  const headers = { ...githubBaseHeaders };
  if (process.env.GITHUB_TOKEN) headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  let response = await fetch(`https://api.github.com${endpoint}`, { headers });
  if (response.status === 401 && headers.Authorization) response = await fetch(`https://api.github.com${endpoint}`, { headers: githubBaseHeaders });
  if (!response.ok) throw new Error(`GitHub API ${response.status}: ${endpoint}`);
  return response.json();
}

async function githubSponsorLinks(projects) {
  const links = new Map();
  if (!process.env.GITHUB_TOKEN) return links;
  const fields = projects.map(({ github }, index) => {
    const [owner, name] = github.split('/').map(value => JSON.stringify(value));
    return `project${index}: repository(owner: ${owner}, name: ${name}) { hasSponsorshipsEnabled fundingLinks { url } }`;
  });
  try {
    const response = await fetch('https://api.github.com/graphql', {
      method: 'POST',
      headers: { ...githubBaseHeaders, Authorization: `Bearer ${process.env.GITHUB_TOKEN}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ query: `query { ${fields.join(' ')} }` }),
      signal: AbortSignal.timeout(15000)
    });
    if (!response.ok) throw new Error(`GitHub API ${response.status}`);
    const { data, errors } = await response.json();
    if (errors?.length) console.warn(`GitHub sponsorship lookup: ${errors.map(error => error.message).join('; ')}`);
    projects.forEach(({ id }, index) => {
      const repo = data?.[`project${index}`];
      if (!repo?.hasSponsorshipsEnabled) return;
      const funding = repo.fundingLinks.find(({ url }) => URL.canParse(url) && /^https?:\/\//i.test(url));
      if (funding) links.set(id, funding.url);
    });
  } catch (error) {
    console.warn(`GitHub sponsorship lookup failed: ${error.message}`);
  }
  return links;
}

function extractReleaseMirrors(body = '') {
  return [...body.matchAll(/\[([^\]]*(?:Mirror|镜|網盤|网盘|Quark|Baidu)[^\]]*)\]\((https?:\/\/[^)]+)\)/gi)]
    .map(([, label, url]) => ({ label: label.replace(/下载渠道|下載渠道|下载|下載/g, '').trim(), url }))
    .filter(({ url }) => !/^https?:\/\/(?:www\.)?mirrorchyan\.com\/(?:[\w-]+\/)?get-start(?:[/?#]|$)/i.test(url))
    .filter((item, index, all) => all.findIndex(other => other.url === item.url) === index);
}

// ok-ww puts its download warning before the first release heading.
function extractReleaseWarning(body = '') {
  const intro = body.split(/^\s*#{1,6}\s/m)[0];
  return intro.split(/\r?\n/)
    .map(line => line.replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/<[^>]+>/g, '').replace(/[*_`>]/g, '').trim())
    .filter(line => /风险|封号|封禁|警告|后果|risk|\bban\b|warning/i.test(line))
    .join('\n');
}

function extractCommunity(markdown = '') {
  const links = [];
  const add = item => {
    const identity = item.value || item.url || item.label;
    const existing = links.find(link => link.type === item.type && (link.value || link.url || link.label) === identity);
    if (!existing) links.push(item);
  };
  for (const [, label, url] of markdown.matchAll(/\[([^\]]+)\]\((https?:\/\/[^)]+)\)/g)) {
    const developer = /开发者\s*(?:QQ\s*)?群|開發者\s*(?:QQ\s*)?群|developer\s*(?:qq\s*)?group/i.test(label);
    if (/discord(?:\.gg|\.com\/invite)/i.test(url)) add({ type: 'discord', label: 'Discord', url });
    else if (/pd\.qq\.com/i.test(url)) add({ type: 'qq-channel', label: /频道|頻道/i.test(label) ? label : 'QQ Channel', url });
    else if (/qm\.qq\.com/i.test(url)) add({ type: 'qq', label: label || 'QQ', value: label.match(/\d{6,12}/)?.[0], url, groupKind: developer ? 'developer' : 'user' });
  }
  for (const line of markdown.split(/\r?\n/)) {
    if (!/(?:QQ|用户群|用戶群|交流群|開發者群|开发者群)/i.test(line)) continue;
    const developer = /开发者\s*(?:QQ\s*)?群|開發者\s*(?:QQ\s*)?群|developer\s*(?:qq\s*)?group/i.test(line);
    for (const match of line.matchAll(/(?<!\d)(\d{6,12})(?!\d)/g)) {
      add({ type: 'qq', label: `${developer ? '开发者群' : 'QQ'} ${match[1]}`, value: match[1], groupKind: developer ? 'developer' : 'user' });
    }
  }
  return links;
}

function mirrorHost({ url }) {
  try { return new URL(url).hostname; } catch { return ''; }
}

function withMirrorChyanSource(url) {
  if (!/^https?:\/\/(?:[\w-]+\.)*mirrorchyan\.com(?:[/?#]|$)/i.test(url)) return url;
  const parsed = new URL(url);
  parsed.searchParams.set('source', 'okscriptcom');
  return parsed.href;
}

function tagMirrorChyanLinks(html) {
  return html.replace(/(<a\b[^>]*?\shref\s*=\s*)(["'])(https?:\/\/(?:[\w-]+\.)*mirrorchyan\.com(?:[/?#][^"']*)?)\2/gi,
    (_, prefix, quote, url) => `${prefix}${quote}${escapeHtml(withMirrorChyanSource(url.replaceAll('&amp;', '&')))}${quote}`);
}

function withoutMirrorHosts(mirrors, hosts) {
  return mirrors.filter(mirror => {
    const host = mirrorHost(mirror);
    return !hosts.some(item => host === item || host.endsWith(`.${item}`));
  });
}

function projectMirrors(project, releaseMirrors = []) {
  const netdisk = project.netdiskMirrors || [];
  // Curated netdisk shares override links from the same providers in release notes and fallbacks.
  const netdiskHosts = netdisk.map(mirrorHost);
  const normalize = mirrors => withoutMirrorHosts(mirrors, netdiskHosts)
    .map(link => ({ ...link, url: withMirrorChyanSource(link.url) }));
  const upstream = normalize(releaseMirrors).filter((link, index, all) => all.findIndex(mirror => mirror.url === link.url) === index);
  const fallback = normalize(project.fallbackMetadata?.mirrors || [])
    .filter(link => !upstream.some(mirror => mirror.label === link.label || mirror.url === link.url));
  const hidden = (project.hideMirrors || []).map(host => host.toLowerCase());
  return withoutMirrorHosts([...upstream, ...fallback, ...netdisk], hidden);
}

async function githubMetadata(project, fallback) {
  const configured = project.fallbackMetadata || {};
  try {
    const [repo, release, pypi] = await Promise.all([
      githubGet(`/repos/${project.github}`),
      githubGet(`/repos/${project.github}/releases/latest`).catch(() => null),
      project.pypi ? fetch(`https://pypi.org/pypi/${encodeURIComponent(project.pypi)}/json`).then(response => response.ok ? response.json() : null).catch(() => null) : null
    ]);
    return {
      stars: repo.stargazers_count, forks: repo.forks_count, description: repo.description,
      release: release?.tag_name || pypi?.info?.version || configured.release || '—', releaseUrl: release?.html_url || configured.releaseUrl || `https://github.com/${project.github}/releases`,
      // GitHub tags are display/release labels and can differ from the version
      // accepted by pip (for example, a leading "v").
      pypiVersion: pypi?.info?.version || configured.release || null,
      releaseAssets: release ? release.assets.map(asset => ({ name: asset.name, browser_download_url: asset.browser_download_url, size: asset.size })) : (configured.releaseAssets || []),
      mirrors: projectMirrors(project, extractReleaseMirrors(release?.body ?? '')),
      releaseWarning: release ? extractReleaseWarning(release.body ?? '') : (configured.releaseWarning || ''),
      updated: repo.pushed_at || fallback.updated
    };
  } catch (error) {
    console.warn(`Metadata fallback for ${project.id}: ${error.message}`);
    return {
      stars: configured.stars || 0, forks: configured.forks || 0, description: configured.description || '',
      release: configured.release || '—', pypiVersion: configured.release || null, releaseUrl: configured.releaseUrl || `https://github.com/${project.github}/releases`,
      releaseAssets: configured.releaseAssets || [], mirrors: projectMirrors(project), releaseWarning: configured.releaseWarning || '', updated: fallback.updated
    };
  }
}

function flattenMkDocsNav(nav, trail = []) {
  const pages = [];
  for (const item of Array.isArray(nav) ? nav : []) {
    if (typeof item === 'string') {
      pages.push({ title: path.basename(item, path.extname(item)), source: item, trail });
      continue;
    }
    if (!item || typeof item !== 'object') continue;
    for (const [title, value] of Object.entries(item)) {
      if (typeof value === 'string') pages.push({ title, source: value, trail });
      else pages.push(...flattenMkDocsNav(value, [...trail, title]));
    }
  }
  return pages;
}

async function loadMkDocs(project) {
  const configFile = path.resolve(project.state.repoDir, project.mkdocs || 'mkdocs.yml');
  let parsed;
  try {
    parsed = YAML.parse(await fs.readFile(configFile, 'utf8')) || {};
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    const nav = project.locales.map(locale => ({
      title: locale.label,
      source: posix(path.relative(project.state.repoDir, path.resolve(project.state.repoDir, locale.source, locale.index))),
      trail: [],
      file: path.resolve(project.state.repoDir, locale.source, locale.index)
    }));
    for (const page of nav) await fs.access(page.file);
    return { configFile: null, docsDir: project.state.repoDir, nav, siteName: project.name, description: '' };
  }
  const docsDir = path.resolve(project.state.repoDir, parsed.docs_dir || 'docs');
  const nav = flattenMkDocsNav(parsed.nav).filter(page => /\.md$/i.test(page.source)).map(page => ({
    ...page,
    file: path.resolve(docsDir, page.source)
  }));
  if (!nav.length) throw new Error(`${project.id}: mkdocs.yml must define at least one Markdown page in nav`);
  for (const page of nav) {
    if (!page.file.startsWith(docsDir + path.sep) && page.file !== docsDir) throw new Error(`${project.id}: MkDocs nav entry escapes docs_dir: ${page.source}`);
    await fs.access(page.file);
  }
  return { configFile, docsDir, nav, siteName: parsed.site_name || project.name, description: parsed.site_description || '' };
}

function discoverLocales(project, mkdocs) {
  const locales = project.locales.map(locale => ({ ...locale }));
  for (const page of mkdocs.nav) {
    if (!/^(?:index|readme)\.md$/i.test(path.basename(page.file))) continue;
    const relativeDir = posix(path.relative(mkdocs.docsDir, path.dirname(page.file)));
    if (!relativeDir || relativeDir === '.' || relativeDir.includes('/')) continue;
    if (!/^[a-z]{2,3}(?:-[a-z0-9]{2,8})*$/i.test(relativeDir)) continue;
    const source = posix(path.relative(project.state.repoDir, path.dirname(page.file)));
    if (locales.some(locale => path.resolve(project.state.repoDir, locale.source) === path.dirname(page.file))) continue;
    locales.push({ code: relativeDir, label: page.trail.at(-1) || page.title || relativeDir, source, index: path.basename(page.file) });
  }
  return locales;
}

function owningLocale(project, absoluteFile) {
  const exact = project.locales.find(locale => absoluteFile === path.resolve(project.state.repoDir, locale.source, locale.index));
  if (exact) return exact;
  return [...project.locales].sort((a, b) => b.source.length - a.source.length).find(locale => {
    const sourceRoot = path.resolve(project.state.repoDir, locale.source);
    return absoluteFile === sourceRoot || absoluteFile.startsWith(sourceRoot + path.sep);
  });
}

async function copySourceAsset(project, sourceFile) {
  const cacheKey = `${project.id}:${sourceFile}`;
  if (sourceAssetCache.has(cacheKey)) return sourceAssetCache.get(cacheKey);
  const task = (async () => {
    try {
      const rel = path.relative(project.state.repoDir, sourceFile);
      if (rel.startsWith('..')) return null;
      if (/\.(?:png|jpe?g)$/i.test(sourceFile)) {
        const original = await fs.readFile(sourceFile);
        try {
          const image = sharp(original);
          const meta = await image.metadata();
          const pipeline = meta.width && meta.width > 1600
            ? image.resize({ width: 1600, withoutEnlargement: true })
            : image;
          const webp = await pipeline.webp({ quality: 82, alphaQuality: 85, effort: 5 }).toBuffer();
          if (webp.length < original.length) {
            const webpRel = rel.replace(/\.(?:png|jpe?g)$/i, '.webp');
            const destination = path.join(staticDir, 'assets', 'sources', project.id, webpRel);
            await fs.mkdir(path.dirname(destination), { recursive: true });
            await fs.writeFile(destination, webp);
            return `/assets/sources/${project.id}/${posix(webpRel)}`;
          }
        } catch {}
      }
      const destination = path.join(staticDir, 'assets', 'sources', project.id, rel);
      await fs.mkdir(path.dirname(destination), { recursive: true });
      await fs.copyFile(sourceFile, destination);
      return `/assets/sources/${project.id}/${posix(rel)}`;
    } catch { return null; }
  })();
  sourceAssetCache.set(cacheKey, task);
  return task;
}

async function collectProjectMarkdown(project) {
  const files = new Set(project.state.mkdocs.nav.map(page => page.file));
  for (const name of ['README.md', 'README_en.md', 'README_zh_TW.md', 'README_ja.md']) {
    const file = path.join(project.state.repoDir, name);
    try { await fs.access(file); files.add(file); } catch {}
  }
  const contents = [];
  for (const file of files) {
    try { contents.push(await fs.readFile(file, 'utf8')); } catch {}
  }
  return contents.join('\n');
}

async function writeProjectIcon(bytes, name) {
  const safeName = name.toLowerCase();
  const destination = path.join(staticDir, 'assets', 'project-icons', `${safeName}.webp`);
  const optimized = await sharp(bytes)
    .resize({ width: 96, height: 96, fit: 'inside', withoutEnlargement: true })
    .webp({ quality: 75, alphaQuality: 80, effort: 6 })
    .toBuffer();
  await fs.mkdir(path.dirname(destination), { recursive: true });
  await fs.writeFile(destination, optimized);
  return `/assets/project-icons/${safeName}.webp`;
}

async function saveRemoteImage(url, name) {
  if (!url) return null;
  try {
    const response = await fetch(url, { headers: { 'User-Agent': 'ok-websites-generator' } });
    if (!response.ok || !/^image\//i.test(response.headers.get('content-type') || '')) return null;
    const bytes = Buffer.from(await response.arrayBuffer());
    if (!bytes.length || bytes.length > 5 * 1024 * 1024) return null;
    return await writeProjectIcon(bytes, name);
  } catch { return null; }
}

async function saveLocalProjectIcon(project) {
  try {
    const sourcePath = path.join(project.state.repoDir, project.icon);
    if (/\.svg$/i.test(sourcePath)) {
      const safeName = project.id.toLowerCase();
      const svg = minifySvg(await fs.readFile(sourcePath, 'utf8'));
      const destination = path.join(staticDir, 'assets', 'project-icons', `${safeName}.svg`);
      await fs.mkdir(path.dirname(destination), { recursive: true });
      await fs.writeFile(destination, svg);
      return `/assets/project-icons/${safeName}.svg`;
    }
    const bytes = await fs.readFile(sourcePath);
    return await writeProjectIcon(bytes, project.id);
  } catch { return null; }
}

async function enrichRelatedProjects(items) {
  const enriched = await Promise.all(items.map(async item => {
    try {
      const repo = await githubGet(`/repos/${item.github}`);
      const [readme, release] = await Promise.all([
        fetchRawReadme(item.github, [repo.default_branch, 'main', 'master']),
        githubGet(`/repos/${item.github}/releases/latest`).catch(() => null)
      ]);
      const tags = release ? [] : await githubGet(`/repos/${item.github}/tags?per_page=1`).catch(() => []);
      const hasLocalIcon = config.projects.some(project => project.github === item.github && (project.icon || project.siteIcon));
      const candidates = ['icons/icon.png', 'icon.png', 'assets/icon.png', 'assets/logo.png', 'logo.png'];
      let iconUrl = null;
      if (!hasLocalIcon) {
        for (const candidate of candidates) {
          iconUrl = await saveRemoteImage(`https://raw.githubusercontent.com/${item.github}/${repo.default_branch}/${candidate}`, item.name);
          if (iconUrl) break;
        }
        if (!iconUrl) iconUrl = await saveRemoteImage(repo.owner?.avatar_url, item.name);
      }
      const discoveredCommunity = extractCommunity(readme);
      const configuredCommunity = item.communityLinks || [];
      const communityLinks = [...configuredCommunity, ...discoveredCommunity].filter((link, index, all) => all.findIndex(other => other.type === link.type && (other.url || other.label) === (link.url || link.label)) === index);
      const descriptions = localizedGithubDescription(item, repo.description);
      const updatedAt = repo.pushed_at || repo.updated_at;
      return {
        ...item,
        defaultBranch: repo.default_branch,
        description: descriptions.values,
        descriptionSource: descriptions.source,
        stars: repo.stargazers_count || 0,
        status: repo.archived ? 'archived' : item.status,
        release: release?.tag_name || tags?.[0]?.name || '—',
        updatedAt,
        stale: isSixMonthsStale(updatedAt),
        iconUrl,
        communityLinks
      };
    } catch (error) {
      console.warn(`Related project metadata fallback for ${item.name}: ${error.message}`);
      let webMetadata = null;
      try { webMetadata = await githubWebMetadata(item); } catch (webError) { console.warn(`GitHub web metadata fallback for ${item.name}: ${webError.message}`); }
      const hasLocalIcon = config.projects.some(project => project.github === item.github && (project.icon || project.siteIcon));
      let iconUrl = null;
      if (!hasLocalIcon) {
        for (const branch of ['master', 'main']) {
          for (const candidate of ['icons/icon.png', 'icon.png', 'assets/icon.png', 'assets/logo.png', 'logo.png']) {
            iconUrl = await saveRemoteImage(`https://raw.githubusercontent.com/${item.github}/${branch}/${candidate}`, item.name);
            if (iconUrl) break;
          }
          if (iconUrl) break;
        }
        if (!iconUrl) iconUrl = await saveRemoteImage(`https://github.com/${item.github.split('/')[0]}.png`, item.name);
      }
      const descriptions = localizedGithubDescription(item, webMetadata?.description);
      const updatedAt = webMetadata?.updatedAt || item.updatedAt || null;
      const readmeCommunity = extractCommunity(webMetadata?.readme || '');
      const configuredCommunity = item.communityLinks || [];
      const communityLinks = [...configuredCommunity, ...readmeCommunity].filter((link, index, all) => all.findIndex(other => other.type === link.type && (other.url || other.value || other.label) === (link.url || link.value || link.label)) === index);
      return {
        ...item,
        description: descriptions.values,
        descriptionSource: descriptions.source,
        stars: item.stars || 0,
        release: webMetadata?.release || item.release || '—',
        updatedAt,
        stale: isSixMonthsStale(updatedAt),
        iconUrl,
        communityLinks
      };
    }
  }));
  return enriched.sort((a, b) => {
    const aLast = a.status === 'archived' || a.stale;
    const bLast = b.status === 'archived' || b.stale;
    // Negative bottomOrder values pin projects above the default order; positive values pin them below it.
    return (a.bottomOrder || 0) - (b.bottomOrder || 0) || Number(aLast) - Number(bLast) || b.stars - a.stars || a.name.localeCompare(b.name);
  });
}

function localDocUrl(project, locale, absoluteMd) {
  const sourceRoot = path.resolve(project.state.repoDir, locale.source);
  const localeIndex = path.resolve(sourceRoot, locale.index);
  if (path.resolve(absoluteMd) === localeIndex) return `${docRoot(project, locale)}/`;
  const insideLocale = absoluteMd.startsWith(sourceRoot + path.sep);
  let rel = posix(path.relative(insideLocale ? sourceRoot : project.state.mkdocs.docsDir, absoluteMd));
  rel = rel.replace(/(?:^|\/)README\.md$/i, '').replace(/\.md$/i, '');
  return `${docRoot(project, locale)}/${rel ? `${rel}/` : ''}`.replace(/\/+/g, '/');
}

function renderAdmonitions(markdown, locale) {
  const labels = {
    'zh-CN': { tip: '提示', warning: '注意', note: '说明', info: '说明', danger: '警告', success: '完成', example: '示例' },
    'zh-TW': { tip: '提示', warning: '注意', note: '說明', info: '說明', danger: '警告', success: '完成', example: '範例' },
    en: { tip: 'Tip', warning: 'Note', note: 'Note', info: 'Info', danger: 'Warning', success: 'Done', example: 'Example' }
  };
  const copy = labels[locale.code] || labels.en;
  const lines = markdown.split(/\r?\n/);
  const output = [];
  for (let index = 0; index < lines.length; index++) {
    const match = lines[index].match(/^ {0,3}!!!\s+([a-z][\w-]*)(?:\s+"([^"]*)")?\s*$/i);
    if (!match) { output.push(lines[index]); continue; }
    const kind = match[1].toLowerCase();
    const knownTypes = ['tip', 'warning', 'note', 'info', 'danger', 'success', 'example'];
    const type = knownTypes.includes(kind) ? kind : 'note';
    const title = match[2] || copy[type] || kind;
    const body = [];
    let next = index + 1;
    while (next < lines.length) {
      const line = lines[next];
      if (/^(?: {4}|\t)/.test(line)) { body.push(line.replace(/^(?: {4}|\t)/, '')); next++; }
      else if (!line.trim()) { body.push(''); next++; }
      else break;
    }
    while (body.length && !body.at(-1).trim()) body.pop();
    if (body.length) {
      const inner = marked.parse(body.join('\n'), { gfm: true, breaks: false });
      output.push('', `<div class="callout callout-${type}" role="note"><div class="callout-title"><span class="callout-icon" aria-hidden="true"></span><span>${escapeHtml(title)}</span></div><div class="callout-body">${inner.trim()}</div></div>`, '');
    } else {
      output.push(lines[index]);
    }
    index = next - 1;
  }
  return output.join('\n');
}

async function markdownToHtml(markdown, context) {
  // Preserve explicit MkDocs heading IDs without exposing the source annotation.
  const explicitHeadingIds = new Map();
  let headingToken = 0;
  markdown = markdown.replace(/^(#{1,6})[ \t]+(.+?)[ \t]+\{#([A-Za-z][\w:.-]*)\}(?:[ \t]+#+)?[ \t]*$/gm, (_, marks, text, id) => {
    const token = `okheading${headingToken++}id`;
    explicitHeadingIds.set(token, id);
    return `${marks} ${text} ${token}`;
  });
  markdown = renderAdmonitions(markdown, context.locale);
  let html = await marked.parse(markdown, { gfm: true, breaks: false });
  const ids = new Map();
  const headings = [];
  html = html.replace(/<h([1-4])>([\s\S]*?)<\/h\1>/g, (_, depth, content) => {
    let plain = content.replace(/<[^>]+>/g, '').replace(/&amp;/g, '&');
    const customToken = [...explicitHeadingIds.keys()].find(token => plain.includes(token));
    if (customToken) {
      content = content.replace(customToken, '').trim();
      plain = plain.replace(customToken, '').trim();
    }
    const base = customToken ? explicitHeadingIds.get(customToken) : cleanSlug(plain);
    const count = ids.get(base) || 0; ids.set(base, count + 1);
    const id = count ? `${base}-${count + 1}` : base;
    if (+depth >= 2 && +depth <= 3) headings.push({ depth: +depth, text: plain, id });
    return `<h${depth} id="${id}">${content}</h${depth}>`;
  });
  html = html.replace(/<table>/g, '<div class="table-scroll" tabindex="0"><table>').replace(/<\/table>/g, '</table></div>');

  const assetPromises = [];
  html = html.replace(/href="([^"]+)"/g, (match, href) => {
    if (/^(?:https?:|mailto:|tel:|#)/i.test(href)) return match;
    const clean = decodeURIComponent(href.split('#')[0]);
    const hash = href.includes('#') ? `#${href.split('#').slice(1).join('#')}` : '';
    if (/\.md$/i.test(clean) || /README\.md$/i.test(clean)) {
      const target = path.resolve(path.dirname(context.sourceFile), clean);
      // Only MkDocs nav pages have local routes; other Markdown stays on GitHub.
      const sourceUrl = unpublishedMarkdownUrl(context.project, target, hash);
      if (sourceUrl) return `href="${sourceUrl}"`;
      const matchingLocale = context.project.locales.find(loc => path.resolve(target) === path.resolve(context.project.state.repoDir, loc.source, loc.index));
      if (matchingLocale) {
        const linkedLocale = context.locale.generatedFrom === matchingLocale.code ? context.locale : matchingLocale;
        return `href="${relativeSiteUrl(context.project, context.currentUrl, context.project, `${docRoot(context.project, linkedLocale)}/`)}"`;
      }
      if (target === path.join(context.project.state.mkdocs.docsDir, 'index.md')) return `href="${relativeSiteUrl(context.project, context.currentUrl, context.project, landingUrl(context.project, context.locale))}"`;
      const targetLocale = owningLocale(context.project, target);
      const linkedLocale = context.locale.generatedFrom === targetLocale?.code ? context.locale : (targetLocale || context.locale);
      return `href="${relativeSiteUrl(context.project, context.currentUrl, context.project, localDocUrl(context.project, linkedLocale, target))}${hash}"`;
    }
    const target = path.resolve(path.dirname(context.sourceFile), clean);
    const repoRelative = path.relative(context.project.state.repoDir, target);
    const docsRelative = path.relative(context.project.state.mkdocs.docsDir, target);
    const insideRepo = repoRelative === '' || (!repoRelative.startsWith(`..${path.sep}`) && repoRelative !== '..' && !path.isAbsolute(repoRelative));
    const insideDocs = docsRelative === '' || (!docsRelative.startsWith(`..${path.sep}`) && docsRelative !== '..' && !path.isAbsolute(docsRelative));
    // Without mkdocs.yml the "docs dir" is the whole repository, so repository files stay on GitHub too.
    const noDocsDir = !context.project.state.mkdocs.configFile;
    if (insideRepo && (!insideDocs || noDocsDir)) {
      const githubPath = repoRelative.split(path.sep).map(encodeURIComponent).join('/');
      const kind = path.extname(target) ? 'blob' : 'tree';
      return `href="https://github.com/${context.project.github}/${kind}/${context.project.state.commit}/${githubPath}${hash}"`;
    }
    // Images linked to their full-size file (e.g. [![alt](a.png)](a.png)) are published as assets.
    if (insideDocs && /\.(?:png|jpe?g|gif|webp|svg|avif)$/i.test(target)) {
      const marker = `__ASSET_${assetPromises.length}__`;
      assetPromises.push(copySourceAsset(context.project, target));
      return `href="${marker}"`;
    }
    return match;
  });

  html = html.replace(/src="([^"]+)"/g, (match, src) => {
    if (/^(?:https?:|data:)/i.test(src)) return match;
    const marker = `__ASSET_${assetPromises.length}__`;
    let source = path.resolve(path.dirname(context.sourceFile), decodeURIComponent(src));
    if (path.basename(source).toLowerCase() === 'icon.png' && context.project.icon) source = path.join(context.project.state.repoDir, context.project.icon);
    assetPromises.push(copySourceAsset(context.project, source));
    return `src="${marker}"`;
  });
  const assets = await Promise.all(assetPromises);
  assets.forEach((url, index) => { html = html.replace(`__ASSET_${index}__`, url ? relativeAssetUrl(context.project, context.currentUrl, url) : ''); });
  html = html.replace(/<img\b(?![^>]*\bloading=)/gi, '<img loading="lazy" decoding="async"');
  return { html, headings };
}

function projectIcon(project, viewingProject, currentUrl, className = 'dropdown-option-icon', { lazy = false } = {}) {
  const related = config.relatedProjects.find(item => item.github === project.github);
  const iconUrl = project.state?.iconUrl || related?.iconUrl;
  if (!iconUrl) return `<span class="${className} brand-mark" aria-hidden="true"></span>`;
  const icon = relativeAssetUrl(viewingProject, currentUrl, iconUrl);
  // First-image link readers see the JPEG. Browsers select the small navigation
  // icon from srcset, so a normal visit doesn't fetch a separate share image.
  const source = className === 'dropdown-current-icon'
    ? `src="${project.state.shareIcon}" srcset="${icon} 1x"`
    : `src="${icon}"`;
  return `<span class="${className}"><img ${source} alt="" width="27" height="27"${lazy ? ' loading="lazy"' : ''} decoding="async"></span>`;
}

function projectSwitcher(project, locale, currentUrl) {
  if (config.projects.length === 1) {
    const href = relativeSiteUrl(project, currentUrl, project, landingUrl(project, locale));
    return `<div class="project-switcher"><a class="dropdown-trigger project-trigger" href="${href}">${projectIcon(project, project, currentUrl, 'dropdown-current-icon')}<span>${escapeHtml(project.name)}</span></a></div>`;
  }
  const options = config.projects.map(item => {
    const targetLocale = item.locales.find(candidate => candidate.code === locale.code) || item.locales.find(candidate => candidate.code === 'en') || item.locales[0];
    const href = relativeSiteUrl(project, currentUrl, item, landingUrl(item, targetLocale));
    return `<a class="dropdown-option" role="menuitem" href="${href}"${item.id === project.id ? ' aria-current="page"' : ''}>${projectIcon(item, project, currentUrl, 'dropdown-option-icon', { lazy: true })}<span>${escapeHtml(item.name)}</span></a>`;
  }).join('');
  return `<div class="custom-dropdown project-switcher" data-dropdown>
    <button class="dropdown-trigger project-trigger" type="button" data-dropdown-trigger aria-haspopup="menu" aria-expanded="false">${projectIcon(project, project, currentUrl, 'dropdown-current-icon')}<span>${escapeHtml(project.name)}</span><span class="dropdown-arrow" aria-hidden="true">⌄</span></button>
    <div class="dropdown-menu project-menu" data-dropdown-menu role="menu" hidden>${options}</div>
  </div>`;
}

function languageSwitcher(project, currentLocale, destination = 'landing', currentUrl = landingUrl(project, currentLocale)) {
  const options = project.locales.map(locale => {
    const targetUrl = destination === 'docs' ? `${docRoot(project, locale)}/` : destination === 'community' ? communityUrl(project, locale) : landingUrl(project, locale);
    const href = relativeSiteUrl(project, currentUrl, project, targetUrl);
    return `<a class="dropdown-option language-option" role="menuitem" href="${href}" data-language-code="${escapeHtml(locale.code)}"${locale.code === currentLocale.code ? ' aria-current="page"' : ''}><span class="language-code">${escapeHtml(locale.code)}</span><span>${escapeHtml(locale.label)}</span></a>`;
  }).join('');
  return `<div class="custom-dropdown language-dropdown" data-dropdown>
    <button class="dropdown-trigger language-trigger" type="button" data-dropdown-trigger aria-haspopup="menu" aria-expanded="false" aria-label="Language"><span class="language-symbol" aria-hidden="true">文</span><span>${escapeHtml(currentLocale.label)}</span><span class="dropdown-arrow" aria-hidden="true">⌄</span></button>
    <div class="dropdown-menu language-menu" data-dropdown-menu role="menu" hidden>${options}</div>
  </div>`;
}

function githubIcon(project, currentUrl) {
  return `<img class="inline-icon" src="${relativeAssetUrl(project, currentUrl, '/assets/github-mark.svg')}" alt="" aria-hidden="true">`;
}

function releaseDownloads(meta) {
  // Installer names may carry the release version, e.g. ok-ww-win32-China-setup-3.7.19.exe.
  // Some releases ship 7z packages instead, e.g. ok-ww-win32-China-3.8.0.7z; prefer the setup .exe.
  const find = (...patterns) => patterns.map(pattern => meta.releaseAssets?.find(asset => pattern.test(asset.name))?.browser_download_url).find(Boolean);
  const china = find(/China-setup(?:-v?[\d.]+)?\.exe$/i, /China(?:-v?[\d.]+)?\.7z$/i);
  const global = find(/Global-setup(?:-v?[\d.]+)?\.exe$/i, /Global(?:-v?[\d.]+)?\.7z$/i);
  // Single-build releases (ok-manager) also list portable and updater packages; prefer the installer.
  const installer = find(/^ok-sp-win32-Standard-setup-v?[\d.]+-http-update\.exe$/i, /-setup(?:-v?[\d.]+)?\.exe$/i, /\.exe$/i, /\.7z$/i);
  const fallback = installer || meta.releaseUrl;
  return { china: china || global || fallback, global: global || china || fallback, hasChina: Boolean(china), hasGlobal: Boolean(global), single: Boolean(installer && !china && !global) };
}

function communityLinks(links = [], label = '', compact = false, localeCode = 'en', project, currentUrl, ownerId = project?.id) {
  const chinese = localeCode.startsWith('zh');
  const visibleLinks = links.filter(link => {
    const developer = link.groupKind === 'developer' || /开发者\s*(?:QQ\s*)?群|開發者\s*(?:QQ\s*)?群|developer\s*(?:qq\s*)?group/i.test(link.label || '');
    if (developer) return chinese && ownerId === 'ok-script';
    return chinese || link.type === 'discord';
  });
  if (!visibleLinks.length) return '';
  const items = visibleLinks.slice(0, compact ? 3 : 6).map(link => {
    const className = `community-chip ${link.type}`;
    const iconName = link.type === 'discord' ? 'discord.svg' : 'qq.svg';
    const icon = `<img class="community-icon" src="${relativeAssetUrl(project, currentUrl, `/assets/${iconName}`)}" alt="" aria-hidden="true">`;
    if (link.type === 'qq') {
      const number = link.value || (link.label || '').match(/\d{6,12}/)?.[0];
      const developer = link.groupKind === 'developer' || /开发者\s*(?:QQ\s*)?群|開發者\s*(?:QQ\s*)?群|developer\s*(?:qq\s*)?group/i.test(link.label || '');
      if (number) return `<button class="${className}" type="button" data-copy="${number}" aria-label="复制 QQ 群 ${number}" title="点击复制群号">${icon}<span>${developer ? '开发者群' : '群'}${number}</span></button>`;
    }
    const content = `${icon}<span>${escapeHtml(link.label)}</span>`;
    return link.url ? `<a class="${className}" href="${escapeHtml(link.url)}">${content}</a>` : `<span class="${className}">${content}</span>`;
  }).join('');
  return `<div class="community-row${compact ? ' compact' : ''}">${label ? `<span class="community-label"><span class="community-heading-icon" aria-hidden="true">◎</span>${escapeHtml(label)}</span>` : ''}${items}</div>`;
}

async function faqFromMarkdown(project, locale) {
  let sourceFile = path.resolve(project.state.repoDir, locale.source, locale.index);
  let markdown;
  try { markdown = await fs.readFile(sourceFile, 'utf8'); } catch { return null; }
  if (locale.autoTranslated) markdown = translateMarkdownToTraditional(markdown);
  let lines = markdown.split(/\r?\n/);
  const headingPattern = /^(#{2,4})\s+(.+)$/;
  const faqPattern = /(?:\bFAQ\b|Frequently Asked|Troubleshooting|常见问题|常見問題|疑难解答|疑難排解|トラブルシューティング)/i;
  let start = lines.findIndex(line => {
    const match = line.match(headingPattern);
    return match && faqPattern.test(match[2]);
  });
  if (start < 0) {
    const localeRoot = path.resolve(project.state.repoDir, locale.source);
    const faqPage = project.state.mkdocs.nav.find(page => page.file.startsWith(localeRoot + path.sep) && faqPattern.test(`${page.title} ${page.source}`));
    if (!faqPage) return null;
    sourceFile = faqPage.file;
    try { markdown = await fs.readFile(sourceFile, 'utf8'); } catch { return null; }
    if (locale.autoTranslated) markdown = translateMarkdownToTraditional(markdown);
    lines = markdown.split(/\r?\n/);
    const firstHeading = lines.findIndex(line => /^#\s+/.test(line));
    if (firstHeading >= 0) lines.splice(firstHeading, 1);
    const body = lines.join('\n').trim();
    if (!body) return null;
    const rendered = await markdownToHtml(body, { project, locale, sourceFile, currentUrl: landingUrl(project, locale) });
    return { title: locale.autoTranslated ? simplifiedToTraditional(faqPage.title) : faqPage.title, html: rendered.html };
  }
  const heading = lines[start].match(headingPattern);
  const depth = heading[1].length;
  let end = lines.length;
  for (let index = start + 1; index < lines.length; index += 1) {
    const match = lines[index].match(headingPattern);
    if (match && match[1].length <= depth) { end = index; break; }
  }
  const body = lines.slice(start + 1, end).join('\n').trim();
  if (!body) return null;
  const rendered = await markdownToHtml(body, { project, locale, sourceFile, currentUrl: landingUrl(project, locale) });
  return { title: heading[2].replace(/^[^\p{L}\p{N}]+/u, '').trim(), html: rendered.html };
}

function marketingContent(project, locale) {
  const t = localeCopy(locale.code);
  const isFramework = project.type === 'framework';
  const key = project.id === 'ok-spa' ? 'sp' : project.id === 'ok-sp' ? 'sp' :
    project.id === 'ok-kibo' ? 'kibo' : project.id === 'ok-ap' ? 'ap' : project.id === 'ok-onmyoji' ? 'onmyoji' : project.id === 'ok-nte' ? 'nte' : project.id === 'ok-star-resonance' ? 'star' : project.id === 'ok-kes' ? 'kes' : project.id === 'ok-end-field' ? 'end' : project.id === 'ok-gf2' ? 'gf2' : project.id === 'ok-duet-night-abyss' ? 'dna' : project.id === 'ok-bd2' ? 'bd2' : project.id === 'ok-manager' ? 'manager' : isFramework ? 'framework' : 'app';
  const localized = name => t[name] || (locale.autoTranslated ? simplifiedToTraditional(copy['zh-CN'][name]) : copy.en[name]);
  const [titleA, titleB] = localized(`${key}Title`).split('\n');
  return { key, eyebrow: localized(`${key}Eyebrow`), titleA, titleB, lead: localized(`${key}Lead`) };
}

function localizedRelatedDescription(item, locale) {
  return item.description[locale.code]
    || (locale.autoTranslated && item.description[locale.generatedFrom] ? simplifiedToTraditional(item.description[locale.generatedFrom]) : item.description.en)
    || Object.values(item.description)[0]
    || '';
}

function localizedGameName(item, locale) {
  if (!item.gameName) return '';
  return item.gameName[locale.code]
    || (locale.autoTranslated && item.gameName[locale.generatedFrom] ? simplifiedToTraditional(item.gameName[locale.generatedFrom]) : item.gameName.en)
    || Object.values(item.gameName)[0]
    || '';
}

function rootSeoDescription(project, locale, lead) {
  if (project.type !== 'framework') return lead;
  if (locale.code === 'zh-CN') return 'ok-script 是 Vibe Coding 自动化框架：编程代理通过 MCP 观察、运行并修复 Python 任务，打包成可部署的自动化程序。汇集 ok-ww、ok-nte、ok-end-field 等开源项目。';
  if (locale.code === 'zh-TW') return 'ok-script 是 Vibe Coding 自動化框架：程式設計代理透過 MCP 觀察、執行並修復 Python 任務，打包成可部署的自動化程式。匯集 ok-ww、ok-nte、ok-end-field 等開源專案。';
  if (locale.code === 'ja') return 'ok-script は Vibe Coding 自動化フレームワークです。コーディングエージェントが MCP 経由で Python タスクを観察・実行・修正し、配布可能なアプリにします。';
  return 'ok-script is a vibe coding automation framework: coding agents observe, run, and fix Python tasks over MCP, then ship them as deployable Windows apps. Explore ok-ww, ok-nte, ok-end-field, and more.';
}

function seoKeywords(project, locale, destination) {
  const marketing = marketingContent(project, locale);
  const repository = project.github.split('/').at(-1);
  const terms = [
    project.name, compactAlias(project.name), project.id, compactAlias(project.id),
    'GitHub', project.github, project.github.split('/')[0], repository, compactAlias(repository),
    marketing.eyebrow.split('·'), localeSearchTerms(locale, project), destination === 'docs' ? ['documentation', localeCopy(locale.code).navDocs] : []
  ];
  if (project.type === 'framework') {
    for (const item of config.relatedProjects) {
      terms.push(item.name, compactAlias(item.name), localizedGameName(item, locale), item.github, item.github.split('/').at(-1), compactAlias(item.github.split('/').at(-1)), localizedRelatedDescription(item, locale));
    }
  }
  return uniqueTerms(terms).join(', ');
}

function plainTextSummary(markdown, fallback, project, locale) {
  // Leave out headings, navigation link rows, badges and bold download banners so the
  // description starts with real prose instead of boilerplate from the docs index.
  const prose = markdown
    .replace(/^---[\s\S]*?---\s*/m, '')
    .replace(/```[\s\S]*?```/g, ' ')
    .split(/\r?\n/)
    .filter(line => {
      const text = line.trim();
      if (!text || /^#{1,6}\s/.test(text)) return false;
      if (/^(?:\[[^\]]*\]\([^)]*\)\s*)+$/.test(text)) return false;
      if (/^!\[/.test(text) || /^<[^>]+>$/.test(text)) return false;
      if (/^\*\*\[[^\]]+\]\([^)]+\)/.test(text)) return false;
      return true;
    })
    .join(' ');
  const cleaned = prose
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/<[^>]+>/g, ' ')
    .replace(/^\s*(?:[-*+]|\d+\.)\s+/gm, '')
    .replace(/[`*_>|~]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const base = cleaned || fallback;
  const docsLabel = locale.code === 'zh-CN' ? `${project.name} ${locale.label}文档`
    : locale.code === 'zh-TW' ? `${project.name} ${locale.label}文件`
      : locale.code === 'ja' ? `${project.name} ${locale.label}ドキュメント`
        : `${project.name} ${locale.label} documentation`;
  const suffix = ` — ${docsLabel}`;
  const limit = locale.code.startsWith('zh') || locale.code === 'ja' ? 78 : 155;
  const maxLen = Math.max(1, limit - suffix.length);
  let excerpt = base.slice(0, maxLen).trim();
  if (base.length > maxLen && /[A-Za-z0-9]$/.test(excerpt) && /^[A-Za-z0-9]/.test(base.slice(maxLen))) {
    excerpt = excerpt.replace(/\s+\S+$/, '').trim() || excerpt;
  }
  return `${excerpt}${suffix}`;
}

async function saveShareImages(project) {
  const folder = path.join(staticDir, 'assets', 'social');
  await fs.mkdir(folder, { recursive: true });
  const source = project.icon
    ? path.join(project.state.repoDir, project.icon)
    : path.join(staticDir, project.siteIcon || '/assets/project-icons/ok-script.svg');
  const icon = await sharp(source, { density: 192 })
    .resize(288, 288, { fit: 'contain', background: '#0000' })
    .extend({ top: 16, right: 16, bottom: 16, left: 16, background: '#eff5ff' })
    .flatten({ background: '#eff5ff' }).png().toBuffer();

  // Share one thumbnail across all languages and articles for this project.
  const name = `${project.id}.jpg`;
  await sharp(icon).jpeg({ quality: 68, mozjpeg: true }).toFile(path.join(folder, name));
  project.state.shareIcon = new URL(`/assets/social/${name}`, config.site.url).href;
  const mask = Buffer.from('<svg width="320" height="320"><rect width="320" height="320" rx="72"/></svg>');
  const tile = await sharp(icon).ensureAlpha().composite([{ input: mask, blend: 'dest-in' }]).png().toBuffer();
  project.state.socialImages = Object.fromEntries(await Promise.all(project.locales.map(async locale => {
    const file = `${project.id}-${locale.code.toLowerCase()}.png`;
    const [subject, ...details] = marketingContent(project, locale).eyebrow.split(/\s*·\s*/);
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" font-family="Arial, Microsoft YaHei, Noto Sans CJK SC, sans-serif">
      <defs>
        <linearGradient id="bg" x2="100%" y2="80%"><stop stop-color="#0b1224"/><stop offset=".6" stop-color="#192957"/><stop offset="1" stop-color="#09565c"/></linearGradient>
        <linearGradient id="accent"><stop stop-color="#62e7d5"/><stop offset="1" stop-color="#999cff"/></linearGradient>
      </defs>
      <rect width="1200" height="630" fill="url(#bg)"/>
      <g fill="none" stroke="#86e9fa" stroke-opacity=".16">
        <circle cx="950" cy="315" r="222"/><circle cx="950" cy="315" r="285"/><circle cx="950" cy="315" r="350"/>
      </g>
      <rect x="80" y="82" width="70" height="8" rx="4" fill="url(#accent)"/>
      <text x="78" y="252" fill="#fff" font-size="${project.name.length > 12 ? 56 : 84}" font-weight="700">${escapeHtml(project.name)}</text>
      <text x="80" y="339" fill="#92f2e6" font-size="43" font-weight="600">${escapeHtml(subject)}</text>
      <text x="81" y="400" fill="#d4e4f8" font-size="30">${escapeHtml(details.join('  ·  '))}</text>
      <text x="80" y="550" fill="#b9c9e5" font-size="28" letter-spacing="1.5">${escapeHtml(new URL(config.site.url).hostname)}</text>
    </svg>`;
    await sharp(Buffer.from(svg)).composite([{ input: tile, left: 790, top: 155 }])
      .png({ palette: true, dither: 0, colours: 128, compressionLevel: 9, effort: 10 }).toFile(path.join(folder, file));
    return [locale.code, new URL(`/assets/social/${file}`, config.site.url).href];
  })));
}

function header(project, locale, destination = 'landing', currentUrl = landingUrl(project, locale)) {
  const t = localeCopy(locale.code);
  const docs = relativeSiteUrl(project, currentUrl, project, `${docRoot(project, locale)}/`);
  // Single-project sites have no framework landing page to link to, so the
  // projects entry is only rendered when a framework project exists.
  const framework = config.projects.find(item => item.type === 'framework');
  const frameworkLocale = framework?.locales.find(item => item.code === locale.code) || framework?.locales.find(item => item.code === 'en') || framework?.locales[0];
  const projects = framework ? `<a href="${relativeSiteUrl(project, currentUrl, framework, landingUrl(framework, frameworkLocale))}#projects">${t.navProjects}</a>` : '';
  return `<a class="skip-link" href="#main">${t.skip}</a>
  <header class="site-header"><nav class="container nav" aria-label="Primary">
    ${projectSwitcher(project, locale, currentUrl)}
    <div class="nav-links" data-nav-links>
      <a href="${docs}"${destination === 'docs' ? ' aria-current="page"' : ''}>${t.navDocs}</a>
      ${projects}
      <a class="github-link" href="https://github.com/${project.github}">${githubIcon(project, currentUrl)}${t.navGithub}</a>
    </div>
    <div class="nav-actions">
      ${languageSwitcher(project, locale, destination, currentUrl)}
      <button class="icon-button" type="button" data-theme-toggle aria-label="${t.theme}" title="${t.theme}">◐</button>
      <button class="icon-button menu-button" type="button" data-menu aria-label="${t.menu}" aria-expanded="false">☰</button>
    </div>
  </nav></header>`;
}

function documentShell({ title, description, project, locale, body, destination = 'landing', canonical, currentUrl = landingUrl(project, locale), alternateUrls = null, breadcrumbs = null, downloadUrl = null }) {
  const t = localeCopy(locale.code);
  const asset = file => relativeAssetUrl(project, currentUrl, `/assets/${file}`);
  const framework = config.projects.find(item => item.type === 'framework');
  const frameworkLocale = framework?.locales.find(item => item.code === locale.code) || framework?.locales.find(item => item.code === 'en') || framework?.locales[0];
  const allProjectsUrl = framework ? relativeSiteUrl(project, currentUrl, framework, landingUrl(framework, frameworkLocale)) : null;
  const pageType = destination === 'docs' ? 'article' : 'website';
  const defaultLocale = project.locales.find(item => item.code === config.site.defaultLocale) || project.locales[0];
  const resolvedAlternates = alternateUrls || (destination === 'landing'
    ? project.locales.map(item => ({ code: item.code, href: absolutePageUrl(project, landingUrl(project, item)) }))
    : destination === 'community'
      ? project.locales.map(item => ({ code: item.code, href: absolutePageUrl(project, communityUrl(project, item)) }))
      : null);
  const defaultAlt = resolvedAlternates?.find(item => item.code === defaultLocale.code) || resolvedAlternates?.[0];
  const alternateLinks = resolvedAlternates?.length
    ? `${resolvedAlternates.map(item => `<link rel="alternate" hreflang="${escapeHtml(item.code)}" href="${escapeHtml(item.href)}">`).join('')}${defaultAlt ? `<link rel="alternate" hreflang="x-default" href="${escapeHtml(defaultAlt.href)}">` : ''}`
    : '';
  const alternateLocales = project.locales.filter(item => item.code !== locale.code).map(item => `<meta property="og:locale:alternate" content="${escapeHtml(item.code.replace('-', '_'))}">`).join('');
  const languageRoutes = Object.fromEntries(project.locales.map(item => [item.code, relativeSiteUrl(project, currentUrl, project, landingUrl(project, item))]));
  const languageRouting = destination === 'landing' && currentUrl === landingUrl(project, project.locales.find(item => item.code === 'zh-CN') || project.locales[0]) && project.locales.length > 1
    ? `<script data-language-routing>(()=>{try{const routes=${JSON.stringify(languageRoutes).replace(/</g, '\\u003c')};const available=Object.keys(routes);const select=raw=>{const value=String(raw||'').toLowerCase();if(!value)return null;const exact=available.find(code=>code.toLowerCase()===value);if(exact)return exact;if(value.startsWith('zh-')&&/(?:hant|tw|hk|mo)/.test(value)){const traditional=available.find(code=>code.toLowerCase()==='zh-tw');if(traditional)return traditional;}if(value.startsWith('zh')){const simplified=available.find(code=>code.toLowerCase()==='zh-cn');if(simplified)return simplified;}const base=value.split('-')[0];return available.find(code=>code.toLowerCase().split('-')[0]===base)||null};const saved=localStorage.getItem('ok-language');const requested=saved?[saved]:Array.from(navigator.languages||[navigator.language]);const selected=requested.map(select).find(Boolean)||select('${escapeHtml(config.site.defaultLocale)}')||available[0];if(selected&&selected!=='${escapeHtml(locale.code)}')location.replace(routes[selected])}catch{}})();</script>`
    : '';
  const keywords = seoKeywords(project, locale, destination);
  const socialImage = project.state.socialImages?.[locale.code] || project.state.socialImages?.en || Object.values(project.state.socialImages || {})[0];
  const shareIcon = escapeHtml(project.state.shareIcon);
  const breadcrumbSchema = breadcrumbs?.length ? {
    '@type': 'BreadcrumbList',
    itemListElement: breadcrumbs.map((crumb, index) => ({
      '@type': 'ListItem', position: index + 1, name: crumb.name, item: crumb.url
    }))
  } : null;
  const pageStructuredData = destination === 'docs' ? {
    '@context': 'https://schema.org', '@type': 'TechArticle', headline: title, description, url: canonical,
    inLanguage: locale.code, dateModified: project.state.updated,
    ...(socialImage ? { image: socialImage } : {}),
    author: { '@type': 'Organization', name: project.name, url: `https://github.com/${project.github}` },
    isPartOf: { '@type': 'WebSite', name: config.site.name, url: config.site.url }
  } : destination === 'community' ? {
    '@context': 'https://schema.org', '@type': 'CollectionPage', name: title, description, url: canonical,
    inLanguage: locale.code, dateModified: generatedAt,
    isPartOf: { '@type': 'WebSite', name: config.site.name, url: config.site.url }
  } : {
    '@context': 'https://schema.org', '@type': 'SoftwareApplication', name: project.name, description, url: canonical,
    inLanguage: locale.code, applicationCategory: 'UtilitiesApplication', operatingSystem: 'Windows',
    offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
    license: project.license ? project.license.url : 'https://www.gnu.org/licenses/agpl-3.0.html',
    ...(project.state.meta?.release && project.state.meta.release !== '—' ? { softwareVersion: project.state.meta.release } : {}),
    ...(downloadUrl ? { downloadUrl } : {}),
    ...(socialImage ? { image: socialImage } : {}),
    codeRepository: `https://github.com/${project.github}`, dateModified: project.state.updated,
    author: { '@type': 'Organization', name: project.github.split('/')[0], url: `https://github.com/${project.github.split('/')[0]}` }
  };
  let structuredDataValue;
  if (destination === 'landing' && project.type === 'framework') {
    structuredDataValue = {
      '@context': 'https://schema.org', '@graph': [
        { '@type': 'WebSite', name: config.site.name, url: config.site.url, inLanguage: project.locales.map(item => item.code) },
        pageStructuredData,
        {
          '@type': 'ItemList', name: localeCopy(locale.code).projectsKicker,
          itemListElement: config.relatedProjects.map((item, index) => ({
            '@type': 'ListItem', position: index + 1,
            item: { '@type': 'SoftwareApplication', name: localizedGameName(item, locale) ? `${item.name} — ${localizedGameName(item, locale)}` : item.name, alternateName: compactAlias(item.name), description: localizedRelatedDescription(item, locale), url: item.url, codeRepository: `https://github.com/${item.github}` }
          }))
        }
      ]
    };
  } else if (breadcrumbSchema) {
    const { '@context': _ctx, ...mainNode } = pageStructuredData;
    structuredDataValue = { '@context': 'https://schema.org', '@graph': [mainNode, breadcrumbSchema] };
  } else {
    structuredDataValue = pageStructuredData;
  }
  const structuredData = JSON.stringify(structuredDataValue).replace(/</g, '\\u003c');
  const bodyClass = destination === 'docs' ? ' class="page-docs"' : '';
  return `<!doctype html><html lang="${locale.code}" data-theme="light" itemscope itemtype="https://schema.org/WebPage"><head>
  <meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light dark">
  <title>${escapeHtml(title)}</title><meta name="description" content="${escapeHtml(description)}"><meta name="keywords" content="${escapeHtml(keywords)}"><meta name="author" content="${escapeHtml(project.github.split('/')[0])}">
  <meta itemprop="name" content="${escapeHtml(title)}"><meta itemprop="image" content="${shareIcon}"><link rel="image_src" href="${shareIcon}">
  <meta name="robots" content="index,follow,max-image-preview:large,max-snippet:-1,max-video-preview:-1"><meta name="googlebot" content="index,follow"><link rel="canonical" href="${escapeHtml(canonical)}">${alternateLinks}
  <meta property="og:type" content="${pageType}"><meta property="og:site_name" content="${escapeHtml(config.site.name)}"><meta property="og:locale" content="${escapeHtml(locale.code.replace('-', '_'))}">${alternateLocales}<meta property="og:title" content="${escapeHtml(title)}"><meta property="og:description" content="${escapeHtml(description)}" itemprop="description"><meta property="og:url" content="${escapeHtml(canonical)}">
  <meta property="og:image" content="${shareIcon}"><meta property="og:image:type" content="image/jpeg"><meta property="og:image:width" content="320"><meta property="og:image:height" content="320"><meta property="og:image:alt" content="${escapeHtml(project.name)}">
  ${socialImage ? `<meta property="og:image" content="${escapeHtml(socialImage)}"><meta property="og:image:type" content="image/png"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta property="og:image:alt" content="${escapeHtml(`${project.name} — ${marketingContent(project, locale).eyebrow}`)}">` : ''}
  <meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="${escapeHtml(title)}"><meta name="twitter:description" content="${escapeHtml(description)}">${socialImage ? `<meta name="twitter:image" content="${escapeHtml(socialImage)}"><meta name="twitter:image:alt" content="${escapeHtml(`${project.name} — ${marketingContent(project, locale).eyebrow}`)}">` : ''}
  <script type="application/ld+json">${structuredData}</script>
${languageRouting}
  <link rel="icon" href="${asset('favicon.svg')}" type="image/svg+xml"><link rel="stylesheet" href="${asset(`site.css?v=${assetHashes.css}`)}">
  <script>try{document.documentElement.dataset.theme=localStorage.getItem('ok-theme')||(matchMedia('(prefers-color-scheme:dark)').matches?'dark':'light')}catch(e){}</script>
  </head><body${bodyClass}>${header(project, locale, destination, currentUrl)}${tagMirrorChyanLinks(body)}
  <footer class="site-footer"><div class="container footer-row"><span>${project.license?.url ? `<a href="${escapeHtml(project.license.url)}">${escapeHtml(project.license.label)}</a>` : project.license ? escapeHtml(project.name) : t.footer}</span><div class="footer-links"><a class="github-link" href="https://github.com/${project.github}">${githubIcon(project, currentUrl)}GitHub</a>${allProjectsUrl ? `<a href="${allProjectsUrl}">${t.allProjects}</a>` : ''}</div></div></footer>
  <script src="${asset(`site.js?v=${assetHashes.js}`)}" defer></script></body></html>`;
}

// Link to the shared community page when the project publishes community_links.yml.
// Relative, like the project switcher (site tests forbid domain-based internal links).
function projectCommunityHref(project, locale, currentUrl) {
  const entry = (config.communityProjects || []).find(item => item.item.github === project.github);
  const framework = config.projects.find(item => item.type === 'framework');
  if (!entry || !framework) return '';
  const frameworkLocale = framework.locales.find(item => item.code === locale.code) || framework.locales.find(item => item.code === 'en') || framework.locales[0];
  const target = relativeSiteUrl(project, currentUrl, framework, communityUrl(framework, frameworkLocale));
  // The main site's button opens the page on its default tab rather than ok-script's.
  return project.type === 'framework' ? target : `${target}?project=${encodeURIComponent(entry.id)}`;
}

const docsIcon = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M12 7v14M3 4h4a5 5 0 0 1 5 3 5 5 0 0 1 5-3h4v14h-4a5 5 0 0 0-5 3 5 5 0 0 0-5-3H3z"/></svg>';
const sponsorIcon = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78Z"/></svg>';

function landingPage(project, locale, meta, faq = null) {
  const t = localeCopy(locale.code); const isFramework = project.type === 'framework';
  const currentUrl = landingUrl(project, locale);
  const { eyebrow, titleA, titleB, lead } = marketingContent(project, locale);
  const docsUrl = relativeSiteUrl(project, currentUrl, project, `${docRoot(project, locale)}/`);
  const downloads = releaseDownloads(meta);
  const chinaDefault = locale.code === 'zh-CN' ? (downloads.hasChina || !downloads.hasGlobal) : (downloads.hasChina && !downloads.hasGlobal);
  const primaryUrl = isFramework ? docsUrl : downloads[chinaDefault ? 'china' : 'global'];
  const pypiUrl = `https://pypi.org/project/${encodeURIComponent(project.pypi || 'ok-script')}/`;
  const pypiVersion = meta.pypiVersion || meta.release;
  const primaryLabel = isFramework ? t.getStarted : `${t.downloadGithub}${locale.code === 'zh-CN' ? ' · 大陆版' : ' · Global'}`;
  const projectFeatures = features[project.id] || features[project.type];
  const featureSet = projectFeatures[locale.code] || (locale.autoTranslated ? translateToTraditional(projectFeatures[locale.generatedFrom] || projectFeatures['zh-CN']) : projectFeatures.en);
  const related = config.relatedProjects.map(item => {
    const desc = localizedRelatedDescription(item, locale);
    const gameName = localizedGameName(item, locale);
    const icon = item.iconUrl ? `<img src="${relativeAssetUrl(project, currentUrl, item.iconUrl)}" alt="" width="52" height="52" loading="lazy" decoding="async">` : escapeHtml(item.name.slice(0,2).toUpperCase());
    const localProject = config.projects.find(candidate => candidate.github === item.github);
    const targetLocale = localProject && (localProject.locales.find(candidate => candidate.code === locale.code) || localProject.locales.find(candidate => candidate.code === 'en') || localProject.locales[0]);
    const itemUrl = localProject ? relativeSiteUrl(project, currentUrl, localProject, landingUrl(localProject, targetLocale)) : item.url;
    const lastGroup = item.status === 'archived' || item.stale;
    return `<article class="project-card${lastGroup ? ' project-last' : ''}" data-description-source="${item.descriptionSource || 'fallback'}"><a class="project-card-link" href="${itemUrl}" aria-label="${escapeHtml(`${t.explore}: ${item.name}${gameName ? ` — ${gameName}` : ''}`)}"></a><div class="project-top"><span class="project-logo">${icon}</span><div class="project-top-meta"><a class="project-stars" href="https://github.com/${item.github}" aria-label="${escapeHtml(`${item.name}: ${Number(item.stars || 0).toLocaleString()} GitHub stars`)}">★ ${formatStars(item.stars)}</a><a class="github-link" href="https://github.com/${item.github}">${githubIcon(project, currentUrl)}GitHub</a></div></div><h3><span>${escapeHtml(item.name)}</span>${gameName ? `<span class="project-game">— ${escapeHtml(gameName)}</span>` : ''}</h3><p class="project-description">${escapeHtml(desc)}</p><div class="project-meta"><span><small>${t.release}</small><strong>${escapeHtml(item.release || '—')}</strong></span><span><small>${t.updated}</small><time datetime="${escapeHtml(item.updatedAt || '')}">${formatDate(item.updatedAt, locale.code)}</time></span></div></article>`;
  }).join('');
  const sourceButton = `<a class="button" href="https://github.com/${project.github}">${githubIcon(project, currentUrl)}${t.viewSource}</a>`;
  const sponsorButton = project.state.sponsorUrl
    ? `<a class="button sponsor-button" href="${escapeHtml(project.state.sponsorUrl)}">${sponsorIcon}${t.sponsor}</a>`
    : '';
  const chinaLabel = locale.code === 'zh-CN' ? '大陆版' : 'China';
  const globalLabel = 'Global';
  const singleLabel = locale.code === 'zh-CN' ? '安装包' : locale.code === 'zh-TW' ? '安裝程式' : 'Installer';
  const defaultDownloadLabel = downloads.single ? singleLabel : chinaDefault ? chinaLabel : globalLabel;
  const downloadOptions = (downloads.single ? [{ label: singleLabel, url: downloads.global, show: true }] : [
    { label: chinaLabel, url: downloads.china, show: downloads.hasChina || !downloads.hasGlobal },
    { label: globalLabel, url: downloads.global, show: downloads.hasGlobal || !downloads.hasChina }
  ]).filter(option => option.show).map(option => `<a class="dropdown-option download-option" role="menuitem" target="_blank" rel="noopener" href="${escapeHtml(option.url)}" data-download-link><span>${option.label}</span><strong>${escapeHtml(meta.release)}</strong></a>`).join('');
  const downloadControl = `<div class="custom-dropdown download-split" data-dropdown data-download-control data-downloading-label="${escapeHtml(t.downloading)}" data-download-guide="${escapeHtml(t.downloadGuide || copy.en.downloadGuide)}">
    <a class="button primary download-main" target="_blank" rel="noopener" href="${escapeHtml(primaryUrl)}" data-download-link>${githubIcon(project, currentUrl)}<span data-download-label>${t.downloadGithub}</span><strong>${escapeHtml(meta.release)}</strong><small>${defaultDownloadLabel}</small><span aria-hidden="true">↓</span></a>
    <button class="download-toggle" type="button" data-dropdown-trigger aria-haspopup="menu" aria-expanded="false" aria-label="Choose download version"><span class="dropdown-arrow" aria-hidden="true">⌄</span></button>
    <div class="dropdown-menu download-menu" data-dropdown-menu role="menu" hidden>${downloadOptions}</div>
  </div>`;
  // Simplified Chinese visitors often cannot reach GitHub, so the button opens a
  // chooser listing every source (GitHub China/Global builds and domestic mirrors).
  const useSourceChooser = !isFramework && locale.code === 'zh-CN';
  const assetFor = url => meta.releaseAssets?.find(asset => asset.browser_download_url === url);
  const formatSize = bytes => bytes ? `${(bytes / 1024 / 1024).toFixed(bytes >= 100 * 1024 * 1024 ? 0 : 1)} MB` : '';
  const githubSources = [
    { label: downloads.single ? 'GitHub · 安装包' : 'GitHub · 大陆版', url: downloads.china, show: downloads.hasChina || !downloads.hasGlobal },
    // A Global-only release still needs its own entry: releaseDownloads() uses
    // the Global URL as the China fallback, so comparing URLs would hide it.
    { label: 'GitHub · 国际版 Global', url: downloads.global, show: downloads.hasGlobal }
  ].filter(source => source.show).map(source => {
    const asset = assetFor(source.url);
    const detail = asset ? [asset.name, formatSize(asset.size)].filter(Boolean).join(' · ') : 'GitHub Releases';
    return `<a class="download-source" target="_blank" rel="noopener" href="${escapeHtml(source.url)}" data-download-source="github"><span class="download-source-icon">${githubIcon(project, currentUrl)}</span><span class="download-source-text"><strong>${source.label}</strong><small>${escapeHtml(detail)}</small></span><span class="download-source-action" aria-hidden="true">↓</span></a>`;
  }).join('');
  const mirrorSources = (meta.mirrors || []).map(link => `<a class="download-source" target="_blank" rel="noopener" href="${escapeHtml(link.url)}" data-download-source="mirror"><span class="download-source-icon mirror" aria-hidden="true">${escapeHtml([...link.label][0] || '↓')}</span><span class="download-source-text"><strong>${escapeHtml(link.label)}</strong><small>国内镜像 · 在新页面打开</small></span><span class="download-source-action" aria-hidden="true">↗</span></a>`).join('');
  // Only ok-ww asks for confirmation before showing download sources.
  const releaseWarning = project.id === 'ok-ww'
    ? meta.releaseWarning || project.fallbackMetadata?.releaseWarning || ''
    : '';
  const warningStep = releaseWarning ? `
      <div class="download-warning" data-download-warning role="alert">
        <div class="download-warning-body"><span class="download-warning-icon" aria-hidden="true">!</span><p>${releaseWarning.split('\n').map(escapeHtml).join('<br>')}</p></div>
        <div class="download-warning-actions"><button class="button" type="button" data-download-chooser-close>取消</button><button class="button primary" type="button" data-download-warning-confirm>我已了解风险，继续下载</button></div>
      </div>` : '';
  const sourceChooser = `<div class="download-chooser" data-download-chooser data-download-guide="${escapeHtml(t.downloadGuide)}"${releaseWarning ? ` data-download-warning-text="${escapeHtml(releaseWarning)}"` : ''}>
    <button class="button primary download-open" type="button" data-download-chooser-open aria-haspopup="dialog">${t.download}<strong>${escapeHtml(meta.release)}</strong><span aria-hidden="true">↓</span></button>
    <dialog class="download-dialog" aria-labelledby="download-dialog-title-${project.id}">
      <div class="download-dialog-head"><div><h2 id="download-dialog-title-${project.id}" data-sources-title="选择下载渠道">${releaseWarning ? '下载前请确认' : '选择下载渠道'}</h2><p>${escapeHtml(project.name)} <strong>${escapeHtml(meta.release)}</strong> · 各渠道内容相同，选择访问最快的即可</p></div><button class="download-dialog-close" type="button" data-download-chooser-close aria-label="关闭">×</button></div>${warningStep}
      <div class="download-sources" data-download-sources${releaseWarning ? ' hidden' : ''}>
      ${mirrorSources ? `<div class="download-source-group"><h3>国内镜像</h3>${mirrorSources}</div>` : ''}
      <div class="download-source-group"><h3>GitHub 直接下载</h3>${githubSources}</div>
      </div>
    </dialog>
  </div>`;
  const communityPageHref = projectCommunityHref(project, locale, currentUrl);
  // Same button in every language; like the community page, QQ leads in Chinese and Discord elsewhere.
  const communityIcons = (locale.code.startsWith('zh') ? ['qq.svg', 'discord.svg'] : ['discord.svg', 'qq.svg'])
    .map(file => `<span class="community-button-icon"><img src="${relativeAssetUrl(project, currentUrl, `/assets/${file}`)}" alt=""></span>`).join('');
  const communityButton = communityPageHref
    ? `<a class="button community-button" href="${escapeHtml(communityPageHref)}"><span class="community-button-icons" aria-hidden="true">${communityIcons}</span>${escapeHtml(t.communityLabel)}<span aria-hidden="true">→</span></a>`
    : '';
  const heroActions = isFramework
    ? `<a class="button primary" href="${primaryUrl}">${docsIcon}${primaryLabel} <span aria-hidden="true">→</span></a>${communityButton}<a class="button pip-button" href="${pypiUrl}"><span class="pip-mark" aria-hidden="true">PyPI</span><code>pip install ok-script==${escapeHtml(pypiVersion)}</code></a>${sourceButton}${sponsorButton}`
    : `${useSourceChooser ? sourceChooser : downloadControl}${communityButton}<a class="button" href="${docsUrl}">${docsIcon}${t.readDocs}</a>${sourceButton}${sponsorButton}`;
  const mirrorLinks = !isFramework && !useSourceChooser && locale.code === 'zh-CN' && meta.mirrors?.length
    ? `<div class="download-alternatives"><span>${t.githubUnavailable}</span>${meta.mirrors.map(link => `<a href="${escapeHtml(link.url)}">${escapeHtml(link.label)}</a>`).join('')}</div>` : '';
  const singleLineHero = locale.code === 'zh-CN' || locale.code === 'zh-TW';
  const heroTitle = singleLineHero
    ? `<h1 class="hero-title-single"><span>${escapeHtml(titleA)}</span><span class="gradient-text">${escapeHtml(titleB)}</span></h1>`
    : `<h1><span class="title-line">${escapeHtml(titleA)}</span><span class="title-line gradient-text">${escapeHtml(titleB)}</span></h1>`;
  const projectsSection = isFramework ? `<section class="section" id="projects"><div class="container landing-container"><div class="section-head compact"><div class="section-kicker">${t.projectsKicker}</div><p>${t.projectsLead}</p></div><div class="project-grid">${related}</div></div></section>` : '';
  const faqSection = faq ? `<section class="section faq-section"><div class="container landing-container"><div class="section-head compact"><h2>${t.faqKicker}</h2></div><div class="faq-content markdown-body">${faq.html}</div></div></section>` : '';
  const capabilitiesSection = `<section class="section section-muted"><div class="container landing-container"><div class="feature-grid">${featureSet.map(f => `<article class="feature-card"><div class="feature-icon">${f[0]}</div><h3>${f[1]}</h3><p>${f[2]}</p></article>`).join('')}</div></div></section>`;
  const ctaSection = isFramework ? `<section class="section"><div class="container"><div class="cta"><div><h2>${t.ctaTitle}</h2><p>${t.ctaLead}</p></div><a class="button" href="${primaryUrl}">${t.ctaButton} →</a></div></div></section>` : '';
  // With community_links.yml the hero's community button replaces the individual chips.
  const community = communityPageHref ? '' : communityLinks(project.state.communityLinks, t.communityLabel, false, locale.code, project, currentUrl, project.id);
  const body = `<main id="main">
  <section class="hero${isFramework ? ' hero-framework' : ''}"><div class="container landing-container hero-grid hero-single"><div><div class="eyebrow">${eyebrow}</div>${heroTitle}<p class="hero-copy">${lead}</p>
  <div class="hero-actions">${heroActions}</div>${mirrorLinks}<div class="community-meta-row">${community}<a class="community-stars" href="https://github.com/${project.github}" aria-label="${escapeHtml(`${meta.stars.toLocaleString()} ${t.stars}`)}">★ <strong>${formatStars(meta.stars)}</strong> ${t.stars}</a><span class="community-updated">↻ <strong>${formatDate(meta.updated, locale.code)}</strong> ${t.updated}</span></div></div></div></section>
  ${capabilitiesSection}${projectsSection}${faqSection}${ctaSection}</main>`;
  const headline = isFramework ? `${titleA}${singleLineHero ? '' : ' '}${titleB}` : eyebrow;
  const baseTitle = `${project.name} — ${headline.replace(/[，,.。、]+$/,'')}`;
  const repeatedAcrossLocales = project.locales.some(item => {
    if (item.code === locale.code) return false;
    const other = marketingContent(project, item);
    const otherHeadline = isFramework ? `${other.titleA}${item.code === 'zh-CN' || item.code === 'zh-TW' ? '' : ' '}${other.titleB}` : other.eyebrow;
    return `${project.name} — ${otherHeadline.replace(/[，,.。、]+$/,'')}` === baseTitle;
  });
  const title = repeatedAcrossLocales ? `${baseTitle} · ${locale.label}` : baseTitle;
  return documentShell({
    title, description: rootSeoDescription(project, locale, lead), project, locale, body,
    canonical: absolutePageUrl(project, landingUrl(project, locale)),
    downloadUrl: !isFramework && /^https?:\/\//i.test(primaryUrl) ? primaryUrl : null
  });
}

// Community page: each project may publish a community_links.yml at its
// repository root listing qq_groups, qq_channel, and discord entries.
const communityCopy = {
  'zh-CN': {
    title: '加入社区', lead: '选择项目，加入对应的 QQ 群、QQ 频道或 Discord 服务器。', chooseProject: '选择项目',
    qqGroups: 'QQ 群', qqChannels: 'QQ 频道', channelName: 'QQ 频道', discord: 'Discord', count: n => `共 ${n} 个`, groupHint: '群满时请尝试下一个群。',
    join: '加群', open: '打开', source: '在 GitHub 编辑社区链接', empty: '暂时没有可加入的社区。',
    groupNumber: '群号', members: (count, max) => max ? `${count} / ${max} 人` : `${count} 人`, full: '已满', membersAsOf: '人数更新于'
  },
  en: {
    title: 'Join the community', lead: 'Choose a project to find its Discord server, QQ groups, and QQ channels.', chooseProject: 'Choose a project',
    qqGroups: 'QQ groups', qqChannels: 'QQ channels', channelName: 'QQ channel', discord: 'Discord', count: n => `${n} ${n === 1 ? 'link' : 'links'}`, groupHint: 'If a group is full, try the next one.',
    join: 'Join', open: 'Open', source: 'Edit community links on GitHub', empty: 'No community links are available yet.',
    groupNumber: 'Group', members: (count, max) => max ? `${count} / ${max} members` : `${count} members`, full: 'Full', membersAsOf: 'Member counts as of'
  }
};

async function fetchTextWithRetry(url, attempts = 4) {
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    const response = await fetch(url, { headers: { 'User-Agent': 'ok-websites-generator' } }).catch(() => null);
    if (response?.ok) return { text: await response.text() };
    // raw.githubusercontent.com intermittently answers 5xx/429; anything else is final.
    if (response && response.status < 500 && response.status !== 429) return { missing: true };
    await new Promise(resolve => setTimeout(resolve, 600 * 2 ** attempt));
  }
  return { failed: true };
}

function parseCommunityLinks(text) {
  const data = YAML.parse(text) || {};
  const list = (...keys) => keys.flatMap(key => Array.isArray(data[key]) ? data[key] : [])
    .filter(entry => entry && typeof entry === 'object' && /^https?:\/\//i.test(String(entry.url || '')))
    .map(entry => ({ name: String(entry.name || '').trim(), url: String(entry.url).trim(), number: entry.number ? String(entry.number).trim() : '', max: Number(entry.max) > 0 ? Number(entry.max) : null }));
  return { qqGroups: list('qq_groups', 'qq_group'), qqChannels: list('qq_channel', 'qq_channels'), discord: list('discord') };
}

// QQ does not publish a group's member limit; groups are created at one of these
// sizes, so the smallest tier that fits the current count is the likely limit.
// A `max:` entry in community_links.yml overrides the estimate.
const qqGroupTiers = [200, 500, 1000, 2000, 3000];

// The qm.qq.com invite page embeds the group number and current member count in
// its server-rendered Nuxt payload. Browsers cannot read it cross-origin, so the
// counts are captured at generation time.
async function addQqGroupInfo(group) {
  if (!/^https?:\/\/qm\.qq\.com\//i.test(group.url)) return group;
  const { text } = await fetchTextWithRetry(group.url, 3);
  const memberCount = Number(text?.match(/\\?"memberCnt\\?"\s*:\s*(\d+)/)?.[1]);
  const groupCode = text?.match(/\\?"groupcode\\?"\s*:\s*\\?"(\d{5,12})/)?.[1];
  if (!memberCount) {
    console.warn(`QQ group info unavailable: ${group.url}`);
    return group;
  }
  const max = group.max || qqGroupTiers.find(tier => tier >= memberCount) || null;
  const number = group.number || groupCode || '';
  // Group portraits live at p.qlogo.cn/gh/<code>/<code>/<size>; the page gives the
  // size-less form, so request the 100px variant.
  const pageAvatar = text.match(/\\?"avatar\\?"\s*:\s*\\?"(https?:\/\/p\.qlogo\.cn\/gh\/[^"\\]+)/)?.[1];
  const avatar = pageAvatar ? pageAvatar.replace(/^http:/, 'https:').replace(/\/?$/, '/100') : (number ? `https://p.qlogo.cn/gh/${number}/${number}/100` : '');
  return { ...group, number, memberCount, max, avatar };
}

async function loadCommunityProjects() {
  // Configured projects missing from relatedProjects (the ok-script framework itself) are listed too.
  const unlisted = config.projects.filter(project => !config.relatedProjects.some(item => item.github === project.github))
    .map(project => ({ name: project.name, github: project.github, iconUrl: project.state?.iconUrl, communityLinks: project.state?.communityLinks || [] }));
  const results = await Promise.all([...config.relatedProjects, ...unlisted].map(async item => {
    const localProject = config.projects.find(candidate => candidate.github === item.github);
    const communityFile = localProject?.communityFile || 'community_links.yml';
    let text = null;
    if (localProject?.state?.repoDir) text = await fs.readFile(path.join(localProject.state.repoDir, communityFile), 'utf8').catch(() => null);
    if (text === null) {
      let failed = false;
      for (const branch of [...new Set([item.defaultBranch, 'master', 'main'].filter(Boolean))]) {
        const result = await fetchTextWithRetry(`https://raw.githubusercontent.com/${item.github}/${branch}/${communityFile}`);
        if (result.text !== undefined) { text = result.text; break; }
        failed ||= Boolean(result.failed);
      }
      if (text === null) {
        if (failed) console.warn(`Community links unavailable for ${item.name} (GitHub raw kept failing)`);
        return null;
      }
    }
    let links;
    try { links = parseCommunityLinks(text); } catch (error) { console.warn(`Invalid ${communityFile} for ${item.name}: ${error.message}`); return null; }
    // The YAML is authoritative for QQ groups; QQ channels and Discord fall back to
    // the links configured in projects.json (or found in the README) when it lists none.
    const configured = (type, kind) => {
      if (links[kind].length) return;
      links[kind] = (item.communityLinks || []).filter(link => link.type === type && /^https?:\/\//i.test(link.url || ''))
        .filter((link, index, all) => all.findIndex(other => other.url === link.url) === index)
        .map(link => ({ name: type === 'discord' ? 'Discord' : '', url: link.url, number: '' }));
    };
    configured('qq-channel', 'qqChannels');
    configured('discord', 'discord');
    if (!links.qqGroups.length && !links.qqChannels.length && !links.discord.length) return null;
    // Emptiest groups first so visitors join where there is room; unknown counts go last.
    links.qqGroups = (await Promise.all(links.qqGroups.map(addQqGroupInfo)))
      .sort((a, b) => (a.memberCount ?? Infinity) - (b.memberCount ?? Infinity));
    const id = (localProject?.id || item.name).toLowerCase();
    const aliases = uniqueTerms([item.name, item.github.split('/').at(-1), localProject?.name || ''].map(value => value.toLowerCase())).filter(alias => alias !== id);
    return { item, id, aliases, links, communityFile };
  }));
  return results.filter(Boolean);
}

function communityPage(framework, locale, communityProjects) {
  const currentUrl = communityUrl(framework, locale);
  const t = communityCopy[locale.code] || (locale.code.startsWith('zh') ? translateToTraditional(communityCopy['zh-CN']) : communityCopy.en);
  const count = locale.code.startsWith('zh') && !communityCopy[locale.code] ? n => simplifiedToTraditional(communityCopy['zh-CN'].count(n)) : t.count;
  const text = value => locale.autoTranslated ? simplifiedToTraditional(value) : value;
  const asset = file => relativeAssetUrl(framework, currentUrl, `/assets/${file}`);
  const chinese = locale.code.startsWith('zh');
  const entry = (link, index, kind) => {
    const iconFile = kind === 'discord' ? 'discord.svg' : 'qq.svg';
    const name = text(link.name) || (kind === 'discord' ? 'Discord' : kind === 'qqChannels' ? t.channelName : `${t.qqGroups} ${index + 1}`);
    const detail = link.number ? (kind === 'qqGroups' ? `${t.groupNumber} ${link.number}` : link.number) : link.url.replace(/^https?:\/\//i, '').replace(/\/$/, '');
    const order = kind === 'qqGroups' ? `<span class="community-entry-order">${index + 1}</span>` : '';
    const full = Boolean(link.memberCount && link.max && link.memberCount >= link.max);
    const usage = link.memberCount ? `<span class="community-members${full ? ' is-full' : ''}"><span>${escapeHtml(t.members(link.memberCount, link.max))}${full ? ` · ${t.full}` : ''}</span>${link.max ? `<span class="community-meter" aria-hidden="true"><span style="width:${Math.min(100, Math.round(link.memberCount / link.max * 100))}%"></span></span>` : ''}</span>` : '';
    return `<a class="download-source community-entry${full ? ' is-full' : ''}" target="_blank" rel="noopener" href="${escapeHtml(link.url)}">${order}${link.avatar ? `<span class="download-source-icon community-avatar"><img src="${escapeHtml(link.avatar)}" alt="" loading="lazy" referrerpolicy="no-referrer" width="40" height="40"></span>` : `<span class="download-source-icon"><img class="inline-icon" src="${asset(iconFile)}" alt="" aria-hidden="true"></span>`}<span class="download-source-text"><strong>${escapeHtml(name)}</strong><small>${escapeHtml(detail)}</small>${usage}</span><span class="download-source-action">${kind === 'qqGroups' ? t.join : t.open} ↗</span></a>`;
  };
  const group = (kind, links) => links.length ? `<div class="download-source-group community-group community-${kind}"><h3>${t[kind]} <span>· ${escapeHtml(count(links.length))}</span></h3>${kind === 'qqGroups' ? `<p class="community-hint">${[links.length > 1 ? t.groupHint : '', links.some(link => link.memberCount) ? `${t.membersAsOf} ${formatDate(generatedAt, locale.code)}` : ''].filter(Boolean).join(' ')}</p>` : ''}<div class="community-entries">${links.map((link, index) => entry(link, index, kind)).join('')}</div></div>` : '';
  // Simplified Chinese users mostly use QQ; everyone else sees Discord first.
  const order = locale.code === 'zh-CN' ? ['qqGroups', 'qqChannels', 'discord'] : ['discord', 'qqGroups', 'qqChannels'];
  const tabs = communityProjects.map((project, index) => {
    const gameName = localizedGameName(project.item, locale);
    const icon = project.item.iconUrl ? `<img src="${relativeAssetUrl(framework, currentUrl, project.item.iconUrl)}" alt="" width="32" height="32" loading="lazy" decoding="async">` : escapeHtml(project.item.name.slice(0, 2).toUpperCase());
    return `<button class="community-tab" type="button" role="tab" id="community-tab-${project.id}" aria-controls="community-panel-${project.id}" aria-selected="${index === 0}" tabindex="${index === 0 ? 0 : -1}" data-community-tab="${escapeHtml(project.id)}" data-aliases="${escapeHtml(project.aliases.join(' '))}"><span class="community-tab-icon">${icon}</span><span class="community-tab-text"><strong>${escapeHtml(project.item.name)}</strong>${gameName ? `<small>${escapeHtml(gameName)}</small>` : ''}</span></button>`;
  }).join('');
  const panels = communityProjects.map((project, index) => {
    const groups = order.map(kind => group(kind, project.links[kind])).join('');
    return `<section class="community-panel" role="tabpanel" id="community-panel-${project.id}" aria-labelledby="community-tab-${project.id}" data-community-panel="${escapeHtml(project.id)}"${index === 0 ? '' : ' hidden'}>${groups}<p class="community-source"><a class="github-link" href="https://github.com/${project.item.github}/blob/HEAD/${project.communityFile}">${githubIcon(framework, currentUrl)}${t.source} ↗</a></p></section>`;
  }).join('');
  const content = communityProjects.length
    ? `<div class="community-picker"><span class="community-picker-label">${t.chooseProject}</span><div class="community-tabs" role="tablist" aria-label="${t.chooseProject}">${tabs}</div></div>${panels}`
    : `<p class="community-hint">${t.empty}</p>`;
  const body = `<main id="main"><section class="section community-section"><div class="container community-container"><div class="eyebrow">${chinese ? 'QQ · Discord' : 'Discord · QQ'}</div><h1>${t.title}</h1><p class="hero-copy">${t.lead}</p>${content}</div></section></main>`;
  const projectNames = communityProjects.map(project => project.item.name).join(', ');
  const description = `${t.lead}${projectNames ? ` ${projectNames}` : ''}`.slice(0, 155);
  const breadcrumbs = [
    { name: framework.name, url: absolutePageUrl(framework, landingUrl(framework, locale)) },
    { name: t.title, url: absolutePageUrl(framework, currentUrl) }
  ];
  return documentShell({ title: `${t.title} — ${chinese ? 'QQ 群 · Discord' : 'Discord · QQ'} · ${config.site.name}`, description, project: framework, locale, body, destination: 'community', canonical: absolutePageUrl(framework, currentUrl), currentUrl, breadcrumbs });
}

async function generateCommunityPages(communityProjects) {
  const framework = config.projects.find(item => item.type === 'framework');
  if (!framework) return;
  for (const locale of framework.locales) {
    const file = outputPathFromUrl(framework, communityUrl(framework, locale));
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, communityPage(framework, locale, communityProjects));
  }
  console.log(`Community page lists ${communityProjects.length} project(s): ${communityProjects.map(project => project.id).join(', ') || 'none'}`);
}

function navTitleFromMarkdown(content, fallback) {
  const match = content.match(/^#\s+(.+)$/m); return match ? match[1].replace(/[*_`]/g, '') : fallback;
}

async function docsPage(project, locale, page, pages) {
  const { file: sourceFile, markdown } = page;
  const t = localeCopy(locale.code); const title = page.title || navTitleFromMarkdown(markdown, path.basename(sourceFile, '.md'));
  const currentUrl = page.url;
  const rendered = await markdownToHtml(markdown, { project, locale, sourceFile, currentUrl });
  const sidebar = pages.map(page => `<a href="${relativeSiteUrl(project, currentUrl, project, page.url)}"${page.url === currentUrl ? ' class="active" aria-current="page"' : ''}>${escapeHtml(page.title)}</a>`).join('');
  const toc = rendered.headings.map(h => `<a href="#${h.id}" style="margin-left:${(h.depth-2)*10}px">${escapeHtml(h.text)}</a>`).join('');
  const repoRel = posix(path.relative(project.state.repoDir, sourceFile));
  const parent = page.trail?.at(-1);
  const pageHeading = title === locale.label ? t.navDocs : title;
  const isDocsIndex = currentUrl === `${docRoot(project, locale)}/`;
  const body = `<main id="main" class="docs-layout">
    <aside class="docs-sidebar"><div class="docs-sidebar-inner">
      <div class="docs-brand">${projectIcon(project, project, currentUrl, 'docs-brand-icon')}<div><strong>${escapeHtml(project.name)}</strong><small>${escapeHtml(t.navDocs)}</small></div></div>
      <div class="docs-nav-block"><h2>${escapeHtml(t.docsFor)}</h2><nav class="docs-nav" aria-label="${escapeHtml(t.docsFor)}">${sidebar}</nav></div>
    </div></aside>
    <article class="docs-main">
      <nav class="breadcrumb"><a href="${relativeSiteUrl(project, currentUrl, project, landingUrl(project, locale))}">${escapeHtml(project.name)}</a><span aria-hidden="true">/</span><span>${escapeHtml(t.navDocs)}</span>${isDocsIndex ? '' : `<span aria-hidden="true">/</span><span class="breadcrumb-current">${escapeHtml(pageHeading)}</span>`}</nav>
      <div class="markdown-body">${rendered.html}</div>
      <div class="page-meta"><a class="github-link" href="https://github.com/${project.github}/blob/${project.state.commit}/${repoRel}">${githubIcon(project, currentUrl)}<span>${escapeHtml(t.editGithub)}</span><span aria-hidden="true">↗</span></a><span class="page-meta-time"><span class="page-meta-dot" aria-hidden="true"></span>${escapeHtml(t.lastGenerated)}: <time datetime="${generatedAt}">${formatDate(generatedAt, locale.code)}</time></span></div>
    </article>
    <aside class="docs-toc"><div class="docs-toc-inner"><h2>${escapeHtml(t.onPage)}</h2><nav class="toc-list" aria-label="${escapeHtml(t.onPage)}">${toc}</nav></div></aside>
  </main>`;
  const seoTitle = [pageHeading, parent && parent !== title && parent !== pageHeading && parent !== locale.label ? parent : null, project.name, locale.label].filter(Boolean).join(' · ');
  const description = plainTextSummary(markdown, pageHeading, project, locale);
  const alternateUrls = isDocsIndex
    ? project.locales.map(item => ({ code: item.code, href: absolutePageUrl(project, `${docRoot(project, item)}/`) }))
    : null;
  const breadcrumbs = [
    { name: project.name, url: absolutePageUrl(project, landingUrl(project, locale)) },
    { name: t.navDocs, url: absolutePageUrl(project, `${docRoot(project, locale)}/`) },
    ...(isDocsIndex ? [] : [{ name: pageHeading, url: absolutePageUrl(project, currentUrl) }])
  ];
  return documentShell({ title: seoTitle, description, project, locale, body, destination: 'docs', canonical: absolutePageUrl(project, currentUrl), currentUrl, alternateUrls, breadcrumbs });
}

// Sync sources first so the community page data is known before landing pages render.
async function prepareProject(project) {
  project.state = await syncProject(project);
  project.state.mkdocs = await loadMkDocs(project);
  project.locales = addAutomaticTraditionalLocale(discoverLocales(project, project.state.mkdocs));
  project.state.iconUrl = project.siteIcon || (project.icon ? await saveLocalProjectIcon(project) : null);
  const discoveredCommunity = extractCommunity(await collectProjectMarkdown(project));
  project.state.communityLinks = [...(project.communityLinks || []), ...discoveredCommunity]
    .filter((link, index, all) => all.findIndex(other => other.type === link.type && (other.url || other.value || other.label) === (link.url || link.value || link.label)) === index);
}

async function generateProject(project) {
  const meta = await githubMetadata(project, project.state);
  project.state.meta = meta;
  await saveShareImages(project);
  for (const locale of project.locales) {
    const sourceLocale = locale.generatedFrom ? project.locales.find(item => item.code === locale.generatedFrom) : locale;
    const faq = await faqFromMarkdown(project, locale);
    const landing = landingPage(project, locale, meta, faq);
    const landingFile = outputPathFromUrl(project, landingUrl(project, locale));
    await fs.mkdir(path.dirname(landingFile), { recursive: true }); await fs.writeFile(landingFile, landing);

    const pageData = [];
    for (const navPage of project.state.mkdocs.nav) {
      const owner = owningLocale(project, navPage.file);
      const isMkDocsHome = navPage.file === path.join(project.state.mkdocs.docsDir, 'index.md') && !owner;
      if (isMkDocsHome || (owner && owner !== sourceLocale)) continue;
      const sourceMarkdown = await fs.readFile(navPage.file, 'utf8');
      const markdown = locale.autoTranslated ? translateMarkdownToTraditional(sourceMarkdown) : sourceMarkdown;
      pageData.push({ ...navPage, title: locale.autoTranslated ? simplifiedToTraditional(navPage.title) : navPage.title, markdown, url: localDocUrl(project, locale, navPage.file) });
    }
    const indexFile = path.resolve(project.state.repoDir, sourceLocale.source, sourceLocale.index);
    pageData.sort((a, b) => a.file === indexFile ? -1 : b.file === indexFile ? 1 : 0);
    for (const page of pageData) {
      const html = await docsPage(project, locale, page, pageData);
      const file = outputPathFromUrl(project, page.url); await fs.mkdir(path.dirname(file), { recursive: true }); await fs.writeFile(file, html);
    }
  }
  return { id: project.id, commit: project.state.commit, updated: project.state.updated, locales: project.locales.map(locale => locale.code), sponsorUrl: project.state.sponsorUrl, meta };
}

async function writeSharedAssets() {
  await fs.mkdir(path.join(staticDir, 'assets'), { recursive: true });
  await fs.mkdir(path.join(staticDir, 'assets', 'project-icons'), { recursive: true });
  const [rawCss, rawJs, githubSvg, qqSvg, discordSvg, okScriptSvg] = await Promise.all([
    fs.readFile(path.join(root, 'src', 'site.css'), 'utf8'),
    fs.readFile(path.join(root, 'src', 'site.js'), 'utf8'),
    fs.readFile(path.join(root, 'src', 'github-mark.svg'), 'utf8'),
    fs.readFile(path.join(root, 'src', 'qq.svg'), 'utf8'),
    fs.readFile(path.join(root, 'src', 'discord.svg'), 'utf8'),
    fs.readFile(path.join(root, 'src', 'ok-script-icon.svg'), 'utf8')
  ]);
  const css = minifyCss(rawCss);
  const js = minifyJs(rawJs);
  assetHashes.css = contentHash(css);
  assetHashes.js = contentHash(js);
  const faviconSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><defs><linearGradient id="g" x2="1" y2="1"><stop stop-color="#16b6ad"/><stop offset="1" stop-color="#6555ed"/></linearGradient></defs><rect width="64" height="64" rx="18" fill="url(#g)"/><text x="32" y="39" text-anchor="middle" fill="white" font-family="Arial,sans-serif" font-size="20" font-weight="700">OK</text></svg>`;
  const faviconPng = await sharp(Buffer.from(faviconSvg)).resize(32, 32).png({ palette: true, compressionLevel: 9, effort: 10 }).toBuffer();
  await Promise.all([
    fs.writeFile(path.join(staticDir, 'assets', 'site.css'), css),
    fs.writeFile(path.join(staticDir, 'assets', 'site.js'), js),
    fs.writeFile(path.join(staticDir, 'assets', 'github-mark.svg'), minifySvg(githubSvg)),
    fs.writeFile(path.join(staticDir, 'assets', 'qq.svg'), minifySvg(qqSvg)),
    fs.writeFile(path.join(staticDir, 'assets', 'discord.svg'), minifySvg(discordSvg)),
    fs.writeFile(path.join(staticDir, 'assets', 'project-icons', 'ok-script.svg'), minifySvg(okScriptSvg)),
    fs.writeFile(path.join(staticDir, 'assets', 'favicon.svg'), faviconSvg),
    fs.writeFile(path.join(staticDir, 'favicon.ico'), pngToIco(faviconPng, 32))
  ]);
}

async function listHtml(dir) {
  const files = [];
  for (const entry of await fs.readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) files.push(...await listHtml(full)); else if (entry.name.endsWith('.html')) files.push(full);
  } return files;
}

console.log('Syncing project sources…');
await fs.rm(staticDir, { recursive: true, force: true });
await writeSharedAssets();
const [relatedProjects, sponsorLinks] = await Promise.all([
  enrichRelatedProjects(config.relatedProjects),
  githubSponsorLinks(config.projects)
]);
config.relatedProjects = relatedProjects;
const manifestProjects = [];
for (const project of config.projects) {
  await prepareProject(project);
  project.state.sponsorUrl = sponsorLinks.get(project.id);
  const related = config.relatedProjects.find(item => item.github === project.github);
  if (related && project.state.iconUrl) related.iconUrl = project.state.iconUrl;
}
// Community pages belong to the framework landing site; a single application
// project has no shared community directory to load.
config.communityProjects = config.projects.some(project => project.type === 'framework') ? await loadCommunityProjects() : [];
for (const project of config.projects) manifestProjects.push(await generateProject(project));
await generateCommunityPages(config.communityProjects);
const htmlFiles = await listHtml(staticDir);
const projectRoots = config.projects.filter(project => project.outputFolder).map(project => path.resolve(staticDir, project.outputFolder) + path.sep);
const rootSiteOrigin = new URL(config.site.url).origin;
const sitemapEntriesByOrigin = new Map();
for (const project of config.projects) {
  const folder = path.join(staticDir, project.outputFolder || '');
  const projectHtml = project.outputFolder ? await listHtml(folder) : htmlFiles.filter(file => !projectRoots.some(projectRoot => file.startsWith(projectRoot)));
  const urls = projectHtml.map(file => {
    const rel = posix(path.relative(folder, file));
    return rel === 'index.html' ? '/' : `/${rel.replace(/index\.html$/, '')}`;
  });
  const lastModified = (project.state.meta?.updated || project.state.updated || generatedAt).slice(0, 10);
  const entries = urls.map(url => ({ loc: absolutePageUrl(project, url), lastmod: lastModified }));
  const origin = new URL(projectOrigin(project)).origin;
  if (!sitemapEntriesByOrigin.has(origin)) sitemapEntriesByOrigin.set(origin, []);
  sitemapEntriesByOrigin.get(origin).push(...entries);
  if (project.outputFolder) {
    await fs.writeFile(path.join(folder, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${entries.map(({ loc, lastmod }) => `  <url><loc>${escapeHtml(loc)}</loc><lastmod>${lastmod}</lastmod></url>`).join('\n')}\n</urlset>\n`);
    await fs.writeFile(path.join(folder, 'robots.txt'), `User-agent: *\nAllow: /\nSitemap: ${projectOrigin(project)}/sitemap.xml\n`);
  }
}
const rootEntries = sitemapEntriesByOrigin.get(rootSiteOrigin) || [];
await fs.writeFile(path.join(staticDir, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${rootEntries.map(({ loc, lastmod }) => `  <url><loc>${escapeHtml(loc)}</loc><lastmod>${lastmod}</lastmod></url>`).join('\n')}\n</urlset>\n`);
await fs.writeFile(path.join(staticDir, 'robots.txt'), `User-agent: *\nAllow: /\nSitemap: ${config.site.url}/sitemap.xml\n`);
await fs.writeFile(path.join(staticDir, '.nojekyll'), '');
await fs.writeFile(path.join(staticDir, '.generated-manifest.json'), JSON.stringify({ generatedAt, projects: manifestProjects }, null, 2));
console.log(`Generated ${htmlFiles.length} static pages from ${manifestProjects.length} projects.`);
