// SPDX-License-Identifier: Apache-2.0
export class FloorPlan {
  constructor(canvas,click){
    this.canvas=canvas;this.ctx=canvas.getContext('2d');
    canvas.addEventListener('click',e=>{
      const r=canvas.getBoundingClientRect();
      const x=(e.clientX-r.left-this.left)/this.zoom,z=(e.clientY-r.top-this.top)/this.zoom;
      const p=[x+this.origin[0],z+this.origin[1]].map(v=>Math.round(v*4)/4);
      if(p.every((v,k)=>v>=this.origin[k]&&v<this.end[k]))click(p);
    });
  }
  draw(world,paths,selection){
    const {canvas,ctx}=this,{grid,spawn,exit,relays}=world.scene;
    const rect=canvas.getBoundingClientRect(),dpr=Math.min(devicePixelRatio||1,2);
    canvas.width=Math.max(1,Math.round(rect.width*dpr));canvas.height=Math.max(1,Math.round(rect.height*dpr));
    ctx.setTransform(dpr,0,0,dpr,0,0);
    const [w,h]=grid.size.map(n=>n*grid.cell);
    this.origin=grid.origin;this.end=grid.origin.map((x,i)=>x+grid.size[i]*grid.cell);
    this.zoom=Math.max(.01,Math.min((rect.width-22)/w,(rect.height-22)/h));
    this.left=(rect.width-w*this.zoom)/2;this.top=(rect.height-h*this.zoom)/2;
    const x=v=>this.left+(v-grid.origin[0])*this.zoom,z=v=>this.top+(v-grid.origin[1])*this.zoom;
    ctx.fillStyle='#152226';ctx.fillRect(this.left,this.top,w*this.zoom,h*this.zoom);
    ctx.strokeStyle='#324146';ctx.lineWidth=1;ctx.beginPath();
    for(let i=0;i<=grid.size[0];i++){const px=this.left+i*grid.cell*this.zoom;ctx.moveTo(px,this.top);ctx.lineTo(px,this.top+h*this.zoom);}
    for(let j=0;j<=grid.size[1];j++){const pz=this.top+j*grid.cell*this.zoom;ctx.moveTo(this.left,pz);ctx.lineTo(this.left+w*this.zoom,pz);}
    ctx.stroke();
    for(const b of world.boxes){
      if(b.max[1]<=0)continue;
      ctx.fillStyle='rgb('+b.color.map(v=>Math.round(v*255)).join(' ')+(b.min[1]>=1.8?' / .32)':' / .85)');
      ctx.fillRect(x(b.min[0]),z(b.min[2]),b.size[0]*this.zoom,b.size[2]*this.zoom);
    }
    ctx.strokeStyle='#8cddd0';ctx.setLineDash([3,4]);ctx.beginPath();
    for(const path of paths)path.forEach(([px,pz],i)=>i?ctx.lineTo(x(px),z(pz)):ctx.moveTo(x(px),z(pz)));
    ctx.stroke();ctx.setLineDash([]);
    const dot=(p,c,r)=>{ctx.fillStyle=c;ctx.fillRect(x(p[0])-r,z(p[1])-r,r*2,r*2);};
    for(const i of world.scene.instances){
      const p=[i.at[0],i.at[2]];dot(p,'#a1b5c1',2);
      if(i.id===selection){ctx.strokeStyle='#fff';ctx.strokeRect(x(p[0])-6,z(p[1])-6,12,12);}
    }
    relays.forEach(p=>dot(p,'#ffa778',4));dot(exit,'#67e9a7',5);dot(spawn,'#9acfff',5);
  }
}
