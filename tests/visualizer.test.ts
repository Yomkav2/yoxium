import { test, expect } from "bun:test";
import { drawVisualizerFrame } from "../src/lib/visualizerRender";
function frame(width: number, height: number, position: "edges" | "left" | "right") {
  const rects: number[][] = [];
  let depth = 0, clips = 0;
  const ctx = { save(){depth++},restore(){depth--},beginPath(){},moveTo(){},lineTo(){},closePath(){},clip(){clips++},fillRect(...rect: number[]){rects.push(rect)} };
  drawVisualizerFrame(ctx as unknown as CanvasRenderingContext2D,width,height,1,new Uint8Array(128).fill(255),[],{style:"bars",position,size:2,color:"accent",accentColor:"#e12d2d",neon:false},0);
  return { rects, depth, clips };
}
test("perimeter paints both sides and prevents neighboring edges from overlapping", () => {
  const {rects,depth,clips} = frame(1908,1074,"edges");
  expect(rects.some(([x,,width])=>x > 1908/2 && Math.abs(x+width-1908)<.01)).toBe(true);
  expect(rects.some(([x,,,height])=>x === 0 && height < 1074/10)).toBe(true);
  expect(clips).toBe(4); expect(depth).toBe(0);
  for(const [x,y,w,h] of rects){expect(x).toBeGreaterThanOrEqual(0);expect(y).toBeGreaterThanOrEqual(0);expect(x+w).toBeLessThanOrEqual(1908+.01);expect(y+h).toBeLessThanOrEqual(1074+.01);}
});
test("vertical bars fit tall, wide and tiny windows at maximum size", () => {
  for(const [w,h] of [[1908,1074],[300,900],[600,36]]) for(const position of ["left","right"] as const){
    const {rects,depth} = frame(w,h,position);
    expect(depth).toBe(0);
    for(const [x,y,width,height] of rects){expect(y+height).toBeLessThanOrEqual(h+.01);expect(x+width).toBeLessThanOrEqual(w+.01);}
    expect(Math.max(...rects.map(([,y,,height])=>y+height))).toBeGreaterThan(h*.9);
  }
});
