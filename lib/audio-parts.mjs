import {
 ADTS,FLAC,MATROSKA,MP3,MP4,OGG,QTFF,WAVE,WEBM,BufferTarget,CustomSource,
 EncodedAudioPacketSource,EncodedPacketSink,FlacOutputFormat,Input,Mp3OutputFormat,
 Mp4OutputFormat,Output,WavOutputFormat,WebMOutputFormat,
} from '../vendor/mediabunny.mjs';
import {OCRError} from './ocr.mjs';

const FORMATS=[MP4,QTFF,WEBM,MATROSKA,WAVE,OGG,MP3,ADTS,FLAC];
const MAX_PART_BYTES=12*1024*1024;
const unsupported=()=>new OCRError('この録音形式では自動分割ができません。',415,'audio_split_format');

/** Copy encoded packets into standalone files without decoding the entire recording. */
export async function* audioParts({size,read,signal,maxSeconds}){
 const input=new Input({formats:FORMATS,source:new CustomSource({
  getSize:()=>size,
  read:(start,end)=>{signal?.throwIfAborted();return read(start,end);},
  maxCacheSize:8*1024*1024,prefetchProfile:'network',
 })});
 let output=null,source,from=0,to=0,bytes=0,prepared=false;
 async function finishPart(mime,final=false){
  await output.finalize();
  const buffer=output.target.buffer;
  output=null;
  return {
   from,to,final,durationMs:Math.max(1,Math.ceil((to-from)*1000)),
   audio:{size:buffer.byteLength,httpMetadata:{contentType:mime},body:new Response(buffer).body},
  };
 }
 try{
  if(!await input.canRead())throw unsupported();
  const track=await input.getPrimaryAudioTrack(),codec=await track?.getCodec();
  if(!codec)throw unsupported();
  const containers=[
   [new WebMOutputFormat(),'audio/webm'],[new Mp3OutputFormat(),'audio/mpeg'],
   [new WavOutputFormat(),'audio/wav'],[new FlacOutputFormat(),'audio/flac'],
   [new Mp4OutputFormat({fastStart:false}),'audio/m4a'],
  ];
  const container=containers.find(([format])=>format.getSupportedAudioCodecs().includes(codec));
  if(!container)throw unsupported();
  const [format,mime]=container,decoderConfig=await track.getDecoderConfig();
  for await(const packet of new EncodedPacketSink(track).packets()){
   signal?.throwIfAborted();
   if(packet.byteLength>MAX_PART_BYTES)throw new OCRError('録音に大きすぎる音声データが含まれています。',413);
   if(output&&(packet.timestamp-from>=maxSeconds||bytes+packet.byteLength>MAX_PART_BYTES)){
    prepared=true;
    yield await finishPart(mime);
   }
   if(!output){
    from=to=packet.timestamp;bytes=0;
    output=new Output({format,target:new BufferTarget()});
    source=new EncodedAudioPacketSource(codec);output.addAudioTrack(source);
    await output.start();
   }
   await source.add(packet.clone({timestamp:packet.timestamp-from}),!bytes&&decoderConfig?{decoderConfig}:undefined);
   bytes+=packet.byteLength;to=Math.max(to,packet.timestamp+packet.duration);
  }
  if(output)yield await finishPart(mime,true);
  else if(!prepared)throw new OCRError('録音から音声を読み出せませんでした。',422,'audio_empty');
 }catch(e){
  if(e instanceof OCRError)throw e;
  if(signal?.aborted)throw new OCRError('文字起こしを中止しました。元の録音は保存されています。',499);
  throw new OCRError('録音の分割中に音声を読み出せませんでした。元の録音は保存されています。',422,'audio_split_failed');
 }finally{
  input.dispose();
  if(output)await output.cancel().catch(()=>{});
 }
}
