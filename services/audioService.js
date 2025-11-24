const gtts = require('gtts');
const fs = require('fs');
const path = require('path');

async function generateAudioNote(text, filename) {
    return new Promise((resolve, reject) => {
        const audioPath = path.join(__dirname, '..', 'temp', filename);

        // Ensure temp directory exists
        if (!fs.existsSync(path.join(__dirname, '..', 'temp'))) {
            fs.mkdirSync(path.join(__dirname, '..', 'temp'), { recursive: true });
        }

        const gttsInstance = new gtts(text, 'en');

        gttsInstance.save(audioPath, (err) => {
            if (err) {
                reject(err);
            } else {
                resolve(audioPath);
            }
        });
    });
}

module.exports = { generateAudioNote };
