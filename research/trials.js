import {sampleUncertainty} from './uncertainty.js';
self.onmessage=({data:{cfg,page,minutes}})=>{
  try{self.postMessage(sampleUncertainty(cfg,page,minutes));}
  catch{self.postMessage(null);}
};
