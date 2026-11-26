// Crop approved artwork inside live controls. Coordinates are source pixels.
export type Rect = readonly [x: number, y: number, width: number, height: number];
export const sourceWidth = 852;
export const sourceHeight = 1846;
export const stageTop = 302;
export type ArtPage = "picker" | "reaction" | "memory" | "result";
export const stageHeights = { picker: 1310, reaction: 1310, memory: 1364, result: 1377 } as const;

export const resultArt = {
  win: [38, 346, 788, 140],
  heading: [28, 350, 796, 133],
  headingPosition: [28, 330, 796, 133],
  mode: [245, 483, 367, 92],
  burst: [22, 572, 811, 654],
  you: [26, 1216, 251, 169],
  rival: [534, 1241, 278, 140],
  score: [274, 1254, 257, 118],
  replay: [37, 1423, 785, 168],
  back: [263, 1609, 325, 60],
  backLabel: [263, 1609, 325, 45],
  backWave: [260, 1576, 338, 18],
} as const;

export const pickerArt = {
  opponent: [130, 339, 582, 159],
  cards: {
    shake: [27, 539, 802, 302],
    reaction: [27, 854, 802, 299],
    memory: [27, 1165, 802, 299],
  },
  back: [258, 1527, 338, 66],
} as const;

export const arenaArt = {
  reaction: {
    youAvatar: [27, 383, 171, 184],
    rivalAvatar: [526, 410, 146, 155],
    versus: [340, 414, 167, 154],
    youName: [207, 434, 107, 49],
    rivalName: [678, 432, 137, 49],
    youScore: [200, 487, 111, 72],
    rivalScore: [685, 487, 111, 72],
    status: [258, 650, 338, 85],
    target: [157, 802, 539, 570],
    exit: [275, 1518, 305, 69],
  },
  memory: {
    youAvatar: [27, 371, 147, 157],
    rivalAvatar: [533, 398, 130, 130],
    versus: [358, 398, 140, 127],
    youName: [191, 415, 117, 47],
    rivalName: [683, 414, 132, 47],
    youScore: [180, 463, 151, 59],
    rivalScore: [670, 463, 150, 59],
    status: [247, 606, 360, 87],
    exit: [275, 1615, 305, 49],
    pads: [
      [72, 771, 350, 314], [428, 771, 352, 314],
      [71, 1090, 351, 315], [428, 1090, 352, 315],
    ],
  },
} as const;

export function fitMiniStage(width: number, height: number, page: ArtPage) {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) return 0;
  return Math.min(width / sourceWidth, height / stageHeights[page]);
}

export function miniStatusSize(message: string, rect: Rect, maximum: number) {
  // Long round results share the same badge as short prompts and must stay inside it.
  return Math.min(maximum, (rect[2] - 34) / Math.max(1, message.length * .68));
}
