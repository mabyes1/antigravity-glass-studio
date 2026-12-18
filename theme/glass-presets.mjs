// Curated color palettes & Nano Banana PBR scene metadata for Antigravity Glass Studio.
export const glassPresets = [
  { id: 'antigravity', name: '反重力極光', family: '電青 × 星雲紫', colors: { base: '#0c1322', left: '#26b6d4', right: '#8b5cf6' } },
  { id: 'obsidian', name: '深空黑曜', family: '靜謐星夜藍', colors: { base: '#111622', left: '#4c6ef5', right: '#6c5ce7' } },
  { id: 'solar', name: '日冕晨曦', family: '暖金 × 珊瑚光', colors: { base: '#1c1512', left: '#f59e0b', right: '#e85d75' } },
  { id: 'mist', name: '晨霧奶白', family: '淺杏 × 柔灰藍', colors: { base: '#eef1f6', left: '#9cc7e8', right: '#c7b8ea' } },
  { id: 'jade', name: '翠玉抹茶', family: '青瓷 × 暖米白', colors: { base: '#e5efe9', left: '#6ec4a7', right: '#c9d69c' } },
  { id: 'sakura', name: '夜櫻霓虹', family: '暮紫 × 櫻花粉', colors: { base: '#1c1426', left: '#ec6ea8', right: '#7b68ee' } }
];

export const zeroGScenes = [
  {
    id: 'obsidian-core',
    name: '黑曜奇點',
    file: 'zerog-obsidian.jpg',
    description: '深空黑洞引力環與玄武岩晶柱，星海巨鯨與光鰩在失重空間巡航。',
    preview: 'radial-gradient(circle at 65% 38%, rgba(56,225,255,.45), rgba(124,77,255,.26) 42%, #060916 82%)',
    palette: {
      bgTop: '#060a18',
      bgMid: '#0b1229',
      bgBot: '#040610',
      coreA: [56, 225, 255],
      coreB: [139, 92, 246],
      nebulaA: 'rgba(56,225,255,.14)',
      nebulaB: 'rgba(139,92,246,.12)'
    }
  },
  {
    id: 'celestial-prism',
    name: '極晝稜鏡',
    file: 'zerog-prism.jpg',
    description: '冰藍石英聖殿與玫金折射光霧，優雅安靜的藍寶石深空。',
    preview: 'radial-gradient(circle at 42% 35%, rgba(125,232,255,.48), rgba(244,143,190,.28) 46%, #0b1628 85%)',
    palette: {
      bgTop: '#091526',
      bgMid: '#12213b',
      bgBot: '#070e1c',
      coreA: [132, 235, 255],
      coreB: [244, 143, 190],
      nebulaA: 'rgba(132,235,255,.14)',
      nebulaB: 'rgba(244,143,190,.12)'
    }
  },
  {
    id: 'solar-forge',
    name: '日冕浮爐',
    file: 'zerog-solar.jpg',
    description: '日蝕熔金光弧與懸浮黑曜石環，沉穩的黑金奢華氣氛。',
    preview: 'radial-gradient(circle at 58% 45%, rgba(255,194,77,.46), rgba(236,92,118,.26) 45%, #120b10 85%)',
    palette: {
      bgTop: '#140c10',
      bgMid: '#1f1218',
      bgBot: '#0b060a',
      coreA: [255, 196, 86],
      coreB: [236, 92, 128],
      nebulaA: 'rgba(255,186,74,.14)',
      nebulaB: 'rgba(232,84,126,.12)'
    }
  },
  {
    id: 'emerald-nexus',
    name: '翠玉星門',
    file: 'zerog-emerald.jpg',
    description: '深淵青玉遺跡與懸浮光霧，像深夜的未來植物星殿。',
    preview: 'radial-gradient(circle at 50% 42%, rgba(72,240,185,.44), rgba(45,182,226,.24) 48%, #041317 85%)',
    palette: {
      bgTop: '#041216',
      bgMid: '#072229',
      bgBot: '#030b0f',
      coreA: [72, 240, 185],
      coreB: [56, 198, 240],
      nebulaA: 'rgba(72,240,185,.14)',
      nebulaB: 'rgba(48,186,232,.12)'
    }
  }
];

