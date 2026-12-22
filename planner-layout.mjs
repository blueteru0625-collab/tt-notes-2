// Shared logical geometry for alternate planner views. The paper stays 1600 × 1120,
// independent of viewport width so the same ink coordinates survive device changes.
const DAY=86400000,JST=32400000;
export const axisWidth=1600,axisHeight=1120;
export function axisLayout(v){
 const {t,days,work,noMemo}=v,axis=v.axis==='h'?'h':'v',w=axisWidth,h=axisHeight;
 const boxes=[],left=24,right=1576,top=140,bottom=1080;
 const fraction=noMemo?0:Math.min(.7,Math.max(.1,(v.memoPercent||40)/100));
 if(v.two){
  const child=axisLayout({...v,two:false,days:work?5:7,noMemo:true});
  const result=[];
  for(let k=0;k<2;k++){
   const sx=axis==='v'?.49:1,sy=axis==='h'?.49:1,dx=axis==='v'?k*800:0,dy=axis==='h'?k*480:0;
   const rect=r=>({...r,x:24+(r.x-24)*sx+dx,y:140+(r.y-140)*sy+dy,w:r.w*sx,h:r.h*sy});
   for(const b of child.boxes){
    const r={...rect(b),j:b.j+k*7,schedule:b.schedule&&rect(b.schedule),all:b.all&&rect(b.all),columns:b.columns?.map(rect),memo:null,week:k};
    if(axis==='v'&&r.kind==='bands'){
     // Give the date and all-day gutter a real width in each half of the spread.
     const gutter=75,unit=(r.w-gutter)/2.6;
     r.columns=r.columns.map((z,i)=>({...z,x:r.x+gutter+unit*i,y:r.y+4,w:unit*(i===2?.6:1)-3,h:r.h-8}));
     r.all={x:r.x+5,y:r.y+58,w:gutter-11,h:Math.max(10,r.h-62)};
    }
    if(axis==='h'){
     // Keep unscaled date and all-day headers, shrinking only the time grid.
     if(r.kind==='timeline'){r.all.y=r.y+25;r.all.h=34;r.schedule.y=r.y+62;r.schedule.h=r.h-62;}
     else if(r.kind==='list'){r.schedule.y=r.y+28;r.schedule.h=r.h-31;}
    }
    result.push(r);
   }
  }
  return {w,h,boxes:result,axis,hit(x,y){return result.find(b=>x>=b.x&&x<b.x+b.w&&y>=b.y&&y<b.y+b.h)?.j}};
 }
 const memo=(x,y,w,h)=>({x:x+7,y:y+23,w:w-14,h:Math.max(12,h-25),lines:Math.max(1,Math.floor((h-25)/27))});
 const list=(j,x,y,w,h)=>{
  const sh=h*(1-fraction);
  boxes.push({j,x,y,w,h,kind:'list',schedule:{x:x+5,y:y+27,w:w-10,h:Math.max(10,sh-30)},memo:noMemo?null:memo(x,y+sh,w,h-sh)});
 };
 if(t[0]==='M'&&axis==='h'){
  const offset=v.offset||0,rows=Math.ceil((offset+days)/7),cw=(right-left)/7,rh=(bottom-top)/rows;
  for(let j=0;j<days;j++){const k=j+offset;list(j,left+(k%7)*cw,top+Math.floor(k/7)*rh,cw,rh)}
 }else if(t[0]==='M'){
  const rh=(bottom-top)/days,split=noMemo?right:Math.round(right-(right-left)*fraction);
  for(let j=0;j<days;j++){
   const y=top+j*rh;
   boxes.push({j,x:left,y,w:right-left,h:rh,kind:'rowlist',schedule:{x:125,y:y+2,w:split-132,h:rh-4},memo:noMemo?null:{x:split+8,y:y+2,w:right-split-15,h:rh-4,lines:1}});
  }
 }else if(axis==='h'){
  const start=t==='W1'||t==='T1'||t==='D1'?360:480,stop=t==='W1'||t==='T1'||t==='D1'?1320:1260;
  const shared=t[0]==='W'&&!work&&days===7,cols=shared?6:days,cw=(right-80)/cols,sh=bottom-(bottom-top)*fraction;
  for(let j=0;j<days;j++){
   if(shared&&j>=5){const y=top+(j-5)*(bottom-top)/2;list(j,80+5*cw,y,cw,(bottom-top)/2);continue}
   const x=80+j*cw;
   boxes.push({j,x,y:top,w:cw,h:bottom-top,kind:'timeline',timeStart:start,timeStop:stop,
    all:{x:x+4,y:top+31,w:cw-8,h:42},schedule:{x:x+4,y:top+76,w:cw-8,h:sh-top-76},
    memo:noMemo?null:memo(x,sh,cw,bottom-sh)});
  }
 }else{
  const shared=t[0]==='W'&&!work&&days===7,rows=shared?6:days,rh=(bottom-top)/rows,split=noMemo?right:Math.round(right-(right-left)*fraction);
  const start=t==='W1'||t==='T1'||t==='D1'?360:480,stop=t==='W1'||t==='T1'||t==='D1'?1320:1260;
  for(let j=0;j<days;j++){
   if(shared&&j>=5){
    const x=left+(j-5)*(right-left)/2;
    list(j,x,top+5*rh,(right-left)/2,rh);continue
   }
   const y=top+j*rh;
   const unit=(split-90)/2.6;
   const columns=[unit,unit,unit*.6].map((cw,k)=>({x:90+unit*k,y:y+10,w:cw-3,h:rh-15,start:start+(stop-start)*k/2.6,stop:start+(stop-start)*(k+(k===2?.6:1))/2.6}));
   boxes.push({j,x:left,y,w:right-left,h:rh,kind:'bands',columns,all:{x:29,y:y+55,w:57,h:Math.max(10,rh-58)},memo:noMemo?null:{x:split+8,y:y+23,w:right-split-15,h:rh-26,lines:Math.max(1,Math.floor((rh-26)/27))}});
  }
 }
 return {w,h,boxes,axis,hit(x,y){return boxes.find(b=>x>=b.x&&x<b.x+b.w&&y>=b.y&&y<b.y+b.h)?.j}};
}
export function drawAxis(c,v){
 const l=axisLayout(v);c.width=l.w*2;c.height=l.h*2;
 const ctx=c.getContext('2d');ctx.scale(2,2);
 const navy='#203a54',muted='#57738d',line='#c7d5de',twoVertical=v.two&&l.axis==='v';
 const R=(x,y,w,h,color)=>{ctx.fillStyle=color;ctx.fillRect(x,y,w,h)},L=(x,y,x2,y2,color=line)=>{ctx.strokeStyle=color;ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x2,y2);ctx.stroke()},F=(x,y,s,size=17,color=navy,weight=400)=>{ctx.fillStyle=color;ctx.font=weight+' '+size+'px sans-serif';ctx.fillText(s,x,y)};
 const first=new Date(v.first+JST),last=new Date(v.first+JST+(v.days-1)*DAY),fmt=d=>d.toISOString().slice(0,10),title={M1:'月間',W8:'週間',W1:'週間',T1:'3日',D1:'1日'}[v.t]||'手帳';
 R(0,0,l.w,l.h,'#fffefa');
 F(28,42,'TT / NOTES 2',16,muted,600);F(28,86,v.fullMonth?new Date(v.monthFirst+JST).toISOString().slice(0,7).replace('-','年 ')+'月':fmt(first)+(v.days>1?'  —  '+fmt(last):''),30,navy,700);
 F(28,twoVertical?105:115,title+(v.two?'（2週）':'')+'   '+(l.axis==='h'?'日付を横に表示':'日付を縦に表示'),17,muted);
 if(twoVertical){
  for(const week of [0,1]){
   const b=l.boxes.find(b=>b.week===week&&b.kind==='bands');
   if(!b)continue;
   R(b.x,112,b.w,28,'#dbe9f3');
   F(b.x+8,132,'日付',17,navy,700);
   for(const [i,z] of b.columns.entries()){
    L(z.x-2,112,z.x-2,140,'#91adbf');
    const label=['午前','午後','夜'][i],time=['08–13','13–18','18–21'][i];
    F(z.x+7,132,label+' '+time,17,navy,700);
   }
   L(b.x,140,b.x+b.w,140,'#7898ad');
  }
 }
 for(const b of l.boxes){
  const a=new Date(v.first+JST+b.j*DAY),wd=(a.getUTCDay()+6)%7,label=(a.getUTCMonth()+1)+'/'+a.getUTCDate()+' '+ '月火水木金土日'[wd],col=wd===5?'#2875ac':wd===6?'#b54b51':navy;
  const outside=v.fullMonth&&a.getUTCMonth()!==new Date(v.monthFirst+JST).getUTCMonth();
  if(outside)R(b.x,b.y,b.w,b.h,'#edf0f2');else if(wd>=5)R(b.x,b.y,b.w,b.h,wd===5?'#f1f7fc':'#fff3ef');
  if(twoVertical){
   if(b.kind==='bands'){
    if(b.j%7%2===1)R(b.x,b.y,b.w,b.h,'#f7fafc');
    R(b.x,b.y,b.columns[0].x-b.x-2,b.h,'#eaf1f6');
   }
   // The date boundary remains visible at phone/tablet scale (not just a hairline).
   R(b.x,b.y,b.w,2.5,'#8ba7ba');R(b.x,b.y+b.h-2,b.w,2,'#8ba7ba');
   R(b.x,b.y,1.5,b.h,'#9db4c5');R(b.x+b.w-1.5,b.y,1.5,b.h,'#9db4c5');
  }else{
   L(b.x,b.y,b.x+b.w,b.y,'#91aab9');L(b.x,b.y,b.x,b.y+b.h,'#91aab9');L(b.x+b.w,b.y,b.x+b.w,b.y+b.h,'#91aab9');L(b.x,b.y+b.h,b.x+b.w,b.y+b.h,'#91aab9');
  }
  if(b.kind==='rowlist')F(b.x+6,b.y+20,label,17,col,700);
  else if(b.kind==='bands'){
   const date=(a.getUTCMonth()+1)+'/'+a.getUTCDate(),small=twoVertical?23:v.two?12:19;
   F(b.x+(twoVertical?6:3),b.y+(twoVertical?27:17),date,small,col,700);
   F(b.x+(twoVertical?6:3),b.y+(twoVertical?48:34),'月火水木金土日'[wd],twoVertical?19:v.two?12:16,col,700);
  }else F(b.x+7,b.y+Math.min(20,b.h*.4),label,Math.min(twoVertical?23:19,b.w/5,b.h*.27),outside?'#778996':col,700);
  if(b.kind==='timeline'){
   const z=b.schedule;
   R(b.all.x,b.all.y,b.all.w,b.all.h,'#edf4ef');F(b.all.x+4,b.all.y+14,'終日',13,muted);
   for(let m=b.timeStart;m<=b.timeStop;m+=60){const y=z.y+(m-b.timeStart)*z.h/(b.timeStop-b.timeStart);L(b.x,y,b.x+b.w,y,m%120===0?'#b8cad5':line);if(b.j===0||v.two&&b.j===7)F(30,y+4,String(Math.floor(m/60)).padStart(2,'0')+':00',15,muted)}
  }else if(b.kind==='bands'){
   for(const [k,z] of b.columns.entries()){
    L(z.x-2,b.y,z.x-2,b.y+b.h,'#a8bfcd');if(!twoVertical)F(z.x+3,b.y+13,['午前','午後','夜'][k],13,muted,700);
    for(let r=1;r<4;r++)L(z.x,z.y+z.h*r/4,z.x+z.w,z.y+z.h*r/4,'#dce6ec');
   }
  }
  if(b.memo){const m=b.memo,mid=b.kind==='rowlist'?m.x-8:b.kind==='bands'?m.x-8:m.y-23;
   if(b.kind==='rowlist'||b.kind==='bands'){R(mid,b.y,5,b.h,'#e6ecef');if(b.kind==='bands')F(m.x,b.y+17,'メモ',14,muted,700)}
   else{L(b.x,mid,b.x+b.w,mid,'#91aab9');F(m.x,mid+17,'メモ',14,muted,700)}
   for(let y=m.y+27;y<m.y+m.h+1;y+=27)L(m.x,y,m.x+m.w,y,'#d3dee5');
  }
 }
 return l;
}


