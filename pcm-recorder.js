class PCMRecorder extends AudioWorkletProcessor {
 constructor(options){
  super();
  this.buf=new Int16Array(options?.processorOptions?.samplesPerChunk===1600?1600:80000);
  this.pos=0;this.phase=0;this.sum=0;this.count=0;this.paused=false;this.stopped=false;
  this.port.onmessage=e=>{
   if(e.data==='pause'){this.paused=true;this.pos=0;this.phase=0;this.sum=0;this.count=0;}
   if(e.data==='resume')this.paused=false;
   if(e.data==='stop'){this.flush();this.stopped=true;this.port.postMessage({done:true});}
  };
 }
 flush(){if(this.pos){const samples=this.buf.slice(0,this.pos);this.port.postMessage({samples},[samples.buffer]);this.pos=0;}}
 process(inputs){
  if(this.stopped)return false;
  const channel=inputs[0]?.[0];if(this.paused||!channel)return true;
  for(const sample of channel){
   this.sum+=sample;this.count++;this.phase+=16000;
   while(this.phase>=sampleRate){
    const value=this.count?this.sum/this.count:sample;
    this.buf[this.pos++]=Math.max(-32768,Math.min(32767,Math.round(value*32768)));
    this.phase-=sampleRate;this.sum=0;this.count=0;
    if(this.pos===this.buf.length)this.flush();
   }
  }
  return true;
 }
}
registerProcessor('pcm-recorder',PCMRecorder);
