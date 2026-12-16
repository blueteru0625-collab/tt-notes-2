import {OCRError,recognizeCloud,createOCRStream,validateOCR,providerFailure} from './lib/ocr.mjs';
import {validateTranscription,transcribeAudio,validateAudioProvider,normalizeTranscriptionHints} from './lib/transcribe.mjs';
import {summarizeTranscript} from './lib/summary.mjs';

// API keys remain on this device and are never bundled or synced to Drive.
export async function route(endpoint,options,network){
 const input=typeof options.body==='string'?JSON.parse(options.body):{};
 if(endpoint==='ocr'&&(!options.method||options.method==='GET'))return Response.json({gemini:false,ocrspace:false});
 if(window.SumiOffline?.localOnly)throw new OCRError('通信停止中です。',503);
 // Safari does not support a ReadableStream upload body. Use Blob per audio
 // section and let the browser set Content-Length and HTTP protocol details.
 const request=async(url,init={})=>{
  const next={...init,headers:new Headers(init.headers)};next.headers.delete('Content-Length');delete next.duplex;
  if(next.body instanceof ReadableStream)next.body=await new Response(next.body).blob();
  return network(url,next);
 };
 if(endpoint==='ocr'){
  validateOCR(input,{});return createOCRStream(signal=>recognizeCloud(input,{},request,signal),{signal:options.signal,timeoutMs:180000});
 }
 if(endpoint==='summarize'){
  if(!input.confirmed)throw new OCRError('本文の送信を確認してください。',400);
  return createOCRStream((signal,onProgress)=>summarizeTranscript(input,signal,request,onProgress),{signal:options.signal,timeoutMs:840000,kind:'要約'});
 }
 if(endpoint==='transcribe'){
  const data=validateTranscription(input,{});
  return createOCRStream(async(signal,onProgress)=>{
   const blob=await window.SumiMedia.file({id:data.assetId,noteId:data.noteId});
   const audio={size:blob.size,httpMetadata:{contentType:blob.type},body:blob.stream()};
   async function* splitAudio(maxSeconds){const {audioParts}=await import('./lib/audio-parts.mjs');yield* audioParts({size:blob.size,read:async(start,end)=>new Uint8Array(await blob.slice(start,end).arrayBuffer()),signal,maxSeconds});}
   return transcribeAudio({...data,audio,signal,onProgress,splitAudio},request);
  },{signal:options.signal,timeoutMs:840000,kind:'音声'});
 }
 if(endpoint==='live-transcribe'){
  const {key}=validateAudioProvider({...input,provider:'gemini'},{}),terms=normalizeTranscriptionHints({terms:input.terms})?.terms||[];
  const setup={model:'models/gemini-3.5-transcribe-live',generationConfig:{responseModalities:['TEXT']},inputAudioTranscription:{languageCodes:[],...(terms.length?{customVocabulary:terms,mode:'VERBATIM'}:{})}};
  const now=Date.now(),r=await request('https://generativelanguage.googleapis.com/v1beta/auth_tokens',{method:'POST',headers:{'Content-Type':'application/json','x-goog-api-key':key},body:JSON.stringify({uses:1,expireTime:new Date(now+11*60000).toISOString(),newSessionExpireTime:new Date(now+60000).toISOString(),bidiGenerateContentSetup:setup}),signal:options.signal});
  if(!r.ok)throw providerFailure('gemini',r.status);
  const {name}=await r.json();if(typeof name!=='string')throw new OCRError('リアルタイム認識の接続情報を確認できません。',502);
  return Response.json({token:name,setup});
 }
 throw new OCRError('認識処理を確認できません。',400);
}
