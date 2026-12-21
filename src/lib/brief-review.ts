import {briefFromText, DEFAULT_BRIEF} from "./generator";
import {fromBrief} from "./requirements";

export function readHomeRequest(text:string) {
  const parsed=briefFromText(text, DEFAULT_BRIEF);
  const answers=fromBrief(parsed.brief);
  const amount=text.replace(/[०-९]/g,s=>String("०१२३४५६७८९".indexOf(s))).match(/(\d+(?:\.\d+)?)\s*(lakh|lac|crore|cr\b|लाख|करोड़)/i);
  const lakhs=amount ? Number(amount[1]) * (/^cr|करोड़/i.test(amount[2])?100:1) : null;
  const facts=parsed.understood.slice();
  const touched:string[]=[];
  const mark=(key:string,re:RegExp)=>{if (re.test(text)) touched.push(key);};
  mark("lift",/lift|लिफ्ट|elevator/i); mark("garden",/garden|lawn/i); mark("mandir",/puja|pooja|mandir|मंदिर|पूजा/i);
  mark("utility",/laundry|utility/i); mark("parking",/parking|cars?\b|garage/i); mark("study",/study|office|wfh/i);
  mark("vastu",/vastu/i); mark("style",/minimal|earthy|boho|traditional|industrial|eclectic/i);
  if (facts.some(v=>v.endsWith(" bedrooms"))) touched.push("bedrooms");
  if (facts.some(v=>v.endsWith(" bathrooms"))) touched.push("bathrooms");
  if (facts.some(v=>v.startsWith("plot "))) touched.push("plotW","plotD");
  if (facts.some(v=>v.endsWith("-facing"))) touched.push("facing");
  if (facts.includes(answers.city)) touched.push("city");
  if (facts.some(v=>/ground (?:floor )?only|G\s*\+|floors/i.test(v))) touched.push("floors");
  if (lakhs && lakhs>0) {
    answers.budgetTarget=lakhs;
    answers.budget=[lakhs,lakhs];
    facts.push("₹"+lakhs+" lakh");
    touched.push("budget","budgetTarget");
  }
  const priorities:string[]=[];
  if(/natural light|daylight|ventilat|bright rooms|रोशनी/i.test(text)) priorities.push("Natural light");
  if(/storage|cupboards?|अलमारी/i.test(text))priorities.push("More storage");
  if(/maintenance|easy to clean/i.test(text))priorities.push("Low maintenance");
  if(/spacious|airy|खुला/i.test(text)) priorities.push("Spacious layout");
  if(priorities.length){answers.priorities=priorities;touched.push("priorities");facts.push(...priorities);}
  if(/privacy|private family|quiet rooms|निजता/i.test(text)){
    answers.prefs=Array.from(new Set([...answers.prefs,"Privacy for family areas"]));
    touched.push("prefs");facts.push("Family privacy");
  }
  if(/step[- ]?free|no steps|बिना सीढ़ी/i.test(text)){
    answers.access={...answers.access,set:true,stepFree:true};
    touched.push("access");facts.push("Step-free access");
  }
  if(/construction only|excludes? (?:the )?interiors/i.test(text)){
    answers.include=["Construction"]; touched.push("include"); facts.push("Construction only");
  }
  const facade=/jaali|jali screen|जाली/i.test(text)?"Traditional with jaali":
    /louv(?:er|re)s?|sun fins/i.test(text)?"Contemporary with louvers":
    /modern classic/i.test(text)?"Modern classic":/modern box|box facade/i.test(text)?"Modern box":null;
  if(facade){answers.facade=facade;facts.push(facade);touched.push("facade");}
  if(/ground floor only|only ground floor|single.storey|\b(?:one|1) floor\b/i.test(text) && !touched.includes("floors"))touched.push("floors");
  if(parsed.brief.diningSeats)touched.push("diningSeats");
  if(parsed.brief.loungeSeats)touched.push("loungeSeats");
  answers.notes=text.trim();
  answers.touched=[...new Set(touched)];
  const hindi=/[\u0900-\u097f]/.test(text);
  const questions=[
    !touched.includes("plotW") && (hindi?"प्लॉट की चौड़ाई और गहराई कितनी है? फीट या मीटर बताएं।":"What are the frontage and depth in feet or metres?"),
    !touched.includes("facing") && (hindi?"सड़क किस दिशा में है?":"Which side faces the road?"),
    !touched.includes("floors") && (hindi?"कितनी मंज़िलें चाहिए?":"Ground floor only or how many levels?"),
    !touched.includes("bedrooms") && (hindi?"कुल कितने बेडरूम चाहिए?":"How many bedrooms in total?"),
    lakhs && !/interior|construction only|furniture/i.test(text) && "Does the budget include furniture and interiors?",
    parsed.brief.elderlyGround && !/step.free|wheelchair|grab bar/i.test(text) && "Is a step-free route to the bathroom needed?",
  ].filter((q):q is string=>typeof q==="string");
  return {answers, facts, questions, missing:parsed.missing};
}

/** Only send user-selected project text. Keep obvious contact details out of the review task. */
export const reviewText=(t:string)=>t.replace(/[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}/g,"[email]").replace(/(?:\+91[ -]?)?\b\d{5}[ -]?\d{5}\b/g,"[phone]").trim().slice(0,4000);
