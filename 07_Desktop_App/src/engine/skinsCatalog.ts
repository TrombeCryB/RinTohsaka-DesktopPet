export const ALL_MOTIONS = [
  'idle',
  'observe',
  'think',
  'greeting',
  'arms_crossed',
  'hair_tuck',
  'stretch',
  'yawn',
  'nod',
  'shake_head',
  'sit_edge',
  'desk_sleep',
  'laptop_work',
  'read_notes',
  'check_phone',
  'drink_dr_pepper',
  'zone_out',
  'typing',
  'look_user',
];

export const ALL_PROPS = [
  'dr_pepper',
  'phone',
  'laptop',
  'notebook',
  'headphones',
  'divergence_meter',
  'lab_flask',
] as const;

export type PropId = (typeof ALL_PROPS)[number];

export interface PropDefinition {
  id: PropId;
  nameCn: string;
  imageUrl: string;
  /** Relative position inside pet viewport (0..1) */
  x: number;
  y: number;
  widthPct: number;
  zIndex: number;
  voiceId?: string;
}

export const PROP_CATALOG: PropDefinition[] = [
  {
    id: 'dr_pepper',
    nameCn: 'Dr Pepper 易拉罐',
    imageUrl: './props/prop_dr_pepper.png',
    x: 0.72,
    y: 0.50,
    widthPct: 0.115,
    zIndex: 14,
    voiceId: 'evt_dr_pepper',
  },
  {
    id: 'phone',
    nameCn: '翻盖手机',
    imageUrl: './props/prop_phone.png',
    x: 0.26,
    y: 0.48,
    widthPct: 0.11,
    zIndex: 14,
    voiceId: 'evt_phone_call',
  },
  {
    id: 'laptop',
    nameCn: '笔记本电脑',
    imageUrl: './props/prop_laptop.png',
    x: 0.50,
    y: 0.65,
    widthPct: 0.38,
    zIndex: 16,
  },
  {
    id: 'notebook',
    nameCn: '随身笔记',
    imageUrl: './props/prop_notebook.png',
    x: 0.26,
    y: 0.54,
    widthPct: 0.18,
    zIndex: 13,
  },
  {
    id: 'headphones',
    nameCn: '监听耳机',
    imageUrl: './props/prop_headphones.png',
    x: 0.50,
    y: 0.245,
    widthPct: 0.29,
    zIndex: 12,
  },
  {
    id: 'divergence_meter',
    nameCn: '数字计',
    imageUrl: './props/prop_divergence_meter.png',
    x: 0.50,
    y: 0.90,
    widthPct: 0.48,
    zIndex: 18,
  },
  {
    id: 'lab_flask',
    nameCn: '烧瓶',
    imageUrl: './props/prop_lab_flask.png',
    x: 0.76,
    y: 0.62,
    widthPct: 0.14,
    zIndex: 13,
  },
];
