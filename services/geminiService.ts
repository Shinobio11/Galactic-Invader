
import { GoogleGenAI } from "@google/genai";

const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });

export const getTacticalAdvice = async (score: number, lives: number, level: number): Promise<string> => {
  try {
    const response = await ai.models.generateContent({
      model: 'gemini-3-flash-preview',
      contents: `Status Update:
      Current Score: ${score}
      Lives Remaining: ${lives}
      Wave Level: ${level}
      
      Generate a short (max 15 words) retro sci-fi tactical transmission from 'Command HQ' to the pilot. Keep it thematic (Space Invaders/80s Arcade). Example: 'PILOT! WATCH THE FLANKS. ENEMY ACCELERATING.'`,
      config: {
        temperature: 0.9,
      },
    });
    
    return response.text || "STAY VIGILANT, PILOT. THE SWARM APPROACHES.";
  } catch (error) {
    console.error("Gemini Error:", error);
    return "CONNECTION LOST. RELY ON INSTINCT.";
  }
};
