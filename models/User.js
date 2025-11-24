const { pool } = require('../postgresAuth');

// Ensure users table exists
const initUserDb = async () => {
    await pool.query(`
        CREATE TABLE IF NOT EXISTS users (
            phone_number VARCHAR(255) PRIMARY KEY,
            data JSONB
        );
    `);
};

initUserDb().catch(console.error);

const User = {
    async findOne(query) {
        try {
            const res = await pool.query('SELECT data FROM users WHERE phone_number = $1', [query.phoneNumber]);
            if (res.rows.length > 0) {
                const userData = res.rows[0].data;
                // Attach save method
                userData.save = async function () {
                    await pool.query(
                        'INSERT INTO users (phone_number, data) VALUES ($1, $2) ON CONFLICT (phone_number) DO UPDATE SET data = $2',
                        [this.phoneNumber, JSON.stringify(this)]
                    );
                    return this;
                };
                return userData;
            }
            return null;
        } catch (error) {
            console.error('Error finding user:', error);
            return null;
        }
    },

    create(userData) {
        const newUser = {
            ...userData,
            surveyState: userData.surveyState || 'IDLE',
            currentQuestionIndex: userData.currentQuestionIndex || 0,
            responses: userData.responses || [],
            lastInteraction: new Date(),
            save: async function () {
                await pool.query(
                    'INSERT INTO users (phone_number, data) VALUES ($1, $2) ON CONFLICT (phone_number) DO UPDATE SET data = $2',
                    [this.phoneNumber, JSON.stringify(this)]
                );
                return this;
            }
        };
        return newUser;
    }
};

module.exports = User;
