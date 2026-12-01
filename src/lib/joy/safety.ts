import { normalizeSearchText } from "../matching";

const FALL = /\b(?:je (?:suis|viens de) tombe[er]?|j'ai (?:fait une chute|chute)|i (?:just fell|fell|have fallen)|i've fallen)\b/;
const UNABLE_TO_GET_UP =
  /\b(?:(?:n'arrive pas|(?:ne )?peux pas) (?:a )?me relever|(?:can't|cannot|can not|am unable to) (?:get (?:back )?up|stand up))\b/;

export function isFallEmergency(message: string): boolean {
  const text = normalizeSearchText(message).replace(/[‘’]/g, "'");
  return FALL.test(text) && UNABLE_TO_GET_UP.test(text);
}
