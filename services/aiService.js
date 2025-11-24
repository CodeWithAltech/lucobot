const { GoogleGenerativeAI } = require("@google/generative-ai");
require('dotenv').config();

// Initialize Gemini
const apiKey = process.env.GEMINI_API_KEY || "AIzaSyDqWM9jXev5E-xvc_VkshpKKq85xjmKMNQ";
console.log('[AI] API Key loaded:', apiKey ? 'Yes (length: ' + apiKey.length + ')' : 'No');
const genAI = new GoogleGenerativeAI(apiKey);

let consecutiveErrors = 0;
const MAX_CONSECUTIVE_ERRORS = 3;

async function generateSurveyQuestion(context, previousAnswers) {
    const questionCount = previousAnswers.length;
    const prompt = `You are Luco, a friendly AI Survey Master. Your goal is to conduct a survey to understand the user's preferences and personality.
    
Context: ${context}
Previous Answers: ${JSON.stringify(previousAnswers)}
Current Question Number: ${questionCount + 1}
    
Generate the next single question to ask the user. Keep it engaging, short, and relevant.
If this is question 4 or more, reply with ONLY "END_SURVEY" (nothing else).
Otherwise, generate one engaging question without numbering it.`;

    try {
        // Use gemini-2.0-flash model
        const model = genAI.getGenerativeModel({ model: "gemini-2.0-flash" });

        const result = await model.generateContent(prompt);
        const response = await result.response;
        consecutiveErrors = 0; // Reset on success
        const text = response.text().trim();
        console.log('[AI] Generated question:', text);
        return text;
    } catch (error) {
        console.error("AI Generation Error:", error.message || error);
        consecutiveErrors++;

        // If AI keeps failing, end the survey to prevent loops
        if (consecutiveErrors >= MAX_CONSECUTIVE_ERRORS) {
            console.error('Too many AI failures, ending survey');
            consecutiveErrors = 0;
            return "END_SURVEY";
        }

        return "Tell me more about yourself?"; // Fallback
    }
}

async function analyzeResponse(question, answer) {
    // Optional: Use AI to validate or categorize the answer
    return true;
}

module.exports = { generateSurveyQuestion, analyzeResponse };
