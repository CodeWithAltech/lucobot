const User = require('./models/User');
const { generateSurveyQuestion } = require('./services/aiService');

async function handleSurvey(sock, message) {
    const userId = message.key.remoteJid;
    let text = message.message?.conversation || message.message?.extendedTextMessage?.text;

    // Handle Poll Updates (when user clicks a poll option)
    if (message.message?.pollUpdateMessage) {
        const pollCreationKey = message.message.pollUpdateMessage.pollCreationMessageKey;
        const pollUpdates = message.message.pollUpdateMessage.vote?.selectedOptions;
        if (pollUpdates && pollUpdates.length > 0) {
            console.log('[SURVEY] Received poll update. Assuming user interaction.');
            text = pollUpdates[0].text;
        }
    }

    console.log('[SURVEY] Full message key:', JSON.stringify(message.key));
    console.log('[SURVEY] Message types in message:', Object.keys(message.message || {}));
    console.log('[SURVEY] Extracted text:', text);
    console.log('[SURVEY] fromMe:', message.key.fromMe);

    // Skip status broadcasts
    if (userId === 'status@broadcast') {
        console.log('[SURVEY] Ignoring - status broadcast');
        return false;
    }

    if (!text) {
        console.log('[SURVEY] Ignoring - no text');
        return false;
    }

    // ALWAYS ignore messages from the bot itself to prevent loops
    if (message.key.fromMe) {
        console.log('[SURVEY] Ignoring - message from me (preventing loop)');
        return false;
    }

    console.log('[SURVEY] Processing message from user:', userId);

    let user = await User.findOne({ phoneNumber: userId });

    if (!user) {
        user = User.create({ phoneNumber: userId });
        await user.save();
    }

    // Start/Restart command - check for various greetings
    const greetings = ['hi', 'hello', 'hey', 'start', 'restart', '.hi', '.hello', '.start'];
    if (greetings.includes(text.toLowerCase().trim())) {
        // Reset user state if they want to start over
        user.surveyState = 'ONBOARDING';
        user.responses = [];
        user.currentQuestionIndex = 0;
        user.lastQuestion = null;
        await user.save();

        // Send greeting with Poll (Buttons are deprecated/unreliable)
        await sock.sendMessage(userId, {
            poll: {
                name: "👋 Hello! I am *Luco AI Guide*.\n\nI'd love to get to know you better. Send Name For Yes?",
                values: ['✅ Yes, start survey', '❌ Maybe later'],
                selectableCount: 2
            }
        });

        // React with thumbs up
        await sock.sendMessage(userId, {
            react: { text: '👍', key: message.key }
        });

        // Send Welcome Audio
        const { generateAudioNote } = require('./services/audioService');
        try {
            const audioPath = await generateAudioNote("Hello! I am Luco, your AI Guide. Send Name For Yes?", `welcome_${userId.replace(/[^0-9]/g, '')}.mp3`);
            const fs = require('fs');

            await sock.sendMessage(userId, {
                audio: { url: audioPath },
                mimetype: 'audio/mp4',
                ptt: true // Send as voice note
            });

            // Cleanup audio file
            // fs.unlinkSync(audioPath); // Optional: keep or delete
        } catch (error) {
            console.error('Error sending welcome audio:', error);
        }

        return true; // Message handled
    }

    // Handle Poll responses (or text fallbacks)
    if (text === '✅ Yes, start survey' || text === 'start_yes' || text.toLowerCase() === 'yes') {
        user.surveyState = 'ONBOARDING';
        await user.save();
        await sock.sendMessage(userId, { text: "Great! Let's get started. What should I call you?" });
        return true;
    }

    if (text === '❌ Maybe later' || text === 'start_no') {
        await sock.sendMessage(userId, { text: "No problem! Just say 'hi' when you're ready. Have a great day! 👋" });
        return true;
    }

    if (text === '🤷 Tell me more' || text === 'start_help') {
        await sock.sendMessage(userId, {
            text: "📋 *About the Survey*\n\nI'll ask you 4 quick questions to understand your preferences and personality.\n\nAt the end, you'll receive:\n• A rating poll\n• A PDF summary of your responses\n\nReady to start? Just say 'yes'!"
        });
        return true;
    }

    // If user never started, auto-start them
    if (user.surveyState === 'IDLE') {
        // If the text is NOT a greeting, assume it's their name and start immediately
        if (!greetings.includes(text.toLowerCase().trim())) {
            user.name = text;
            user.surveyState = 'SURVEY_ACTIVE';
            await user.save();

            // Generate first question
            const firstQuestion = await generateSurveyQuestion(`I am Luco, starting a conversation with ${user.name}. Ask a fun, casual opening question to get to know them.`, []);
            user.lastQuestion = firstQuestion;
            await user.save();

            await sock.sendMessage(userId, { text: `Nice to meet you, ${user.name}! 😊\n\n${firstQuestion}` });

            // React with wave
            await sock.sendMessage(userId, {
                react: { text: '👋', key: message.key }
            });
            return true;
        }

        // If it WAS a greeting (handled above), or we just want to be safe:
        user.surveyState = 'ONBOARDING';
        user.responses = [];
        user.currentQuestionIndex = 0;
        user.lastQuestion = null;
        await user.save();

        await sock.sendMessage(userId, { text: "👋 Hello! I am *Luco*, your AI Survey Master.\n\nI'd love to learn about you through a quick survey. What should I call you?" });
        return true;
    }

    if (user.surveyState === 'ONBOARDING') {
        user.name = text;
        user.surveyState = 'SURVEY_ACTIVE';

        // Generate a more personalized first question
        await sock.sendPresenceUpdate('composing', userId);
        const firstQuestion = await generateSurveyQuestion(`I am Luco, starting a conversation with ${user.name}. Ask a fun, casual opening question to get to know them.`, []);
        user.lastQuestion = firstQuestion;
        await user.save();

        await sock.sendMessage(userId, { text: `Nice to meet you, ${user.name}! 😊\n\n${firstQuestion}` });

        // React with wave
        await sock.sendMessage(userId, {
            react: { text: '👋', key: message.key }
        });

        return true; // Message handled
    }

    if (user.surveyState === 'SURVEY_ACTIVE') {
        // Save the answer to the previous question
        if (user.lastQuestion) {
            user.responses.push({
                question: user.lastQuestion,
                answer: text
            });
        }

        // Generate next question based on history
        await sock.sendPresenceUpdate('composing', userId);
        const nextQuestion = await generateSurveyQuestion(`User ${user.name} just answered "${text}" to the question "${user.lastQuestion}".`, user.responses);

        if (nextQuestion.includes("END_SURVEY")) {
            user.surveyState = 'COMPLETED';
            user.lastQuestion = null;
            await user.save();

            // Send thank you message
            await sock.sendMessage(userId, { text: "🎉 Thank you for completing the survey! You've been amazing.\n\n- *Luco*" });

            // React with celebration
            await sock.sendMessage(userId, {
                react: { text: '🎉', key: message.key }
            });

            // Send poll for rating
            await sock.sendMessage(userId, {
                poll: {
                    name: 'How would you rate your experience with Luco?',
                    values: ['⭐⭐⭐⭐⭐ Excellent', '⭐⭐⭐⭐ Good', '⭐⭐⭐ Average', '⭐⭐ Poor'],
                    selectableCount: 1
                }
            });

            // Send Completion Audio
            const { generateAudioNote } = require('./services/audioService');
            try {
                const audioPath = await generateAudioNote(`Thank you ${user.name} for completing the survey! I have generated a PDF summary of your responses below.`, `completion_${userId.replace(/[^0-9]/g, '')}.mp3`);

                await sock.sendMessage(userId, {
                    audio: { url: audioPath },
                    mimetype: 'audio/mp4',
                    ptt: true // Send as voice note
                });
            } catch (error) {
                console.error('Error sending completion audio:', error);
            }

            // Generate and send PDF
            const { generateSurveyPDF } = require('./services/pdfService');
            try {
                const pdfPath = await generateSurveyPDF(user);
                const fs = require('fs');

                await sock.sendMessage(userId, {
                    document: fs.readFileSync(pdfPath),
                    mimetype: 'application/pdf',
                    fileName: `Luco_Survey_${user.name || 'User'}.pdf`,
                    caption: '📄 Here is your personalized survey summary!\n\n*Generated by Luco AI*'
                });

                // Clean up PDF file after sending
                fs.unlinkSync(pdfPath);
            } catch (error) {
                console.error('Error generating/sending PDF:', error);
            }
        } else {
            user.lastQuestion = nextQuestion;
            await user.save();
            await sock.sendMessage(userId, { text: nextQuestion });

            // React with thinking emoji
            await sock.sendMessage(userId, {
                react: { text: '🤔', key: message.key }
            });
        }
        return true; // Message handled
    }

    // If completed, just acknowledge
    if (user.surveyState === 'COMPLETED') {
        await sock.sendMessage(userId, { text: "Thanks for chatting! If you'd like to start a new survey with Luco, just say 'hi' or 'start'. 😊" });
        return true;
    }

    return false; // Message not handled by survey
}

module.exports = { handleSurvey };