export const auroraScenes = [
  {
    id: 'polar-cyan',
    name: '極地青光',
    backdropFile: 'aurora-polar.png',
    description: '北歐極夜峽灣與流動極光幕，配細密玻璃微雨。',
    preview: 'linear-gradient(155deg,#04111d 10%,#20c997 48%,#4c6ef5 75%,#050914)',
    palette: {
      skyTop: '#030916',
      skyBot: '#071426',
      ribbons: ['34,230,192', '56,189,248', '139,92,246'],
      bokeh: ['120,240,220', '130,190,255', '196,160,255']
    }
  },
  {
    id: 'cyber-rose',
    name: '東京賽博',
    backdropFile: 'aurora-cyber.png',
    description: '雨夜東京高樓散景與霓虹極光，像高空觀景落地窗。',
    preview: 'linear-gradient(155deg,#12071b 10%,#f06595 48%,#38bdf8 78%,#070914)',
    palette: {
      skyTop: '#0d0618',
      skyBot: '#150d26',
      ribbons: ['244,114,182', '168,85,247', '56,189,248'],
      bokeh: ['255,154,205', '125,211,252', '216,180,254']
    }
  },
  {
    id: 'kyoto-jade',
    name: '京都翠雨',
    backdropFile: 'aurora-kyoto.png',
    description: '深夜竹林水庭與微亮石燈籠，安靜沉穩最耐看。',
    preview: 'linear-gradient(155deg,#061312 10%,#40c9a2 48%,#2b8a9c 78%,#040c0f)',
    palette: {
      skyTop: '#040e10',
      skyBot: '#081c1d',
      ribbons: ['72,218,176', '54,182,196', '164,230,192'],
      bokeh: ['134,239,198', '118,214,226', '214,245,220']
    }
  },
  {
    id: 'solar-dusk',
    name: '日落星嵐',
    backdropFile: 'aurora-solar.png',
    description: '冰島黑沙灘海蝕柱與磁暴黃昏，溫潤琥珀紫光。',
    preview: 'linear-gradient(155deg,#180b12 10%,#f59e0b 45%,#a855f7 78%,#090612)',
    palette: {
      skyTop: '#130812',
      skyBot: '#1c1022',
      ribbons: ['251,191,36', '244,114,182', '147,102,255'],
      bokeh: ['253,210,118', '249,154,196', '186,158,255']
    }
  }
];

export const sakuraScenes = [
  {
    id: 'meguro-night',
    name: '目黑川夜櫻',
    file: 'sakura-meguro.jpg',
    light: false,
    description: '滿屏粉白交錯的東京夜櫻樹海，暖燈籠映在水面上，白字超清晰。',
    preview: 'radial-gradient(ellipse at 50% 20%, rgba(255,182,216,.48), rgba(255,244,248,.22) 45%, #160a18 88%)',
    palette: { bgTop: '#170a19', bgBot: '#09050e', wind: [255, 196, 224] }
  },
  {
    id: 'tokyo-twilight',
    name: '東京暮櫻海',
    file: 'sakura-twilight.jpg',
    light: false,
    description: '藍調黃昏下滿滿粉白吉野櫻花海與遠方東京散景光暈。',
    preview: 'radial-gradient(ellipse at 55% 24%, rgba(249,168,212,.48), rgba(167,139,250,.28) 48%, #130d24 88%)',
    palette: { bgTop: '#140d24', bgBot: '#0b0816', wind: [255, 210, 234] }
  },
  {
    id: 'spring-tunnel',
    name: '新宿春晝櫻',
    file: 'sakura-daylight.jpg',
    light: true,
    description: '白晝滿天粉白櫻花隧道，介面自動切為奶油柔白淺色磨砂玻璃。',
    preview: 'linear-gradient(155deg,#fff5f8 10%,#fbcfe8 52%,#f9a8d4 90%)',
    palette: { bgTop: '#f8e6ee', bgBot: '#eed2df', wind: [232, 121, 174] }
  }
];
