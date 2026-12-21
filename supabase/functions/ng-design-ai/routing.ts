type Rate = {input:number;output:number;tier:string;id:string};

/** Rank only explicitly allowed rates. Never upgrade a fast request to a premium tier. */
export function routeModels<T extends Rate>(catalogue:T[],preferred:T,economy:boolean) {
  const eligible=catalogue.filter(m=>preferred.tier==="best" || m.tier==="fast");
  const cheap=eligible.sort((a,b)=>a.input+a.output-b.input-b.output);
  if(economy && preferred.tier==="fast")return cheap;
  return [preferred,...cheap.filter(m=>m.id!==preferred.id)];
}

export function rejected(status:number,reason:string){
  if(status===404)return "model";
  if(status===400 && /API[_ ]?key/i.test(reason) || status===401 || status===403)return "key";
  if(status===400 && /thinking|schema|generationconfig/i.test(reason))return "format";
  // No rotation on quota or uncertain provider errors.
  return "stop";
}
