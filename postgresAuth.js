const { BufferJSON, initAuthCreds, proto } = require('@whiskeysockets/baileys');
const { Pool } = require('pg');
require('dotenv').config();

const connectionString = process.env.DATABASE_URL;
console.log('Postgres Connection String:', connectionString ? connectionString.replace(/:[^:@]+@/, ':****@') : 'UNDEFINED');

const pool = new Pool({
    connectionString: connectionString,
    ssl: {
        rejectUnauthorized: false
    }
});

// Ensure table exists
const initDb = async () => {
    await pool.query(`
        CREATE TABLE IF NOT EXISTS auth_sessions (
            id VARCHAR(255) PRIMARY KEY,
            data JSONB
        );
    `);
};

const usePostgresAuthState = async () => {
    await initDb();

    const readData = async (id) => {
        try {
            const res = await pool.query('SELECT data FROM auth_sessions WHERE id = $1', [id]);
            if (res.rows.length > 0) {
                return JSON.parse(JSON.stringify(res.rows[0].data), BufferJSON.reviver);
            }
            return null;
        } catch (error) {
            console.error('Error reading auth data:', error);
            return null;
        }
    };

    const writeData = async (data, id) => {
        try {
            await pool.query(
                'INSERT INTO auth_sessions (id, data) VALUES ($1, $2) ON CONFLICT (id) DO UPDATE SET data = $2',
                [id, JSON.stringify(data, BufferJSON.replacer)]
            );
        } catch (error) {
            console.error('Error writing auth data:', error);
        }
    };

    const removeData = async (id) => {
        try {
            await pool.query('DELETE FROM auth_sessions WHERE id = $1', [id]);
        } catch (error) {
            console.error('Error removing auth data:', error);
        }
    };

    const creds = (await readData('creds')) || initAuthCreds();

    return {
        state: {
            creds,
            keys: {
                get: async (type, ids) => {
                    const data = {};
                    await Promise.all(
                        ids.map(async (id) => {
                            let value = await readData(`${type}-${id}`);
                            if (type === 'app-state-sync-key' && value) {
                                value = proto.Message.AppStateSyncKeyData.fromObject(value);
                            }
                            data[id] = value;
                        })
                    );
                    return data;
                },
                set: async (data) => {
                    const tasks = [];
                    for (const category in data) {
                        for (const id in data[category]) {
                            const value = data[category][id];
                            const key = `${category}-${id}`;
                            if (value) {
                                tasks.push(writeData(value, key));
                            } else {
                                tasks.push(removeData(key));
                            }
                        }
                    }
                    await Promise.all(tasks);
                }
            }
        },
        saveCreds: () => {
            return writeData(creds, 'creds');
        }
    };
};

module.exports = { usePostgresAuthState, pool };
