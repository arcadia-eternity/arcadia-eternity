// Each transparent icon is drawn on the same 48 × 48 canvas as the inventory art.
type Layer = readonly [color: string, path: string]
type Illustration = { palette: readonly [light: string, dark: string]; layers: readonly Layer[] }

export const relicIllustrations = {
  'medical-amp': {
    palette: ['#adffe3', '#238f88'],
    layers: [
      ['#496580', 'M6 14 16 6h20l7 8v22l-8 7H13l-7-8Z'],
      ['paint', 'M8 15 15 9h20l5 6v18l-7 6H14l-6-6Z'],
      ['#235969', 'M17 14h14l5 5v11l-5 5H17l-5-5V19Z'],
      ['#d4fff2', 'M21 17h6v5h5v6h-5v5h-6v-5h-5v-6h5Z'],
      ['#98e6ee', 'M4 20h6v9H4ZM38 20h6v9h-6Z'],
    ],
  },
  flywheel: {
    palette: ['#e3c9ff', '#6542b6'],
    layers: [
      ['#515176', 'M7 12 16 6h17l9 9v20l-9 7H14l-8-8Z'],
      ['paint', 'M9 14 17 8h14l8 8v16l-8 7H15l-6-6Z'],
      ['#342a63', 'M24 12a12 12 0 1 0 0 24 12 12 0 0 0 0-24Z'],
      ['#bcf7ff', 'M24 13l5 3-2 7 8 1 0 5-9 0-3 7-5-3 3-7-8-4 3-4 7 3Z'],
      ['#eae0ff', 'M24 21a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z'],
    ],
  },
  'bare-ring': {
    palette: ['#ffeca6', '#ae8149'],
    layers: [
      [
        '#715039',
        'M12 9c8-4 20 0 26 9s6 21-2 24c-8 4-20 0-26-9S4 13 12 9Zm5 8c-3 2-2 7 2 12s9 7 12 5c3-2 2-8-2-13s-9-6-12-4Z',
      ],
      [
        'paint',
        'M11 6c8-4 20 0 26 9s6 21-2 24c-8 4-20 0-26-9S3 10 11 6Zm6 8c-4 2-3 8 1 13s10 8 13 5c4-2 3-8-1-13s-10-8-13-5Z',
      ],
      ['#fff0c0', 'M10 13c2-5 10-6 15-3l-5 2c-4-1-8 1-10 4Z'],
    ],
  },
  'emblem-hammer': {
    palette: ['#ffe3a0', '#c07934'],
    layers: [
      ['#834544', 'M22 20 38 35q3 5-3 8L17 26Z'],
      ['#f3a46c', 'M25 24l9 8-4 4-10-9Z'],
      ['#896655', 'M6 16 17 5l13 2 6 8-10 12-13-2Z'],
      ['paint', 'M5 15 16 4l11 2 4 7-10 12-10-3Z'],
      ['#fff0b7', 'M8 15l9-9 7 1-9 10Z'],
      ['#8ce7f5', 'M19 12l5 1-1 5-5 1-2-3Z'],
    ],
  },
  resonator: {
    palette: ['#f2c0ff', '#8943b2'],
    layers: [
      ['#483d6c', 'M10 35 17 30h14l7 5v7H10Z'],
      ['paint', 'M7 10 14 7l8 13-4 3L10 17ZM41 10 34 7l-8 13 4 3 8-6Z'],
      ['#875dce', 'M11 13 6 19l4 10 8 4 5-6-7-4-2-6ZM37 13l5 6-4 10-8 4-5-6 7-4 2-6Z'],
      ['#b6fcff', 'M24 10l8 12-8 12-8-12Z'],
      ['#eaffff', 'M24 12l1 10-7 2Z'],
      ['paint', 'M12 35h24v4H12Z'],
    ],
  },
  duplicator: {
    palette: ['#e3bfff', '#654ac4'],
    layers: [
      ['#403766', 'M4 23 18 15l26 9v12l-14 8L4 34Z'],
      ['paint', 'M4 22l15-8 25 9-14 9Z'],
      ['#7854a7', 'M30 32l14-9v12l-14 8Z'],
      ['#8f86ce', 'M8 26l19 7v4L8 30Z'],
      ['#adf5ff', 'M14 14l6-10 5 10-6 7ZM26 18l6-9 6 10-6 8Z'],
      ['#effcff', 'M18 11l2-4 1 5ZM30 15l2-4 2 5Z'],
    ],
  },
  'effort-amplifier': {
    palette: ['#d9ffb7', '#549560'],
    layers: [
      ['#456b64', 'M6 13 13 7h24l6 7v21l-7 7H12l-6-7Z'],
      ['paint', 'M8 13l6-4h22l4 6v19l-5 5H13l-5-5Z'],
      ['#30505f', 'M12 14h22v18H12Z'],
      ['#afffd3', 'M15 27h3v3h-3ZM20 23h3v7h-3ZM25 21h3v9h-3ZM30 17h2v13h-2Z'],
      ['#eeffd4', 'M12 35h16v2H12Z'],
    ],
  },
  'emblem-sensor': {
    palette: ['#fbd6ff', '#b75d97'],
    layers: [
      ['#615170', 'M10 31 22 26l16 4 4 7-6 6H13l-6-6Z'],
      ['paint', 'M8 33l10-5 18 2 5 6-6 4H13Z'],
      ['#9160b3', 'M11 12l13-8 13 8v13l-13 8-13-8Z'],
      ['#e5aef5', 'M24 6l11 7-11 8-11-8Z'],
      ['#ffd9ff', 'M24 10l5 4-5 11-5-11Z'],
      ['#7ce5ed', 'M14 34h6v2h-6ZM27 34h6v2h-6Z'],
    ],
  },
  radar: {
    palette: ['#bdf5a7', '#4b9479'],
    layers: [
      ['#445668', 'M13 33h9l4-11 5 2-4 10h9l5 6-5 3H12l-5-4Z'],
      ['paint', 'M12 36h23l3 4H9Z'],
      ['#69828d', 'M5 12q4 13 16 16 12 3 20-7L21 22Z'],
      ['paint', 'M5 12q8-8 22-6 12 2 14 15-8 7-21 3Q9 21 5 12Z'],
      ['#dafecc', 'M9 13q8-6 18-4 9 1 11 9-13 7-29-5Z'],
      ['#6fb6c3', 'M23 15l9-9 3 3-10 8Z'],
      ['#8cf6d7', 'M34 4l4 2v4l-5 1-3-3Z'],
    ],
  },
  scanner: {
    palette: ['#c8f7ff', '#557eae'],
    layers: [
      ['#425673', 'M10 12 20 5l17 3 6 10-4 13-9 4-3 9-9-1-2-12-8-4Z'],
      ['paint', 'M10 12l9-6 17 3 5 9-4 11-16 3-11-6Z'],
      ['#26465f', 'M14 14l7-5 14 3 3 7-3 6-13 3-8-5Z'],
      ['#9affdf', 'M17 18l5-4 11 2 1 4-11 4-5-2Z'],
      ['#77b1e9', 'M20 32l9 1-3 8h-6Z'],
    ],
  },
  potential: {
    palette: ['#ffddfe', '#9c64c4'],
    layers: [
      ['#635277', 'M16 27h16l5 9-4 7H15l-4-7Z'],
      ['paint', 'M10 15C10 2 38 2 38 15c0 9-6 11-8 16H18c-2-5-8-7-8-16Z'],
      ['#fff0b0', 'M24 9l2 7 8 2-8 2-2 7-2-7-7-2 7-2Z'],
      ['#ddabe7', 'M14 33h20v4H14ZM17 39h14v3H17Z'],
    ],
  },
  dew: {
    palette: ['#d9ffff', '#3297cc'],
    layers: [
      ['#397b82', 'M5 32c11-5 22-5 38 1-6 10-26 13-38-1Z'],
      ['#83d7ad', 'M5 32c13 1 27-2 38 1-9 8-25 9-38-1Z'],
      ['paint', 'M24 4c3 6 13 16 13 24a13 13 0 0 1-26 0C11 21 21 12 24 4Z'],
      ['#edffff', 'M17 24c0 5 2 7 6 8-5 2-9-2-8-6Z'],
      ['#a8f9ff', 'M29 16l4 7-6-1Z'],
    ],
  },
  baton: {
    palette: ['#ffcd9e', '#ce5a65'],
    layers: [
      ['#744653', 'M7 29 29 7q4-4 9 0l4 4q4 5 0 9L20 42q-4 3-9-1l-4-4q-3-4 0-8Z'],
      ['paint', 'M7 28 29 6q4-4 9 0l3 4q4 4 0 8L19 40q-4 3-9-1l-3-3q-3-4 0-8Z'],
      ['#ffe6bd', 'M12 24l5-5 9 9-5 5ZM25 12l4-4 9 9-4 4Z'],
      ['#fff0e2', 'M18 18l7-7 2 2-7 7Z'],
    ],
  },
  extension: {
    palette: ['#ffdf9b', '#b8754d'],
    layers: [
      ['#835766', 'M7 11 34 6l8 7v26l-27 5-8-7Z'],
      ['paint', 'M7 10l26-4 7 6-25 5Z M15 17l25-5v26l-25 5Z'],
      ['#635262', 'M18 19l19-4v9l-19 4ZM18 30l19-4v9l-19 4Z'],
      ['#c4edfa', 'M20 21l6-1v5l-6 1ZM30 28l5-1v7l-5 1Z'],
      ['#ffac8f', 'M28 18l6-1v6l-6 1ZM21 30l6-1v7l-6 1Z'],
    ],
  },
  'coin-bell': {
    palette: ['#fff497', '#d88829'],
    layers: [
      ['#cf903c', 'M24 5a5 5 0 1 0 0 10 5 5 0 0 0 0-10Z'],
      ['paint', 'M12 22c0-14 24-14 24 0 0 6 2 10 6 14-12 5-24 5-36 0 4-4 6-8 6-14Z'],
      ['#ffe799', 'M15 21c1-6 4-9 9-9l-4 3-2 10Z'],
      ['#a66431', 'M8 36c9-4 24-4 32 0-7 8-25 8-32 0Z'],
      ['#fff1a2', 'M24 34a4 4 0 1 0 0 8 4 4 0 0 0 0-8Z'],
      ['#e9a742', 'M24 18l2 4 4 2-4 2-2 4-2-4-4-2 4-2Z'],
    ],
  },
  'treasure-bowl': {
    palette: ['#fff3a6', '#c38334'],
    layers: [
      ['#e6a73e', 'M8 20l2-8 9 1 6-7 7 6 7-1 3 10Z'],
      ['#ffe99b', 'M12 14l7 1-2 5-8 1ZM24 10l5 3-3 7-7-1ZM33 14l5-1 2 7-7 1Z'],
      ['#a16c3b', 'M17 36h14l5 5q-12 5-24 0Z'],
      ['paint', 'M5 21q18-5 38 0c-2 11-7 19-19 20C12 40 7 32 5 21Z'],
      ['#ffe89d', 'M8 22q16-3 32 0l-1 3q-15 3-30 0Z'],
      ['#fff3bb', 'M11 28l4 1 3 7q-6-2-7-8Z'],
    ],
  },
  incubator: {
    palette: ['#b5ffe8', '#529d9f'],
    layers: [
      ['#416777', 'M10 34 15 29h18l5 5 3 6-6 4H13l-6-4Z'],
      ['#98e3e3', 'M12 31V20C12 7 17 4 24 4s12 3 12 16v11Z'],
      ['#d6fff6', 'M24 11c5 0 9 8 9 13a9 9 0 0 1-18 0c0-5 4-13 9-13Z'],
      ['#78c6bd', 'M18 22l5-3 5 1 2 3-6 2-5-1Z'],
      ['paint', 'M10 33h28l2 6-5 3H13l-5-3Z'],
      ['#b9ffee', 'M18 36h12v3H18Z'],
    ],
  },
} as const satisfies Record<string, Illustration>

export type RelicIllustration = keyof typeof relicIllustrations