// Responsive live viewport. Storage and export retain their original paper geometry.
export function plannerDisplaySize({width,height,ratio,displayMode='auto',readableWidth=750,fit='page',zoom=1}){
 const fitted=Math.min(width,height*ratio);
 let w,h;
 if(fit==='width'){w=width;h=w/ratio}
 else if(fit==='height'){h=height;w=h*ratio}
 else if(displayMode==='whole'){w=fitted;h=w/ratio}
 else if(displayMode==='readable'){w=Math.max(fitted,readableWidth);h=w/ratio}
 else{w=width;h=height}
 return {width:Math.max(1,Math.floor(w*zoom)),height:Math.max(1,Math.floor(h*zoom))}
}
export function plannerAnchor(rect,x,y){return {x:(x-rect.left)/Math.max(1,rect.width),y:(y-rect.top)/Math.max(1,rect.height)}}
export function plannerZoom(value,factor){return Math.min(6,Math.max(.5,value*factor))}

// Only compensate glyphs: positions, schedules, ink and export coordinates stay fixed.
export function plannerTextFactors(viewW,viewH,paperW,paperH){
 const sx=viewW/paperW,sy=viewH/paperH;
 if(!(sx>0&&sy>0&&Number.isFinite(sx)&&Number.isFinite(sy)))return {x:1,y:1};
 const s=Math.min(sx,sy);return {x:s/sx,y:s/sy};
}
export function withPlannerText(ctx,{x,y},draw){
 if(Math.abs(x-1)<1e-6&&Math.abs(y-1)<1e-6)return draw();
 const names=['fillText','strokeText','measureText'],original=names.map(k=>ctx[k]),own=names.map(k=>Object.getOwnPropertyDescriptor(ctx,k));
 try{
  for(const [i,k] of names.slice(0,2).entries())ctx[k]=function(text,px,py,...rest){
   ctx.save();
   try{
    ctx.translate(px,py);
    // Apply compensation along screen axes, even to a rotated text object.
    const m=ctx.getTransform?.();
    if(m)ctx.setTransform(m.a*x,m.b*y,m.c*x,m.d*y,m.e,m.f);else ctx.scale(x,y);
    const widthFactor=m?Math.hypot(m.a*x,m.b*y)/(Math.hypot(m.a,m.b)||1):x;
    return original[i].call(ctx,text,0,0,...(rest.length?[rest[0]/(widthFactor||x)]:[]));
   }finally{ctx.restore()}
  };
  ctx.measureText=function(text){
   const m=original[2].call(ctx,text),transform=ctx.getTransform?.();
   const widthFactor=transform?Math.hypot(transform.a*x,transform.b*y)/(Math.hypot(transform.a,transform.b)||1):x;
   const heightFactor=transform?Math.hypot(transform.c*x,transform.d*y)/(Math.hypot(transform.c,transform.d)||1):y;
   return new Proxy(m,{get(target,key){
    const v=target[key];
    if(typeof v!=='number')return v;
    if(key==='width'||key==='actualBoundingBoxLeft'||key==='actualBoundingBoxRight')return v*widthFactor;
    return v*heightFactor;
   }});
  };
  return draw();
 }finally{names.forEach((k,i)=>{if(own[i])Object.defineProperty(ctx,k,own[i]);else delete ctx[k]})}
}

