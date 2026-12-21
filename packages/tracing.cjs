const {ROOT_CONTEXT, propagation, trace, SpanStatusCode} = require('@opentelemetry/api');
const {NodeSDK} = require('@opentelemetry/sdk-node');
const {OTLPTraceExporter} = require('@opentelemetry/exporter-trace-otlp-proto');

let sdk;
function start(serviceName){
  const endpoint=process.env.OTEL_EXPORTER_OTLP_TRACES_ENDPOINT;
  if(!endpoint)return;
  sdk=new NodeSDK({serviceName,traceExporter:new OTLPTraceExporter({url:endpoint})});
  sdk.start();
}
async function stop(){await sdk?.shutdown();}
/** @param {Record<string,unknown>|undefined} value @returns {Record<string,string>} */
function carrier(value){
  const result={};
  for(const key of ['traceparent','tracestate']){
    const field=value?.[key];
    if(typeof field==='string')result[key]=field;
    else if(Buffer.isBuffer(field))result[key]=field.toString('utf8');
  }
  return result;
}
const tracer=trace.getTracer('strata');
/** @template T @param {string} name @param {Record<string,unknown>|undefined} input
 * @param {(headers:Record<string,string>)=>Promise<T>} work @returns {Promise<T>}
 */
async function span(name,input,work){
  if(!sdk)return work(carrier(input));
  const parent=propagation.extract(ROOT_CONTEXT,carrier(input));
  const current=tracer.startSpan(name,{},parent);
  try{
    const headers={};
    propagation.inject(trace.setSpan(parent,current),headers);
    return await work(headers);
  }catch(error){
    current.setStatus({code:SpanStatusCode.ERROR});
    throw error;
  }finally{current.end();}
}
module.exports={start,stop,span,carrier};
