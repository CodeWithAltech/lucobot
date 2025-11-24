const utils = require('../utils.js');

module.exports = {
    name: 'autoreactstatus',
    description: 'Toggle automatic reactions to status updates with random heart emojis.',
    async execute(socket, message, args) {
        const statusHandler = require('../status.js');

        // Toggle the setting
        statusHandler.autoStatusSettings.react = !statusHandler.autoStatusSettings.react;

        const newStatus = statusHandler.autoStatusSettings.react ? 'enabled' : 'disabled';

        await socket.sendMessage(message.key.remoteJid, {
            text: utils.addFooter(`✅ Auto-react to status updates has been ${newStatus}.`)
        }, { quoted: message });
    }
};
