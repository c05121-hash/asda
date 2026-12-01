import "server-only";
import { GoogleGenAI } from "@google/genai";

let client: GoogleGenAI | null = null;

export function getGemini(): GoogleGenAI {
  if (client) return client;
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY가 설정되지 않았습니다. .env.local을 확인하세요.");
  }
  const vertexai = process.env.GEMINI_USE_VERTEX !== "false";
  client = new GoogleGenAI({ apiKey, vertexai });
  return client;
}

export function getModel(): string {
  return process.env.GEMINI_MODEL || "gemini-3-flash-preview";
}
