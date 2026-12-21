const types={W8:'週間見開き・午前／午後／夜',M1:'月間ブロック',M2:'月間＋メモ',M3:'月間リスト',W1:'週間時間割',W2:'週間＋ノート',W3:'週間横罫',W4:'見開き・午前／午後',W5:'見開き・本人と家族',W6:'見開き・横時間軸',T1:'３日間時間割',T2:'３日間＋共通メモ',D1:'１日＋ToDo',D2:'１日フリーノート'}
const date=d=>d.toISOString().slice(0,10),plus=(d,k)=>new Date(+d+k*86400000),wd=d=>(d.getUTCDay()+6)%7,day=d=>d.getUTCDate(),label=d=>day(d)+' '+'月火水木金土日'[wd(d)]
export function range(t,raw,count){
 const d=new Date(raw+'T00:00:00Z'),m=t[0]=='M',step={T:3,D:1,W:7}[t[0]]
 if(!types[t]||!(d.getUTCFullYear()>=1001&&d.getUTCFullYear()<=9998)||!Number.isInteger(count)||count<1||count>200)throw Error('開始日（1001〜9998年）と枚数（1〜200）を確認してください')
 const first=m?new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth(),1)):t[0]=='W'?plus(d,-wd(d)):d
 const at=i=>m?new Date(Date.UTC(first.getUTCFullYear(),first.getUTCMonth()+i,1)):plus(first,i*step)
 return Array.from({length:count},(_,i)=>[at(i),plus(at(i+1),-1)])
}
// W7 is the new weekly paper. W8/W9 keep their original coordinates.
export function weeklyLayout(work=false,solo=false){
 const edge=solo?1575:940, split=960, first=87, unit=(edge-first)/2.6, h=work?188:164, weekendY=140+5*h;
 const columns=[unit,unit,unit*.6].map((w,i)=>({x:first+unit*i,w}));
 const box=j=>{
  if(j<5)return {x:24,y:140+j*h,w:edge-24,h};
  return {x:24+(j-5)*(edge-24)/2,y:weekendY,w:(edge-24)/2,h:1080-weekendY};
 };
 const memo=j=>j<5?{x:1055,y:140+j*h,w:510,h:128,lines:4}:{x:990+(j-5)*296,y:weekendY+28,w:278,h:64,lines:2};
 return {edge,split,columns,box,memo,weekendY};
}
export function draw(c,t,[d,end],family,opts={}){
 const modern=t==='W8'&&!opts.legacy,work=opts.work&&['W8','W1'].includes(t),solo=opts.noMemo&&t==='W8',colWidth=solo?496:228
 if(work)end=plus(d,4)
 const wide=/W[4568]/.test(t),w=wide?1600:800,h=1120
 c.width=w*2;c.height=h*2
 const ctx=c.getContext('2d');ctx.scale(2,2)
 const navy='#203a54',muted='#57738d',line='#cfdae2',green='#27745d',col=a=>[navy,navy,navy,navy,navy,'#2875ac','#b54b51'][wd(a)]
 const R=(x,y,a,b,color)=>{ctx.fillStyle=color;ctx.fillRect(x,y,a,b)},L=(x,y,a,b,color=line)=>{ctx.strokeStyle=color;ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(a,b);ctx.stroke()},F=(x,y,v,z=16,color=navy,b=400)=>{ctx.fillStyle=color;ctx.font=b+' '+z+'px sans-serif';ctx.fillText(v,x,y)}
 R(0,0,w,h,'#fffefa');F(30,42,'TT  /  NOTES  2      •      '+t,17,muted,600)
 F(28,89,t[0]=='M'?d.getUTCFullYear()+'年 '+(d.getUTCMonth()+1)+'月':date(d)+(t[0]=='D'?'  '+'月火水木金土日'[wd(d)]:'  —  '+date(end)),32,navy,700)
 F(519,45,(solo?'週間・予定のみ':types[t])+(work?'　月〜金':''),16,muted)
 function memo(x,y,width,height,title='',todo=false){F(x,y+19,title,17,muted,600);for(let k=y+55;k<y+height;k+=34){L(x,k,x+width,k);if(todo)F(x,k-7,'□',18,muted)}}
 if(modern){
  const l=weeklyLayout(work,solo);
  if(!solo){R(956,0,8,h,'#e6ecef');F(984,89,'日別メモ',31,navy,700)}
  for(const [k,b] of l.columns.entries()){
   R(b.x,104,b.w-1,35,'#eaf0f4');F(b.x+10,128,['午前','午後','夜'][k],17,navy,700);
   F(b.x+58,128,['08:00 – 13:00','13:00 – 18:00','18:00 – 21:00'][k],15,muted);
  }
  for(let j=0;j<(work?5:7);j++){
   const a=plus(d,j),b=l.box(j),weekend=j>=5;
   if(weekend)R(b.x,b.y,b.w,b.h,j===5?'#f2f7fc':'#fff4f1');
   L(b.x,b.y,b.x+b.w,b.y,'#91aab9');
   if(weekend){F(b.x+8,b.y+23,label(a),19,col(a),700);if(j===6)L(b.x,b.y,b.x,b.y+b.h,'#91aab9')}
   else{
    F(32,b.y+40,day(a),30,col(a),700);F(42,b.y+66,'月火水木金土日'[j],18,col(a));
    for(const [k,z] of l.columns.entries()){
     L(z.x,b.y,z.x,b.y+b.h,'#91aab9');
     if(k===2){R(z.x+1,b.y+b.h*.6,z.w-3,b.h*.4,'#edf4ef');L(z.x,b.y+b.h*.6,z.x+z.w-2,b.y+b.h*.6,'#b4cec1');F(z.x+4,b.y+b.h*.6+14,'終日',13,green,700)}
     for(let q=0;q<(k===2?6:10);q++){const u=b.y+q*b.h/10;if(q)L(z.x+27,u,z.x+z.w-2,u,q%2?'#e4ebef':'#c7d5de');if(!(q%2))F(z.x+4,u+13,8+k*5+q/2,12,muted)}
     if(family){ctx.setLineDash([5,4]);L(z.x+z.w*.5,b.y+2,z.x+z.w*.5,b.y+b.h-2,green);ctx.setLineDash([])}
    }
   }
   if(!solo){
    const m=l.memo(j),mx=weekend?m.x-6:984,mw=weekend?290:592;
    if(weekend)R(mx,b.y,mw,b.h,j===5?'#f2f7fc':'#fff4f1');
    L(mx,b.y,mx+mw,b.y,'#91aab9');if(j===6)L(mx,b.y,mx,b.y+b.h,'#91aab9');
    F(weekend?m.x:984,b.y+(weekend?23:31),label(a),18,col(a),700);
    for(let k=1;k<=m.lines;k++)L(m.x,m.y+k*32,m.x+m.w,m.y+k*32);
   }
  }
  L(24,1080,l.edge,1080,navy);if(!solo)L(984,1080,1576,1080,navy);return;
 }
 if(wide){
 if(!solo){R(795,0,10,h,'#e6ecef');F(838,89,'日別メモ',31,navy,700)}
 let y=140
 if(t=='W8')for(let k=0;k<3;k++){let x=87+colWidth*k;R(x,104,colWidth-1,35,'#eaf0f4');F(x+14,128,['午前','午後','夜'][k],17,navy,700);F(x+76,128,['08:00 – 13:00','13:00 – 18:00','18:00 – 21:00'][k])}
 if(family&&t=='W8')F(1250,88,'緑の破線から右は家族用',18,green)
 for(let j=0;j<(work?5:7);j++){
 let a=plus(d,j),b=work?188:j<5?152:90
 for(let x of (solo?[24]:[24,828])){if(j>=5)R(x,y,solo?1551:747,b,j==5?'#f2f7fc':'#fff4f1');L(x,y,x+(solo?1551:747),y,'#91aab9')}
 F(32,y+40,day(a),30,col(a),700);F(42,y+66,'月火水木金土日'[j],18,col(a));if(!solo)F(838,y+31,label(a),18,col(a))
 if(!solo)for(let k=1;k<=(j<5?4:2);k++)L(907,y+k*32,1564,y+k*32)
 if(t=='W8')for(let k=0;k<3;k++){
 let x=87+colWidth*k;L(x,y,x,y+b)
 if(k===2){R(x+1,y+b*.6,colWidth-3,b*.4,'#edf4ef');L(x,y+b*.6,x+colWidth-2,y+b*.6,'#b4cec1');F(x+4,y+b*.6+15,'終日',13,green,700)}
 for(let q=0;q<(k===2?6:10);q++){let u=y+q*b/10;if(q)L(x+27,u,x+colWidth-2,u,q%2?'#e4ebef':'#c7d5de');if(!(q%2))F(x+4,u+(j<5?13:10),8+k*5+q/2,j<5?12:10,muted)}
 if(family){ctx.setLineDash([5,4]);L(x+143,y+2,x+143,y+b-2,green);ctx.setLineDash([])}
 }else{
 L(92,y+b/2,766,y+b/2)
 for(let k=0;k<2;k++){let u=y+k*b/2;F(97,u+21,k?'午後':'午前',15,muted)
 if(t=='W6')for(let q=0;q<8;q++){let x=154+76*q;L(x,u,x,u+b/2);F(x+3,u+15,6+8*k+q,13,muted)}
 if(t=='W5'){L(465,u,465,u+b/2,green);F(475,u+21,'家族',14,green)}
 }}
 y+=b}
 for(let x of (solo?[24]:[24,828]))L(x,y,x+(solo?1551:747),y,navy)
 return
 }
 L(32,118,768,118,navy)
 if(t=='M1'||t=='M2'){
 const offset=wd(d),rows=Math.ceil((offset+day(end))/7),b=(t=='M1'?910:650)/rows
 for(let j=0;j<7;j++)F(75+j*105,151,'月火水木金土日'[j],17,col(plus(d,j-offset)))
 for(let j=0;j<rows*7;j++){let x=32+j%7*105,y=166+Math.floor(j/7)*b,a=plus(d,j-offset)
 if(j%7>=5)R(x,y,105,b,j%7==5?'#f1f7fb':'#fff4ef')
 ctx.strokeStyle=line;ctx.strokeRect(x,y,105,b);F(x+8,y+24,day(a),17,a<d||a>end?'#a3b1be':col(a),600)}
 if(t=='M2')memo(32,843,735,245,'今月のメモ')
 }else if(t=='M3'){
 F(120,149,'仕事');F(454,149,'家族・個人')
 for(let j=0;j<day(end);j++){let y=159+j*30,a=plus(d,j);L(32,y,767,y);F(40,y+22,label(a),16,col(a))}
 for(let x of [110,440])L(x,159,x,159+30*day(end))
 }else if(t=='W2'||t=='W3'){
 for(let j=0;j<7;j++){let y=141+j*133,a=plus(d,j);F(34,y+25,label(a),19,col(a),600);L(32,y+126,t=='W2'?370:767,y+126);if(t=='W3')for(let k=1;k<4;k++)L(120,y+k*32,767,y+k*32,'#e6ebef')}
 if(t=='W2')memo(401,141,366,940,'今週のメモ')
 }else if(t=='T2'){
 for(let j=0;j<3;j++){let x=32+247*j,a=plus(d,j);F(x,161,label(a),19,col(a));for(let k=0;k<3;k++){R(x,178+k*180,235,30,'#edf3f6');F(x+8,199+k*180,['午前','午後','夜'][k])}}
 memo(32,730,350,350,'準備・持ち物',true);memo(412,730,350,350,'共通メモ')
 }else if(t=='D2'){
 memo(32,135,735,150,'今日の予定');F(32,313,'ノート')
 for(let x=34;x<770;x+=22)for(let y=340;y<1090;y+=22)R(x,y,1.7,1.7,line)
 }else{
 let n=t=='W1'?(work?5:7):t=='T1'?3:1,b=n==1&&!opts.noMemo?320:686/n
 for(let j=0;j<n;j++){let a=plus(d,j);F(84+j*b,158,label(a),18,col(a));L(78+j*b,175,78+j*b,1055)}
 for(let j=0;j<=32;j++){let y=175+j*27.5;if(!(j%2))F(38,y+5,6+j/2,15,muted);L(78,y,78+n*b,y,j%2?'#e8eef2':line)}
 if(n==1&&!opts.noMemo){memo(430,140,336,300,'ToDo',true);memo(430,465,336,610,'メモ')}
 }
}
export function openCalendar(fresh,commit,auto=null){
 if(auto){
  const {t,raw}=auto,pair=range(t,raw,1)[0],c=document.createElement('canvas')
  draw(c,t,pair,false)
  return commit('new',1,types[t]+' '+date(pair[0]),async()=>({blob:await new Promise(r=>c.toBlob(r,'image/png')),name:(t==='W8'?'W7':t)+'-'+date(pair[0])+'.png',wide:c.width>c.height}))
 }
 const dlg=document.createElement('dialog')
 dlg.style.cssText='width:min(750px,95vw);max-height:92dvh;overflow:auto;padding:16px;color:#203a54;border:1px solid #cbdbe4;border-radius:14px'
 dlg.innerHTML=`<form style="display:grid;gap:12px"><div class="dialog-head"><h2>カレンダー</h2><button type="button" aria-label="閉じる">×</button></div>
 <fieldset style="display:flex;flex-wrap:wrap;gap:10px;border:none;padding:0">
 <label>形式 <select name="layout">${Object.entries(types).map(([k,v])=>'<option value="'+k+'">'+k+'　'+v+'</option>').join('')}</select></label>
 <label>挿入先 <select name="dest">${fresh?'':'<option value="object">移動できる図</option><option value="pages">メモの末尾に追加</option>'}<option value="new">新規手帳</option></select></label>
 <label>開始日 <input type="date" required name="start" min="1900-01-01" max="2099-12-31"></label>
 <label>枚数 <input type="number" style="width:75px" required name="qty" min="1" max="200" value="1"></label>
 <label><input type="checkbox" name="family"> 家族用の破線を入れる</label></fieldset>
 <output aria-live="polite"></output><canvas style="width:100%;max-height:42dvh;object-fit:contain;background:#eef3f7"></canvas>
 <small>先頭の１枚を表示。予定は空欄です。作成後は画像として保存されます。</small>
 <div role="status" style="color:#8c4322"></div><button class="primary-small" style="padding:10px" type="submit">作成</button></form>`
 const form=dlg.querySelector('form'),{layout,dest,start,qty,family}=form.elements,preview=dlg.querySelector('canvas'),status=dlg.querySelector('[role=status]'),ok=dlg.querySelector('[type=submit]'),close=dlg.querySelector('button')
 family.checked=window.TTStorage?.getItem('ttCalFamily')==='yes';family.onchange=()=>window.TTStorage?.setItem('ttCalFamily',family.checked?'yes':'no');const today=new Date();start.value=date(new Date(+today-today.getTimezoneOffset()*60000))
 const read=()=>range(layout.value,start.value,dest.value=='object'?1:qty.valueAsNumber)
 function update(){
 status.textContent='';qty.disabled=dest.value=='object';qty.parentElement.hidden=qty.disabled;family.parentElement.hidden=layout.value!='W8'
 try{const list=read();draw(preview,layout.value,list[0],layout.value=='W8'&&family.checked)
 form.querySelector('output').textContent=date(list[0][0])+' 〜 '+date(list.at(-1)[1])+'　'+list.length+'枚'
 ok.textContent=({object:'図として挿入',pages:'末尾に追加',new:'新規手帳を作成'})[dest.value];ok.disabled=false}
 catch(e){ok.disabled=true;status.textContent=e.message}
 }
 form.oninput=update;close.onclick=()=>dlg.close();dlg.onclose=()=>dlg.remove();dlg.oncancel=e=>{if(close.disabled)e.preventDefault()}
 form.onsubmit=async e=>{
 e.preventDefault();if(ok.disabled)return
 const list=read(),t=layout.value,f=family.checked
 close.disabled=ok.disabled=form.querySelector('fieldset').disabled=true
 try{
 await commit(dest.value,list.length,types[t]+' '+date(list[0][0]),async k=>{
 status.textContent='作成中 '+(k+1)+' / '+list.length
 if(k)draw(preview,t,list[k],f)
 const blob=await new Promise(resolve=>preview.toBlob(resolve,'image/png'))
 if(!blob)throw Error('画像を作成できません。枚数を減らしてください')
 return {blob,name:(t==='W8'?'W7':t)+'-'+date(list[k][0])+'.png',wide:preview.width>preview.height}
 })
 dlg.close()
 }catch(e){close.disabled=form.querySelector('fieldset').disabled=false;update();status.textContent=e.message}
 }
 document.body.append(dlg);update();dlg.showModal()
}