// Adjacent periods use the existing calendar grouping and bounds without a finite page list.
export function plannerShiftPeriod(t,first,direction,two=false){
 const d=new Date(first+'T00:00:00Z'),step=Math.sign(direction);
 if(!Number.isFinite(+d)||!step)return null;
 if(t[0]==='M'){d.setUTCDate(1);d.setUTCMonth(d.getUTCMonth()+step)}
 else if(['W','T','D'].includes(t[0]))d.setUTCDate(d.getUTCDate()+step*({W:two?14:7,T:3,D:1}[t[0]]));
 else return null;
 return d.getUTCFullYear()>=1001&&d.getUTCFullYear()<=9998?d.toISOString().slice(0,10):null;
}
// A short movement snaps back; a deliberate swipe or wheel gesture lands on a neighbor.
export function plannerSnapStep(offset,stride,threshold=.20){
 if(!(stride>0))return 0;
 const distance=offset/stride-1;
 return Math.abs(distance)>=threshold?Math.sign(distance):0;
}

// Compact month navigator, with the actual visible days emphasized, including
// the neighboring month cells when the display crosses a month boundary.
export function miniCalendar(v,monthOffset=0){
 const selected=new Date((v.monthFirst??v.first)+JST);selected.setUTCDate(1);selected.setUTCMonth(selected.getUTCMonth()+monthOffset);const y=selected.getUTCFullYear(),m=selected.getUTCMonth();
 const first=Date.UTC(y,m,1),offset=(new Date(first).getUTCDay()+6)%7;
 const cells=Array.from({length:42},(_,i)=>{
  const stamp=first+(i-offset)*DAY,d=new Date(stamp),j=(stamp-JST-v.first)/DAY;
  return {date:d.getUTCDate(),outside:d.getUTCMonth()!==m,active:j>=0&&j<v.days&&(!v.work||j%7<5),weekday:i%7};
 });
 return {year:y,month:m+1,cells};
}
export function drawMiniCalendar(ctx,v,w=1600){
 const cw=w<1000?18:26,rh=13,gap=14,width=7*cw,x0=w-width*2-gap-28,y=2,navy='#203a54';
 ctx.save();ctx.fillStyle='#fffefa';ctx.fillRect(x0-6,y,width*2+gap+12,109);
 ctx.textAlign='center';ctx.textBaseline='middle';
 for(let offset=0;offset<2;offset++){
  const m=miniCalendar(v,offset),x=x0+offset*(width+gap);
  ctx.font='600 15px sans-serif';ctx.fillStyle=navy;ctx.fillText(m.year+'年 '+m.month+'月',x+3.5*cw,y+9);
  ctx.font='13px sans-serif';
  for(let i=0;i<7;i++){ctx.fillStyle=i===5?'#2875ac':i===6?'#b54b51':'#61798a';ctx.fillText('月火水木金土日'[i],x+(i+.5)*cw,y+24)}
  for(const [i,c] of m.cells.entries()){
   const xx=x+c.weekday*cw,yy=y+30+Math.floor(i/7)*rh;
   if(c.active){ctx.fillStyle=c.outside?'#e4eef5':'#c5dcf0';ctx.fillRect(xx+1,yy,cw-2,rh-1)}
   ctx.fillStyle=c.outside?'#8294a1':c.weekday===5?'#2875ac':c.weekday===6?'#b54b51':navy;
   ctx.font=(c.active?'700 ':'400 ')+'13px sans-serif';ctx.fillText(String(c.date),xx+cw/2,yy+rh/2);
  }
 }
 ctx.restore();
}
