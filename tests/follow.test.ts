import { test } from 'node:test';
import assert from 'node:assert/strict';
import { followChartRow } from '../client/src/chart-follow.ts';
import type { ScrollElement } from '../client/src/chart-follow.ts';
function element(rect: {top:number;left:number;width:number;height:number}, top=0, left=0) {
  const calls: ScrollToOptions[]=[];
  const node: ScrollElement={scrollTop:top,scrollLeft:left,clientHeight:rect.height,clientWidth:rect.width,getBoundingClientRect:()=>rect,scrollTo(options){calls.push(options);if(typeof options.top==='number')node.scrollTop=options.top;if(typeof options.left==='number')node.scrollLeft=options.left;}};
  return {node,calls};
}
test('follow scrolls the correct nested viewport and centers a measure outside the horizontal window',()=>{
 const v=element({top:100,left:0,width:600,height:300});const row=element({top:500,left:0,width:900,height:160});const inner=element({top:500,left:50,width:300,height:160});const measure=element({top:500,left:400,width:100,height:160});
 followChartRow(v.node,row.node,inner.node,measure.node);assert.equal(v.node.scrollTop,384);assert.equal(inner.node.scrollLeft,250);
});
test('follow leaves a visible measure in place instead of starting repeated scroll animations',()=>{
 const v=element({top:100,left:0,width:600,height:300});const row=element({top:140,left:0,width:600,height:140});const inner=element({top:140,left:50,width:300,height:140});const measure=element({top:140,left:90,width:100,height:140});
 followChartRow(v.node,row.node,inner.node,measure.node);assert.equal(v.calls.length,0);assert.equal(inner.calls.length,0);
});
test('following an oversized conductor page preserves the chosen staff until a new page starts',()=>{
 const v=element({top:100,left:0,width:600,height:300},400);const row=element({top:-300,left:0,width:600,height:1000});const inner=element({top:-300,left:50,width:300,height:1000});const measure=element({top:-300,left:90,width:100,height:1000});
 followChartRow(v.node,row.node,inner.node,measure.node);assert.equal(v.node.scrollTop,400);
 row.node.getBoundingClientRect=()=>({top:800,left:0,width:600,height:1000});followChartRow(v.node,row.node,inner.node,measure.node);assert.equal(v.node.scrollTop,1084);
});
test('follow supports elements without the scrollTo convenience method',()=>{
 const v=element({top:100,left:0,width:600,height:300});const row=element({top:500,left:0,width:900,height:160});const inner=element({top:500,left:50,width:300,height:160});const measure=element({top:500,left:400,width:100,height:160});
 delete v.node.scrollTo;delete inner.node.scrollTo;followChartRow(v.node,row.node,inner.node,measure.node);assert.equal(v.node.scrollTop,384);assert.equal(inner.node.scrollLeft,250);
});
