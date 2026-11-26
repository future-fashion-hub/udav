import { test } from "node:test";
import assert from "node:assert/strict";
import { arenaArt, fitMiniStage, pickerArt, resultArt, sourceWidth, stageHeights, stageTop } from "../native/mini-art.ts";

const layouts = {
  picker: [pickerArt.opponent, ...Object.values(pickerArt.cards), pickerArt.back],
  reaction: Object.values(arenaArt.reaction),
  memory: [...Object.values(arenaArt.memory).filter(rect => rect !== arenaArt.memory.pads), ...arenaArt.memory.pads],
  result: Object.values(resultArt),
};

test("artwork and controls stay inside measured mobile content on short phones and wider screens", () => {
  for (const [width, height] of [[320, 390], [360, 470], [393, 590], [430, 730], [660, 740]]) {
    for (const [page, rects] of Object.entries(layouts)) {
      const scale = fitMiniStage(width, height, page);
      assert.ok(scale > 0);
      for (const [x, y, spriteWidth, spriteHeight] of rects) {
        assert.ok(x >= 0 && y >= stageTop, `${page} starts inside stage`);
        assert.ok(x + spriteWidth <= sourceWidth, `${page} stays inside source width`);
        assert.ok((x + spriteWidth) * scale <= width + .001, `${page} fits the width`);
        assert.ok((y - stageTop + spriteHeight) * scale <= height + .001, `${page} fits above navigation`);
      }
    }
  }
});

test("final result gets its own scale without a resize event and skips invalid measurements", () => {
  const width = 360, height = 420;
  const arenaScale = fitMiniStage(width, height, "reaction");
  const resultScale = fitMiniStage(width, height, "result");
  assert.ok(stageHeights.result * arenaScale > height);
  assert.ok(stageHeights.result * resultScale <= height + .001);
  assert.equal(fitMiniStage(0, height, "picker"), 0);
  assert.equal(fitMiniStage(width, NaN, "result"), 0);
});
